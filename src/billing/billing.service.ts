import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { PLANS } from './plans';
import { applyOrderPaymentEvent } from '../orders/order-payments.events';
import { paidTheme } from '../themes/paid-themes';
import { applyThemePurchaseEvent } from '../themes/theme-purchase.events';

type AsaasCheckout = { id?: string; link?: string };
type EventBody = Record<string, unknown> & { id: string; event: string };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function value(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function plusMonth(date: Date): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + 1);
  return result;
}

function checkoutCents(checkout: Record<string, unknown>): number {
  if (!Array.isArray(checkout.items)) return NaN;
  return Math.round(checkout.items.reduce((sum: number, item: unknown) => {
    const row = record(item);
    return sum + Number(row.value) * Number(row.quantity);
  }, 0) * 100);
}

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  checkoutEnabled() {
    return process.env.ASAAS_CHECKOUT_ENABLED === 'true' &&
      process.env.DROPMAI_BILLING_LAUNCH_READY === 'true' &&
      !!process.env.ASAAS_API_KEY?.trim().startsWith('$aact_prod_') &&
      process.env.ASAAS_BASE_URL?.replace(/\/$/, '') === 'https://api.asaas.com/v3' &&
      !!process.env.FRONTEND_URL?.startsWith('https://');
  }

  async current(userId: string) {
    const active = await this.prisma.billingSubscription.findFirst({
      where: { userId, status: 'ACTIVE', currentPeriodEnd: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const trial = active ? null : await this.prisma.billingSubscription.findFirst({
      where: { userId, status: 'TRIAL', currentPeriodEnd: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const row = active || trial || await this.prisma.billingSubscription.findFirst({
      where: { userId }, orderBy: { createdAt: 'desc' },
    });
    if (!row) return { subscription: null, hasAccess: false };
    const paidThrough = !!row.currentPeriodEnd && row.currentPeriodEnd > new Date();
    return {
      subscription: {
        id: row.id, planId: row.planId, status: ['ACTIVE', 'TRIAL'].includes(row.status) && !paidThrough ? 'PAST_DUE' : row.status,
        currentPeriodEnd: row.currentPeriodEnd, termEndsAt: row.termEndsAt,
        cancellationRequestedAt: row.cancellationRequestedAt,
      },
      hasAccess: ['ACTIVE', 'TRIAL'].includes(row.status) && paidThrough,
    };
  }

  async assertCanConnectProduct(userId: string) {
    if (!isDatabaseConfigured()) return;
    const current = await this.current(userId);
    if (!current.hasAccess || !current.subscription) {
      throw new ConflictException('É necessário publicar a loja para cadastrar e publicar os produtos');
    }
    const plan = PLANS.find((item) => item.id === current.subscription?.planId);
    if (!plan) throw new ConflictException('Plano inválido');
    const count = await this.prisma.storeProduct.count({
      where: { store: { members: { some: { userId } } } },
    });
    if (count >= plan.products) throw new ConflictException('Limite de produtos do plano atingido');
  }

  async checkout(userId: string, planId: string, acceptedTerm: boolean) {
    const plan = PLANS.find((item) => item.id === planId);
    if (!plan) throw new BadRequestException('Plano inválido');
    if (!acceptedTerm) throw new BadRequestException('Confirme a fidelidade de 12 meses');
    if (!this.checkoutEnabled()) {
      throw new ServiceUnavailableException('Checkout ainda não habilitado');
    }
    const apiKey = process.env.ASAAS_API_KEY?.trim();
    const base = process.env.ASAAS_BASE_URL?.replace(/\/$/, '');
    if (!apiKey?.startsWith('$aact_prod_') || base !== 'https://api.asaas.com/v3') {
      throw new ServiceUnavailableException('Asaas de produção não configurado');
    }
    const frontend = process.env.FRONTEND_URL?.replace(/\/$/, '');
    if (!frontend?.startsWith('https://')) {
      throw new ServiceUnavailableException('FRONTEND_URL inválida');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Conta não encontrada');
    const active = await this.prisma.billingSubscription.findFirst({
      where: { userId, status: 'ACTIVE', currentPeriodEnd: { gt: new Date() } },
    });
    if (active) throw new ConflictException('Já existe uma assinatura ativa');
    const pending = await this.prisma.billingSubscription.findFirst({
      where: { userId, status: 'PENDING' }, orderBy: { createdAt: 'desc' },
    });
    if (pending) {
      const expiresAt = pending.createdAt.getTime() + 60 * 60 * 1000;
      if (pending.checkoutId && expiresAt > Date.now()) {
        if (pending.planId !== plan.id) throw new ConflictException('Já existe um checkout pendente de outro plano');
        return { url: `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(pending.checkoutId)}` };
      }
      if (expiresAt > Date.now()) throw new ConflictException('Checkout em preparação. Tente novamente em instantes');
      await this.prisma.billingSubscription.update({ where: { id: pending.id }, data: { status: 'FAILED' } });
    }
    const termEndsAt = new Date();
    termEndsAt.setUTCFullYear(termEndsAt.getUTCFullYear() + 1);
    const row = await this.prisma.billingSubscription.create({
      data: { userId, planId: plan.id, monthlyPriceCents: plan.monthlyPriceCents, termEndsAt },
    });
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
    const body = {
      billingTypes: ['CREDIT_CARD'], chargeTypes: ['RECURRENT'],
      minutesToExpire: 60, externalReference: row.id,
      callback: {
        successUrl: `${frontend}/painel/planos?checkout=concluido`,
        cancelUrl: `${frontend}/painel/planos?checkout=cancelado`,
        expiredUrl: `${frontend}/painel/planos?checkout=expirado`,
      },
      items: [{ name: `Dropmai ${plan.name}`, description: 'Assinatura mensal', quantity: 1, value: plan.monthlyPriceCents / 100 }],
      subscription: { cycle: 'MONTHLY', nextDueDate: due },
    };
    let response: Response;
    try {
      response = await fetch(`${base}/checkouts`, {
        method: 'POST',
        headers: { access_token: apiKey, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Dropmai/1.0' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
    } catch {
      await this.prisma.billingSubscription.update({ where: { id: row.id }, data: { status: 'FAILED' } });
      throw new ServiceUnavailableException('Asaas indisponível');
    }
    const result = await response.json().catch(() => ({})) as AsaasCheckout;
    if (!response.ok || !result.id) {
      await this.prisma.billingSubscription.update({ where: { id: row.id }, data: { status: 'FAILED' } });
      const errors = (result as { errors?: { description?: string }[] }).errors;
      const description = Array.isArray(errors) ? errors.map((item) => item.description).filter(Boolean).join('; ').slice(0, 300) : '';
      if (response.status === 400 || response.status === 422) {
        throw new BadRequestException(description || 'Asaas recusou os dados do checkout');
      }
      throw new ServiceUnavailableException(`Asaas recusou o checkout (HTTP ${response.status})`);
    }
    await this.prisma.billingSubscription.update({ where: { id: row.id }, data: { checkoutId: result.id } });
    await this.retryPendingEvents();
    return { url: result.link || `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(result.id)}` };
  }

  /** One-off licence of a paid theme for one store, on the same Asaas Checkout as the plans. */
  async themeCheckout(userId: string, storeId: string, themeId: string) {
    const theme = paidTheme(themeId);
    if (!theme) throw new BadRequestException('Este tema é gratuito ou não existe');
    const store = await this.prisma.store.findFirst({ where: { id: storeId, members: { some: { userId } } } });
    if (!store) throw new BadRequestException('Loja não encontrada');
    const owned = await this.prisma.themePurchase.findFirst({ where: { storeId, themeId, status: 'PAID' } });
    if (owned) throw new ConflictException('Este tema já é seu nesta loja');
    if (!this.checkoutEnabled()) throw new ServiceUnavailableException('Checkout ainda não habilitado');

    const pending = await this.prisma.themePurchase.findFirst({
      where: { storeId, themeId, status: 'PENDING' }, orderBy: { createdAt: 'desc' },
    });
    if (pending) {
      const fresh = pending.createdAt.getTime() + 60 * 60 * 1000 > Date.now();
      if (fresh && pending.checkoutId && pending.amountCents === theme.priceCents) {
        return { url: `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(pending.checkoutId)}` };
      }
      if (fresh && !pending.checkoutId) throw new ConflictException('Checkout em preparação. Tente novamente em instantes');
      await this.prisma.themePurchase.update({ where: { id: pending.id }, data: { status: 'FAILED' } });
    }

    const row = await this.prisma.themePurchase.create({
      data: { userId, storeId, themeId, amountCents: theme.priceCents },
    });
    const frontend = process.env.FRONTEND_URL!.replace(/\/$/, '');
    const back = `${frontend}/painel/temas?tema=${theme.id}&checkout=`;
    let result: AsaasCheckout;
    try {
      const response = await fetch(`${process.env.ASAAS_BASE_URL!.replace(/\/$/, '')}/checkouts`, {
        method: 'POST',
        headers: { access_token: process.env.ASAAS_API_KEY!.trim(), 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Dropmai/1.0' },
        body: JSON.stringify({
          billingTypes: ['PIX', 'CREDIT_CARD'], chargeTypes: ['DETACHED'],
          minutesToExpire: 60, externalReference: row.id,
          callback: { successUrl: `${back}concluido`, cancelUrl: `${back}cancelado`, expiredUrl: `${back}expirado` },
          items: [{ name: `Tema ${theme.name}`, description: 'Licença para uma loja, pagamento único', quantity: 1, value: theme.priceCents / 100 }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      result = await response.json().catch(() => ({})) as AsaasCheckout;
      if (!response.ok || !result.id) throw new Error(`HTTP ${response.status}`);
    } catch {
      await this.prisma.themePurchase.update({ where: { id: row.id }, data: { status: 'FAILED' } });
      throw new ServiceUnavailableException('O Asaas não abriu o checkout. Tente novamente');
    }
    await this.prisma.themePurchase.update({ where: { id: row.id }, data: { checkoutId: result.id } });
    await this.retryPendingEvents();
    return { url: result.link || `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(result.id!)}` };
  }

  async requestCancellation(userId: string) {
    const row = await this.prisma.billingSubscription.findFirst({
      where: { userId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' },
    });
    if (!row?.asaasSubscriptionId || !row.termEndsAt) {
      throw new ConflictException('Assinatura ativa ainda não vinculada ao Asaas');
    }
    if (row.cancellationRequestedAt) return this.current(userId);
    const apiKey = process.env.ASAAS_API_KEY?.trim();
    const base = process.env.ASAAS_BASE_URL?.replace(/\/$/, '');
    if (!apiKey?.startsWith('$aact_prod_') || base !== 'https://api.asaas.com/v3') {
      throw new ServiceUnavailableException('Asaas de produção não configurado');
    }
    const afterTerm = row.termEndsAt <= new Date();
    const lastDueDate = new Date(row.termEndsAt.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let response: Response;
    try {
      response = await fetch(`${base}/subscriptions/${encodeURIComponent(row.asaasSubscriptionId)}`, {
        method: 'PUT',
        headers: { access_token: apiKey, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Dropmai/1.0' },
        body: JSON.stringify(afterTerm ? { status: 'INACTIVE' } : { endDate: lastDueDate }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new ServiceUnavailableException('Asaas indisponível');
    }
    if (!response.ok) throw new ServiceUnavailableException('Asaas recusou o agendamento do cancelamento');
    await this.prisma.billingSubscription.update({ where: { id: row.id }, data: {
      cancellationRequestedAt: new Date(), ...(afterTerm ? { status: 'CANCELED' } : {}),
    } });
    return this.current(userId);
  }

  async process(event: EventBody, replay = false) {
    const checkout = record(event.checkout);
    const subscription = record(event.subscription);
    const payment = record(event.payment);
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.asaasWebhookEvent.findUnique({ where: { id: event.id } });
      if (old?.processedAt) return;
      await tx.asaasWebhookEvent.upsert({
        where: { id: event.id },
        create: { id: event.id, event: event.event, payload: event as unknown as Prisma.InputJsonValue },
        update: {},
      });
      // Storefront order payments share this webhook URL; they carry our own reference.
      if (await applyOrderPaymentEvent(tx, event)) {
        await tx.asaasWebhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
        return;
      }
      if (await applyThemePurchaseEvent(tx, event)) {
        await tx.asaasWebhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
        return;
      }
      if (event.event === 'CHECKOUT_PAID' && value(checkout.id)) {
        const row = await tx.billingSubscription.findUnique({ where: { checkoutId: value(checkout.id) } });
        if (!row) return;
        if (row && row.status === 'PENDING' &&
            checkoutCents(checkout) === row.monthlyPriceCents &&
            Array.isArray(checkout.chargeTypes) && checkout.chargeTypes.includes('RECURRENT')) {
          await tx.billingSubscription.update({ where: { id: row.id }, data: {
            status: 'ACTIVE', currentPeriodEnd: plusMonth(new Date()), asaasCustomerId: value(checkout.customer) || null,
          } });
          await tx.store.updateMany({ where: { members: { some: { userId: row.userId, role: 'OWNER' } }, status: 'DRAFT' }, data: { status: 'ACTIVE' } });
        }
      }
      if (['CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED'].includes(event.event) && value(checkout.id)) {
        await tx.billingSubscription.updateMany({ where: { checkoutId: value(checkout.id), status: 'PENDING' }, data: { status: 'FAILED' } });
      }
      if (event.event === 'SUBSCRIPTION_CREATED' && value(subscription.id)) {
        let row = value(subscription.externalReference)
          ? await tx.billingSubscription.findUnique({ where: { id: value(subscription.externalReference) } }) : null;
        if (!row && value(subscription.customer)) {
          const matches = await tx.billingSubscription.findMany({ where: {
            asaasCustomerId: value(subscription.customer), asaasSubscriptionId: null,
            monthlyPriceCents: Math.round(Number(subscription.value) * 100), status: 'ACTIVE',
          } });
          if (matches.length === 1) row = matches[0];
        }
        if (row && !row.asaasSubscriptionId &&
            Math.round(Number(subscription.value) * 100) === row.monthlyPriceCents &&
            subscription.cycle === 'MONTHLY') {
          await tx.billingSubscription.update({ where: { id: row.id }, data: { asaasSubscriptionId: value(subscription.id) } });
        } else if (!row) {
          return;
        }
      }
      if (['SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED'].includes(event.event) && value(subscription.id)) {
        await tx.billingSubscription.updateMany({ where: { asaasSubscriptionId: value(subscription.id) }, data: { status: 'CANCELED' } });
      }
      const subId = value(payment.subscription);
      if (subId && ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(event.event)) {
        const row = await tx.billingSubscription.findUnique({ where: { asaasSubscriptionId: subId } });
        if (row && Math.round(Number(payment.value) * 100) === row.monthlyPriceCents) {
          const end = plusMonth(new Date(value(payment.dueDate) || Date.now()));
          await tx.billingSubscription.update({ where: { id: row.id }, data: {
            status: 'ACTIVE', lastPaymentId: value(payment.id),
            currentPeriodEnd: row.currentPeriodEnd && row.currentPeriodEnd > end ? row.currentPeriodEnd : end,
          } });
          await tx.store.updateMany({ where: { members: { some: { userId: row.userId, role: 'OWNER' } }, status: 'DRAFT' }, data: { status: 'ACTIVE' } });
        } else if (!row) return;
      }
      if (subId && event.event === 'PAYMENT_REFUNDED' && value(payment.id)) {
        await tx.billingSubscription.updateMany({ where: { asaasSubscriptionId: subId, lastPaymentId: value(payment.id) }, data: { status: 'SUSPENDED' } });
      }
      await tx.asaasWebhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
    });
    if (!replay) await this.retryPendingEvents(event.id);
  }

  private async retryPendingEvents(excludeId?: string) {
      const pending = await this.prisma.asaasWebhookEvent.findMany({
        where: { processedAt: null }, orderBy: { receivedAt: 'asc' }, take: 50,
      });
      for (const stored of pending) {
        if (stored.id === excludeId) continue;
        const payload = record(stored.payload);
        if (value(payload.id) && value(payload.event)) {
          await this.process(payload as EventBody, true);
        }
      }
  }
}
