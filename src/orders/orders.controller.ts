import { BadRequestException, ConflictException, Controller, Get, Headers, HttpException, NotFoundException, Param, Patch, Post, Query, Req, ServiceUnavailableException, UseGuards, Body } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { BillingService } from '../billing/billing.service';
import { PLANS } from '../billing/plans';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { computeDiscount, normalizeCouponCode } from '../coupons/discount';
import { toCouponLike } from '../coupons/coupons.service';
import { round2 } from '../common/db';
import { OrderPaymentsService } from './order-payments.service';
import { bearer, verifyCustomerToken } from '../storefront-customers/customer-token';

type OrderRequest = {
  storeProductId?: string;
  quantity?: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: string;
  couponCode?: string;
  website?: string;
};

const STATUSES = ['PENDING', 'PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'] as const;
type Status = (typeof STATUSES)[number];

/** Allowed manual status changes; terminal states cannot be reopened. */
export const ORDER_TRANSITIONS: Record<Status, Status[]> = {
  PENDING: ['PAID', 'CANCELLED'],
  PAID: ['FULFILLING', 'SHIPPED', 'CANCELLED', 'REFUNDED'],
  FULFILLING: ['SHIPPED', 'CANCELLED', 'REFUNDED'],
  SHIPPED: ['DELIVERED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  CANCELLED: [],
  REFUNDED: [],
};

@Controller('api/v1')
export class OrdersController {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService,
    private readonly billing: BillingService, private readonly payments: OrderPaymentsService) {}

  @Post('public/stores/:slug/orders')
  async requestOrder(@Param('slug') slug: string, @Body() body: OrderRequest, @Headers('authorization') auth?: string) {
    if (body.website) throw new BadRequestException('Pedido inválido');
    const name = String(body.customerName || '').trim();
    const email = String(body.customerEmail || '').trim().toLowerCase();
    const phone = String(body.customerPhone || '').trim();
    const notes = String(body.notes || '').trim();
    const quantity = Number(body.quantity);
    if (name.length < 2 || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 || phone.length > 30 || notes.length > 1000 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 20 ||
      typeof body.storeProductId !== 'string') throw new BadRequestException('Dados do pedido inválidos');
    const key = `${slug}:${email}`;
    const now = Date.now();
    const previous = this.attempts.get(key);
    const bucket = previous && previous.until > now ? previous : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= 5) throw new HttpException('Aguarde antes de enviar outro pedido', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);
    const store = await this.prisma.store.findUnique({ where: { slug }, include: { members: true } });
    if (!store || store.status !== 'ACTIVE') throw new NotFoundException('Loja indisponível');
    const listing = await this.prisma.storeProduct.findFirst({
      where: { id: body.storeProductId, storeId: store.id, active: true, publishedOnSite: true },
      include: { product: true },
    });
    if (!listing || !listing.product.active) throw new NotFoundException('Produto indisponível');
    if (Number(listing.product.stock) < quantity) throw new ConflictException('Estoque insuficiente');
    const owner = store.members.find((member) => member.role === 'OWNER');
    if (!owner) throw new ServiceUnavailableException('Loja sem responsável');
    const current = await this.billing.current(owner.userId);
    const plan = PLANS.find((item) => item.id === current.subscription?.planId);
    if (!current.hasAccess || !plan) throw new ServiceUnavailableException('Loja indisponível para pedidos');
    if (plan.monthlySales !== null) {
      const start = new Date();
      start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const used = await this.prisma.order.count({ where: {
        store: { members: { some: { userId: owner.userId } } },
        placedAt: { gte: start }, status: { not: 'CANCELLED' },
      } });
      if (used >= plan.monthlySales) throw new ConflictException('Limite mensal de pedidos atingido');
    }
    const online = await this.payments.availableForOwner(owner.userId);
    const subtotal = new Prisma.Decimal(listing.sellPrice).mul(quantity);
    const item = { storeProductId: listing.id,
      title: listing.titleOverride || listing.product.title,
      sku: listing.product.sku, quantity: new Prisma.Decimal(quantity),
      unitPrice: listing.sellPrice, total: subtotal };
    // A logged-in buyer of THIS store gets the order attached to their account.
    const claims = verifyCustomerToken(bearer(auth));
    const buyer = claims && claims.sid === store.id
      ? await this.prisma.storeCustomer.findFirst({ where: { id: claims.cid, storeId: store.id }, select: { id: true } }) : null;
    const base = { storeId: store.id, customerId: buyer?.id ?? null, channel: 'STOREFRONT' as const, status: 'PENDING' as const,
      customerName: name, customerEmail: email, customerPhone: phone || null, notes: notes || null };

    const code = normalizeCouponCode(body.couponCode);
    if (!code) {
      const order = await this.prisma.order.create({ data: { ...base, subtotal, total: subtotal, items: { create: [item] } } });
      return this.accepted(order, online);
    }

    // Coupon use is claimed and the order written in one transaction so a code
    // with limited uses can never be over-spent by concurrent orders.
    const order = await this.prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.findUnique({ where: { storeId_code: { storeId: store.id, code } } });
      if (!coupon) throw new BadRequestException('Cupom inválido');
      const { discount, total } = computeDiscount(toCouponLike(coupon), Number(subtotal));
      const claimed = await tx.coupon.updateMany({
        where: { id: coupon.id, ...(coupon.maxUses != null ? { usedCount: { lt: coupon.maxUses } } : {}) },
        data: { usedCount: { increment: 1 } },
      });
      if (!claimed.count) throw new ConflictException('Cupom esgotado');
      return tx.order.create({ data: { ...base, subtotal, discountTotal: new Prisma.Decimal(discount),
        total: new Prisma.Decimal(total), couponCode: coupon.code, items: { create: [item] } } });
    });
    return this.accepted(order, online);
  }

  private accepted(order: { id: string; status: string }, onlinePayment: boolean) {
    return { orderId: order.id, status: order.status, onlinePayment,
      message: onlinePayment ? 'Pedido registrado. Pague com Pix para confirmar.'
        : 'Pedido enviado à loja. O vendedor entrará em contato para combinar o pagamento e a entrega.' };
  }

  @Get('stores/:storeId/orders')
  @UseGuards(AuthGuard)
  async list(@Param('storeId') storeId: string, @Req() req: { user: SessionUser },
    @Query('status') status?: string, @Query('page') pageRaw?: string) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const page = Math.max(1, Math.floor(Number(pageRaw)) || 1);
    const where: Prisma.OrderWhereInput = { storeId,
      ...(status && (STATUSES as readonly string[]).includes(status) ? { status: status as Status } : {}) };
    const [total, orders] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, include: { items: true }, orderBy: { placedAt: 'desc' },
        skip: (page - 1) * 50, take: 50 }),
    ]);
    return { page, total, totalPages: Math.max(1, Math.ceil(total / 50)), orders: orders.map((order) => ({
      ...order, subtotal: Number(order.subtotal), shippingTotal: Number(order.shippingTotal),
      discountTotal: Number(order.discountTotal), total: Number(order.total),
      allowedStatuses: ORDER_TRANSITIONS[order.status],
      items: order.items.map((item) => ({ ...item,
        quantity: Number(item.quantity), unitPrice: Number(item.unitPrice), total: Number(item.total) })) })) };
  }

  @Patch('stores/:storeId/orders/:orderId')
  @UseGuards(AuthGuard)
  async updateStatus(@Param('storeId') storeId: string, @Param('orderId') orderId: string,
    @Req() req: { user: SessionUser }, @Body() body: { status?: string }) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const next = body?.status as Status;
    if (!(STATUSES as readonly string[]).includes(next)) throw new BadRequestException('Status inválido');
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, storeId } });
      if (!order) throw new NotFoundException('Pedido não encontrado');
      if (!ORDER_TRANSITIONS[order.status].includes(next)) {
        throw new ConflictException(`Não é possível mudar de ${order.status} para ${next}`);
      }
      // Conditional write: two concurrent requests cannot both apply the same transition.
      const moved = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: next } });
      if (!moved.count) throw new ConflictException('O pedido foi alterado por outra ação. Recarregue a página.');
      const updated = { ...order, status: next };
      // A cancelled/refunded order gives its coupon use back.
      if (order.couponCode && ['CANCELLED', 'REFUNDED'].includes(next)) {
        await tx.coupon.updateMany({ where: { storeId, code: order.couponCode, usedCount: { gt: 0 } },
          data: { usedCount: { decrement: 1 } } });
      }
      return { ok: true, order: { id: updated.id, status: updated.status, allowedStatuses: ORDER_TRANSITIONS[updated.status],
        total: round2(Number(updated.total)) } };
    });
  }
}
