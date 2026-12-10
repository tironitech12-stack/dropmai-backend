import { Injectable, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/auth.types';
import { BillingService } from '../billing/billing.service';
import { PLANS } from '../billing/plans';
import { CONFIRMED_STATUSES, round2, VOID_STATUSES } from '../common/db';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';

const BRT_OFFSET_MS = -3 * 60 * 60 * 1000; // Brazil has no DST

const dayKey = (d: Date) => new Date(d.getTime() + BRT_OFFSET_MS).toISOString().slice(0, 10);

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stores: StoresService,
    private readonly billing: BillingService,
  ) {}

  private async scope(user: SessionUser, storeId?: string) {
    const mine = await this.stores.listForUser(user);
    if (storeId) {
      const found = mine.find((s) => s.id === storeId);
      if (!found) throw new NotFoundException('Loja não encontrada');
      return [found];
    }
    return mine;
  }

  // ───────── analytics ─────────

  async analytics(user: SessionUser, storeId: string | undefined, daysRaw: number) {
    const days = [7, 30, 90].includes(daysRaw) ? daysRaw : 30;
    const stores = await this.scope(user, storeId);
    const ids = stores.map((s) => s.id);
    const since = new Date(Date.now() - days * 86_400_000);

    const base = {
      days,
      stores: stores.map((s) => ({ id: s.id, name: s.name })),
      totals: { orders: 0, confirmedOrders: 0, revenue: 0, pending: 0, averageTicket: 0, cancelled: 0, refunded: 0 },
      byStatus: {} as Record<string, number>,
      daily: [] as Array<{ date: string; orders: number; revenue: number }>,
      topProducts: [] as Array<{ title: string; quantity: number; revenue: number }>,
      catalog: { listings: 0, published: 0, customers: 0, subscribers: 0, activeCoupons: 0 },
      traffic: null as null,
      trafficNote: 'Visitas e conversão por tráfego ainda não são coletadas; os indicadores desta página vêm dos pedidos reais.',
    };
    if (!isDatabaseConfigured() || ids.length === 0) return base;

    const [orders, listings, published, subscribers, activeCoupons, customerGroups] = await Promise.all([
      this.prisma.order.findMany({
        where: { storeId: { in: ids }, placedAt: { gte: since } },
        include: { items: true },
        orderBy: { placedAt: 'asc' },
        take: 10000,
      }),
      this.prisma.storeProduct.count({ where: { storeId: { in: ids } } }),
      this.prisma.storeProduct.count({ where: { storeId: { in: ids }, publishedOnSite: true, active: true } }),
      this.prisma.storeSubscriber.count({ where: { storeId: { in: ids } } }),
      this.prisma.coupon.count({ where: { storeId: { in: ids }, active: true } }),
      this.prisma.order.groupBy({ by: ['storeId', 'customerEmail'], where: { storeId: { in: ids }, customerEmail: { not: null } } }),
    ]);

    const byDay = new Map<string, { orders: number; revenue: number }>();
    for (let i = days - 1; i >= 0; i--) byDay.set(dayKey(new Date(Date.now() - i * 86_400_000)), { orders: 0, revenue: 0 });
    const products = new Map<string, { title: string; quantity: number; revenue: number }>();
    const confirmed = new Set<string>(CONFIRMED_STATUSES);

    for (const o of orders) {
      base.byStatus[o.status] = (base.byStatus[o.status] ?? 0) + 1;
      const total = Number(o.total);
      if ((VOID_STATUSES as readonly string[]).includes(o.status)) {
        if (o.status === 'CANCELLED') base.totals.cancelled += 1; else base.totals.refunded += 1;
        continue;
      }
      base.totals.orders += 1;
      const day = byDay.get(dayKey(o.placedAt));
      if (o.status === 'PENDING') { base.totals.pending += total; continue; }
      if (!confirmed.has(o.status)) continue;
      base.totals.confirmedOrders += 1;
      base.totals.revenue += total;
      if (day) { day.orders += 1; day.revenue += total; }
      for (const item of o.items) {
        const key = item.storeProductId ?? item.title;
        const row = products.get(key) ?? { title: item.title, quantity: 0, revenue: 0 };
        row.quantity += Number(item.quantity);
        row.revenue += Number(item.total);
        products.set(key, row);
      }
    }

    base.totals.revenue = round2(base.totals.revenue);
    base.totals.pending = round2(base.totals.pending);
    base.totals.averageTicket = base.totals.confirmedOrders ? round2(base.totals.revenue / base.totals.confirmedOrders) : 0;
    base.daily = [...byDay.entries()].map(([date, v]) => ({ date, orders: v.orders, revenue: round2(v.revenue) }));
    base.topProducts = [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10)
      .map((p) => ({ ...p, revenue: round2(p.revenue) }));
    base.catalog = { listings, published, customers: customerGroups.length, subscribers, activeCoupons };
    return base;
  }

  // ───────── wallet ─────────

  async wallet(user: SessionUser, storeId?: string) {
    const stores = await this.scope(user, storeId);
    const ids = stores.map((s) => s.id);
    const current = isDatabaseConfigured() ? await this.billing.current(user.id).catch(() => null) : null;
    const plan = PLANS.find((p) => p.id === current?.subscription?.planId);
    const subscription = current?.subscription && plan
      ? { plan: plan.name, monthlyPriceCents: plan.monthlyPriceCents, status: current.subscription.status,
          renewsAt: current.subscription.currentPeriodEnd }
      : null;

    const empty = {
      stores: stores.map((s) => ({ id: s.id, name: s.name })),
      summary: { gross: 0, supplierCost: 0, estimatedProfit: 0, receivable: 0, refunded: 0, discounts: 0, confirmedOrders: 0, monthGross: 0, monthProfit: 0 },
      entries: [] as Array<{ orderId: string; storeName: string; customer: string | null; status: string; placedAt: Date; total: number; discount: number; supplierCost: number; profit: number | null }>,
      subscription,
      note: 'Valores estimados com o custo atual do fornecedor. O pagamento entre a loja e o comprador é combinado diretamente; a Dropmai não retém saldo.',
    };
    if (!isDatabaseConfigured() || ids.length === 0) return empty;

    const orders = await this.prisma.order.findMany({
      where: { storeId: { in: ids } },
      include: { items: { include: { storeProduct: { include: { product: true } } } } },
      orderBy: { placedAt: 'desc' },
      take: 5000,
    });
    const names = new Map(stores.map((s) => [s.id, s.name]));
    const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
    const s = empty.summary;
    const entries: typeof empty.entries = [];

    for (const o of orders) {
      const total = Number(o.total);
      const cost = round2(o.items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.storeProduct?.product.costPrice ?? 0), 0));
      const isConfirmed = (CONFIRMED_STATUSES as readonly string[]).includes(o.status);
      if (isConfirmed) {
        s.gross += total; s.supplierCost += cost; s.discounts += Number(o.discountTotal); s.confirmedOrders += 1;
        if (o.placedAt >= monthStart) { s.monthGross += total; s.monthProfit += total - cost; }
      }
      if (o.status === 'PENDING') s.receivable += total;
      if (o.status === 'REFUNDED') s.refunded += total;
      if (entries.length < 100) {
        entries.push({ orderId: o.id, storeName: names.get(o.storeId) ?? '', customer: o.customerName, status: o.status,
          placedAt: o.placedAt, total: round2(total), discount: round2(Number(o.discountTotal)), supplierCost: cost,
          profit: isConfirmed ? round2(total - cost) : null });
      }
    }
    s.gross = round2(s.gross); s.supplierCost = round2(s.supplierCost); s.receivable = round2(s.receivable);
    s.refunded = round2(s.refunded); s.discounts = round2(s.discounts); s.monthGross = round2(s.monthGross);
    s.estimatedProfit = round2(s.gross - s.supplierCost); s.monthProfit = round2(s.monthProfit);
    return { ...empty, summary: s, entries };
  }

  // ───────── growth ─────────

  async growth(user: SessionUser, storeId?: string) {
    const stores = await this.scope(user, storeId);
    const ids = stores.map((s) => s.id);
    type Item = { id: string; title: string; detail: string; done: boolean; href: string; priority: 'high' | 'medium' | 'low' };
    const items: Item[] = [];
    if (stores.length === 0) {
      items.push({ id: 'create-store', title: 'Crie sua primeira loja', detail: 'Sem loja não há vitrine nem catálogo para vender.',
        done: false, href: '/painel/lojas/nova', priority: 'high' });
      return { stores: [], score: 0, items };
    }
    if (!isDatabaseConfigured()) return { stores: stores.map((s) => ({ id: s.id, name: s.name })), score: 0, items };

    const [listings, published, belowCost, outOfStock, domains, orders, subscribers, coupons] = await Promise.all([
      this.prisma.storeProduct.count({ where: { storeId: { in: ids } } }),
      this.prisma.storeProduct.count({ where: { storeId: { in: ids }, publishedOnSite: true, active: true } }),
      this.prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT COUNT(*)::bigint AS n FROM "StoreProduct" sp JOIN "Product" p ON p.id = sp."productId"
        WHERE sp."storeId" = ANY(${ids}) AND sp.active AND p."costPrice" > 0 AND sp."sellPrice" < p."costPrice"`,
      this.prisma.storeProduct.count({ where: { storeId: { in: ids }, publishedOnSite: true, active: true, product: { stock: { lte: 0 } } } }),
      this.prisma.customDomain.count({ where: { storeId: { in: ids }, verificationStatus: 'VERIFIED' } }),
      this.prisma.order.count({ where: { storeId: { in: ids }, status: { notIn: [...VOID_STATUSES] } } }),
      this.prisma.storeSubscriber.count({ where: { storeId: { in: ids } } }),
      this.prisma.coupon.count({ where: { storeId: { in: ids }, active: true } }),
    ]);
    const losing = Number(belowCost[0]?.n ?? 0);
    const draftStores = stores.filter((s) => s.status !== 'ACTIVE').length;
    const currentPlan = await this.billing.current(user.id).catch(() => null);
    const plan = PLANS.find((p) => p.id === currentPlan?.subscription?.planId);
    const used = await this.prisma.storeProduct.count({ where: { store: { members: { some: { userId: user.id } } } } });

    items.push(
      { id: 'activate', title: 'Ative a vitrine', done: draftStores === 0,
        detail: draftStores === 0 ? 'Todas as lojas estão ativas.' : `${draftStores} loja(s) ainda em rascunho. A vitrine só aparece ao público com plano ativo.`,
        href: '/painel/planos', priority: 'high' },
      { id: 'catalog', title: 'Publique produtos do fornecedor', done: published > 0,
        detail: published > 0 ? `${published} produto(s) publicados.` : 'Importe produtos do catálogo Xnamai e publique na vitrine.',
        href: '/painel/fornecedores/xnamai', priority: 'high' },
      { id: 'drafts', title: 'Publique os produtos importados', done: listings === published,
        detail: listings === published ? 'Nada importado fora da vitrine.' : `${listings - published} produto(s) importados não estão visíveis ao público.`,
        href: ids.length === 1 ? `/painel/lojas/${ids[0]}/produtos` : '/painel/produtos', priority: 'medium' },
      { id: 'margin', title: 'Corrija preços abaixo do custo', done: losing === 0,
        detail: losing === 0 ? 'Nenhum produto vendido abaixo do custo.' : `${losing} produto(s) com preço de venda menor que o custo do fornecedor.`,
        href: ids.length === 1 ? `/painel/lojas/${ids[0]}/produtos` : '/painel/produtos', priority: 'high' },
      { id: 'stock', title: 'Revise produtos sem estoque', done: outOfStock === 0,
        detail: outOfStock === 0 ? 'Todos os publicados têm estoque.' : `${outOfStock} produto(s) publicados estão sem estoque no fornecedor.`,
        href: ids.length === 1 ? `/painel/lojas/${ids[0]}/produtos` : '/painel/produtos', priority: 'medium' },
      { id: 'domain', title: 'Conecte um domínio próprio', done: domains > 0,
        detail: domains > 0 ? 'Domínio próprio verificado.' : 'Use seu domínio para passar mais confiança ao cliente.',
        href: ids.length === 1 ? `/painel/lojas/${ids[0]}/dominio` : '/painel/lojas', priority: 'medium' },
      { id: 'coupon', title: 'Crie um cupom de desconto', done: coupons > 0,
        detail: coupons > 0 ? `${coupons} cupom(ns) ativo(s).` : 'Cupons ajudam a converter a primeira compra.',
        href: '/painel/descontos', priority: 'low' },
      { id: 'newsletter', title: 'Capte e-mails na newsletter', done: subscribers > 0,
        detail: subscribers > 0 ? `${subscribers} inscrito(s).` : 'Nenhum inscrito ainda. Mantenha o bloco de newsletter na vitrine.',
        href: '/painel/clientes', priority: 'low' },
      { id: 'first-order', title: 'Receba o primeiro pedido', done: orders > 0,
        detail: orders > 0 ? `${orders} pedido(s) recebidos.` : 'Divulgue o link da loja para gerar pedidos.',
        href: '/painel/pedidos', priority: 'medium' },
    );
    if (plan && used >= plan.products * 0.8) {
      items.push({ id: 'plan-limit', title: 'Você está perto do limite de produtos do plano', done: false,
        detail: `${used} de ${plan.products} produtos usados no plano ${plan.name}.`, href: '/painel/planos', priority: 'medium' });
    }
    const score = Math.round((items.filter((i) => i.done).length / items.length) * 100);
    return { stores: stores.map((s) => ({ id: s.id, name: s.name })), score, items };
  }

  // ───────── integrations ─────────

  async integrations(user: SessionUser) {
    const stores = await this.stores.listForUser(user);
    const ids = stores.map((s) => s.id);
    const env = (name: string) => !!process.env[name]?.trim();
    const db = isDatabaseConfigured();

    const [lastSync, products, verifiedDomains, accounts] = db
      ? await Promise.all([
          this.prisma.catalogSyncRun.findFirst({ where: { supplierCode: 'xnamai' }, orderBy: { startedAt: 'desc' } }),
          this.prisma.product.count({ where: { supplier: { code: 'xnamai' } } }),
          this.prisma.customDomain.count({ where: { storeId: { in: ids }, verificationStatus: 'VERIFIED' } }),
          this.prisma.marketplaceAccount.findMany({ where: { storeId: { in: ids }, active: true }, select: { channel: true } }),
        ])
      : [null, 0, 0, [] as Array<{ channel: string }>];
    const connected = (channel: string) => accounts.filter((a) => a.channel === channel).length;
    const supplierConfigured = env('MERCOS_ADAPTOR_API_KEY') || env('XNAMAI_BI_API_KEY') || env('XNAMAI_BI_BEARER');

    return {
      database: db,
      integrations: [
        { id: 'xnamai', name: 'Xnamai (fornecedor)', category: 'Fornecedor',
          status: supplierConfigured ? 'connected' : 'not_configured',
          detail: supplierConfigured
            ? `${products} produto(s) sincronizados${lastSync ? `; última sincronização ${lastSync.status === 'SYNCED' ? 'concluída' : lastSync.status === 'ERROR' ? 'com erro' : 'pendente'} em ${lastSync.startedAt.toISOString()}` : ''}.`
            : 'Credenciais do fornecedor não configuradas no servidor.',
          href: '/painel/fornecedores/xnamai', action: 'Abrir catálogo' },
        { id: 'asaas', name: 'Asaas (assinaturas)', category: 'Pagamentos',
          status: this.billing.checkoutEnabled() ? 'connected' : 'inactive',
          detail: this.billing.checkoutEnabled() ? 'Cobrança de planos ativa.' : 'Checkout de planos ainda não habilitado no servidor.',
          href: '/painel/planos', action: 'Ver planos' },
        { id: 'domains', name: 'Domínio próprio (Vercel)', category: 'Loja virtual',
          status: env('VERCEL_API_TOKEN') && env('VERCEL_PROJECT_ID') ? (verifiedDomains > 0 ? 'connected' : 'available') : 'not_configured',
          detail: env('VERCEL_API_TOKEN') && env('VERCEL_PROJECT_ID')
            ? `${verifiedDomains} domínio(s) verificado(s).` : 'Integração com a Vercel não configurada no servidor.',
          href: '/painel/lojas', action: 'Gerenciar domínios' },
        { id: 'mercado_livre', name: 'Mercado Livre', category: 'Marketplace',
          status: connected('MERCADO_LIVRE') > 0 ? 'connected' : env('ML_CLIENT_ID') ? 'available' : 'not_configured',
          detail: connected('MERCADO_LIVRE') > 0 ? `${connected('MERCADO_LIVRE')} conta(s) conectada(s).` : env('ML_CLIENT_ID') ? 'Pronto para conectar.' : 'Aplicativo OAuth ainda não registrado.',
          href: '/painel/canais/marketplaces', action: 'Abrir canais' },
        { id: 'shopee', name: 'Shopee', category: 'Marketplace',
          status: connected('SHOPEE') > 0 ? 'connected' : env('SHOPEE_PARTNER_ID') ? 'available' : 'not_configured',
          detail: connected('SHOPEE') > 0 ? `${connected('SHOPEE')} conta(s) conectada(s).` : env('SHOPEE_PARTNER_ID') ? 'Pronto para conectar.' : 'Conta de parceiro Shopee ainda não configurada.',
          href: '/painel/canais/marketplaces', action: 'Abrir canais' },
        { id: 'google', name: 'Login com Google', category: 'Conta',
          status: env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET') ? 'connected' : 'not_configured',
          detail: env('GOOGLE_CLIENT_ID') ? 'Entrada com Google disponível.' : 'Credenciais OAuth do Google não configuradas.',
          href: '/painel/configuracoes', action: 'Configurações' },
      ],
    };
  }
}
