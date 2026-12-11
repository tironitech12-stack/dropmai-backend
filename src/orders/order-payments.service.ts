import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isValidCpfOrCnpj, digitsOnly } from '../payouts/documents';
import { ORDER_PAYMENT_REF } from './order-payments.events';
import { computePlatformFee } from '../billing/fees';

const ALLOWED_BASES = ['https://api.asaas.com/v3', 'https://api-sandbox.asaas.com/v3', 'https://sandbox.asaas.com/api/v3'];
const MIN_CENTS = 500; // Asaas minimum charge
const PIX_TTL_MS = 30 * 60 * 1000;

type PaymentView = { paymentId: string; status: string; amount: number; pixPayload: string | null; qrImage: string | null; expiresAt: Date | null };

@Injectable()
export class OrderPaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Online payment needs explicit opt-in plus a valid Asaas key; never on by accident. */
  enabled(): boolean {
    const base = process.env.ASAAS_BASE_URL?.replace(/\/$/, '') ?? '';
    return process.env.ORDER_PAYMENTS_ENABLED === 'true' && !!process.env.ASAAS_API_KEY?.trim() && ALLOWED_BASES.includes(base);
  }

  /** True when this store's owner has a payout destination and online payments are on. */
  async availableForOwner(ownerUserId: string): Promise<boolean> {
    if (!this.enabled()) return false;
    return !!(await this.prisma.payoutAccount.findUnique({ where: { userId: ownerUserId }, select: { id: true } }));
  }

  /** Plan the store owner is paying for right now (null = none readable; the fee then defaults to Básico). */
  private async ownerPlanId(userId: string): Promise<string | null> {
    const sub = await this.prisma.billingSubscription.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'TRIAL'] }, currentPeriodEnd: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { planId: true },
    });
    return sub?.planId ?? null;
  }

  private async asaas<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const base = process.env.ASAAS_BASE_URL!.replace(/\/$/, '');
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers: { access_token: process.env.ASAAS_API_KEY!.trim(), 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Dropmai/1.0' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new ServiceUnavailableException('Gateway de pagamento indisponível. Tente novamente.');
    }
    const json = (await res.json().catch(() => ({}))) as T & { errors?: { description?: string }[] };
    if (!res.ok) {
      const detail = Array.isArray(json.errors) ? json.errors.map((e) => e.description).filter(Boolean).join('; ').slice(0, 200) : '';
      if (res.status === 400 || res.status === 422) throw new BadRequestException(detail || 'O gateway recusou os dados do pagamento');
      throw new ServiceUnavailableException(`Gateway de pagamento recusou a cobrança (HTTP ${res.status})`);
    }
    return json;
  }

  private async loadOrder(orderId: string, email: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { store: { include: { members: true } } } });
    // Same answer for "missing" and "wrong e-mail" so order ids cannot be probed.
    if (!order || order.channel !== 'STOREFRONT' || (order.customerEmail ?? '') !== email.trim().toLowerCase()) {
      throw new NotFoundException('Pedido não encontrado');
    }
    return order;
  }

  private view(row: { id: string; status: string; amountCents: number; pixPayload: string | null; pixQrImage: string | null; expiresAt: Date | null }): PaymentView {
    return { paymentId: row.id, status: row.status, amount: row.amountCents / 100, pixPayload: row.pixPayload, qrImage: row.pixQrImage, expiresAt: row.expiresAt };
  }

  async createPix(orderId: string, email: string, documentRaw: unknown): Promise<PaymentView> {
    if (!this.enabled()) throw new ServiceUnavailableException('Pagamento online indisponível');
    const order = await this.loadOrder(orderId, email);
    if (order.status !== 'PENDING') throw new ConflictException('Este pedido não está aguardando pagamento');
    if (order.store.status !== 'ACTIVE') throw new ServiceUnavailableException('Loja indisponível');
    const owner = order.store.members.find((m) => m.role === 'OWNER');
    const payout = owner ? await this.prisma.payoutAccount.findUnique({ where: { userId: owner.userId } }) : null;
    if (!payout) throw new ServiceUnavailableException('O vendedor ainda não configurou o recebimento. Ele entrará em contato.');
    const document = digitsOnly(documentRaw);
    if (!isValidCpfOrCnpj(document)) throw new BadRequestException('CPF ou CNPJ inválido');
    const amountCents = Math.round(Number(order.total) * 100);
    if (!Number.isFinite(amountCents) || amountCents < MIN_CENTS) throw new BadRequestException('Valor mínimo para pagamento online: R$ 5,00');

    const reusable = await this.prisma.orderPayment.findFirst({
      where: { orderId, status: { in: ['CREATING', 'PENDING'] }, createdAt: { gt: new Date(Date.now() - PIX_TTL_MS) } },
      orderBy: { createdAt: 'desc' },
    });
    if (reusable) {
      if (reusable.status === 'CREATING') throw new ConflictException('Pagamento em preparação. Tente novamente em instantes');
      if (reusable.amountCents === amountCents) return this.view(reusable);
    }

    // Row first: its id is our externalReference, so a webhook can never arrive for an unknown payment.
    const { feeCents, sellerCents } = computePlatformFee(amountCents, await this.ownerPlanId(owner!.userId));
    // Split only once the seller's Asaas subaccount is approved; a pending one would be refused by the gateway.
    const splitWallet = payout.subaccountStatus === 'APPROVED' ? payout.asaasWalletId : null;
    const row = await this.prisma.orderPayment.create({
      data: { orderId, amountCents, platformFeeCents: feeCents, splitWalletId: splitWallet },
    });
    try {
      const customer = await this.asaas<{ id?: string }>('POST', '/customers', {
        name: (order.customerName || 'Cliente').slice(0, 120), email: order.customerEmail, cpfCnpj: document,
        externalReference: order.id, notificationDisabled: true,
      });
      if (!customer.id) throw new ServiceUnavailableException('Gateway não retornou o cliente');
      const due = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
      // Fixed value (not a percentage): the seller gets exactly the sale minus our fee.
      const split = splitWallet ? [{ walletId: splitWallet, fixedValue: sellerCents / 100 }] : undefined;
      const charge = await this.asaas<{ id?: string }>('POST', '/payments', {
        customer: customer.id, billingType: 'PIX', value: amountCents / 100, dueDate: due,
        description: `Pedido ${order.id} - ${order.store.name}`.slice(0, 500),
        externalReference: `${ORDER_PAYMENT_REF}${row.id}`, ...(split ? { split } : {}),
      });
      if (!charge.id) throw new ServiceUnavailableException('Gateway não retornou a cobrança');
      const qr = await this.asaas<{ encodedImage?: string; payload?: string; expirationDate?: string }>('GET', `/payments/${encodeURIComponent(charge.id)}/pixQrCode`);
      if (!qr.payload) throw new ServiceUnavailableException('Gateway não retornou o código Pix');
      const saved = await this.prisma.orderPayment.update({
        where: { id: row.id },
        data: { status: 'PENDING', asaasPaymentId: charge.id, pixPayload: qr.payload, pixQrImage: qr.encodedImage ?? null,
          expiresAt: qr.expirationDate ? new Date(qr.expirationDate.replace(' ', 'T')) : new Date(Date.now() + PIX_TTL_MS) },
      });
      return this.view(saved);
    } catch (error) {
      await this.prisma.orderPayment.update({ where: { id: row.id }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  async status(orderId: string, email: string) {
    const order = await this.loadOrder(orderId, email);
    const payment = await this.prisma.orderPayment.findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' } });
    return { orderStatus: order.status, paid: order.status !== 'PENDING' && order.status !== 'CANCELLED', payment: payment ? this.view(payment) : null };
  }
}
