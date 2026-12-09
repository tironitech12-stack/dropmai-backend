import { BadRequestException, ConflictException, Controller, Get, HttpException, NotFoundException, Param, Post, Req, ServiceUnavailableException, UseGuards, Body } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { BillingService } from '../billing/billing.service';
import { PLANS } from '../billing/plans';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';

type OrderRequest = {
  storeProductId?: string;
  quantity?: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: string;
  website?: string;
};

@Controller('api/v1')
export class OrdersController {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService,
    private readonly billing: BillingService) {}

  @Post('public/stores/:slug/orders')
  async requestOrder(@Param('slug') slug: string, @Body() body: OrderRequest) {
    if (!this.billing.checkoutEnabled()) throw new ServiceUnavailableException('Pedidos ainda não disponíveis');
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
    const total = new Prisma.Decimal(listing.sellPrice).mul(quantity);
    const order = await this.prisma.order.create({ data: {
      storeId: store.id, channel: 'STOREFRONT', status: 'PENDING',
      customerName: name, customerEmail: email, customerPhone: phone || null,
      notes: notes || null, subtotal: total, total,
      items: { create: [{ storeProductId: listing.id,
        title: listing.titleOverride || listing.product.title,
        sku: listing.product.sku, quantity: new Prisma.Decimal(quantity),
        unitPrice: listing.sellPrice, total }] },
    } });
    return { orderId: order.id, status: order.status, message: 'Pedido enviado à loja. O vendedor entrará em contato para combinar o pagamento e a entrega.' };
  }

  @Get('stores/:storeId/orders')
  @UseGuards(AuthGuard)
  async list(@Param('storeId') storeId: string, @Req() req: { user: SessionUser }) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const orders = await this.prisma.order.findMany({
      where: { storeId }, include: { items: true }, orderBy: { placedAt: 'desc' }, take: 100,
    });
    return { orders: orders.map((order) => ({ ...order, subtotal: Number(order.subtotal),
      total: Number(order.total), items: order.items.map((item) => ({ ...item,
        quantity: Number(item.quantity), unitPrice: Number(item.unitPrice), total: Number(item.total) })) })) };
  }
}
