/**
 * End-to-end checks of the store operations flows against a REAL PostgreSQL.
 * Run with:  TEST_DATABASE_URL=postgresql://... npm run test:e2e -- store-operations
 * (migrations must already be applied). Skipped when TEST_DATABASE_URL is absent.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { encodeSession } from '../src/auth/auth.util';
import { AppModule } from '../src/app.module';
import { SuppliersService } from '../src/suppliers/suppliers.service';

const DB = process.env.TEST_DATABASE_URL;
const maybe = DB ? describe : describe.skip;

const supplierCatalog = [
  { externalId: 'X1', sku: 'SKU-X1', title: 'Produto do fornecedor X1', description: 'Descrição do fornecedor', costPrice: 100,
    minimumPrice: 80, stock: 10, active: true, imageUrls: ['https://arquivos.mercos.com/media/x1.jpg'], categoryName: 'Casa' },
  { externalId: 'Y2', sku: 'SKU-Y2', title: 'Produto do fornecedor Y2', description: null, costPrice: 50,
    minimumPrice: null, stock: 0, active: true, imageUrls: [], categoryName: 'Cozinha' },
  { externalId: 'Z3', sku: 'SKU-Z3', title: 'Produto Z3', description: null, costPrice: 20,
    minimumPrice: null, stock: 5, active: true, imageUrls: [], categoryName: 'Cozinha' },
];
const fakeSuppliers = {
  findImportProduct: async (id: string) => supplierCatalog.find((p) => p.externalId === id),
  getMemoryCatalog: () => supplierCatalog,
  onModuleInit: () => undefined,
};

maybe('Store operations (real PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const userA = { id: 'user_a', email: 'a@example.com', name: 'Lojista A' };
  const userB = { id: 'user_b', email: 'b@example.com', name: 'Lojista B' };
  let tokenA = '';
  let tokenB = '';
  let storeA = '';
  let storeB = '';
  const auth = (t: string) => ({ 'x-dropmai-user': t });
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.DATABASE_URL = DB;
    process.env.DROPMAI_USE_MOCK = 'false';
    process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret';
    process.env.PUBLIC_API_URL = 'https://api.example.test';
    prisma = new PrismaClient({ datasources: { db: { url: DB } } });
    for (const t of ['OrderItem', 'Order', 'Coupon', 'StoreSubscriber', 'StorePage', 'StoreProduct', 'ProductVariant', 'Product',
      'Supplier', 'CustomDomain', 'StoreMember', 'Store', 'BillingSubscription', 'Account', 'User']) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${t}" CASCADE`);
    }
    for (const u of [userA, userB]) {
      await prisma.user.create({ data: { id: u.id, email: u.email, name: u.name } });
      await prisma.billingSubscription.create({ data: { userId: u.id, planId: 'basico', monthlyPriceCents: 14900,
        status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000) } });
    }
    storeA = (await prisma.store.create({ data: { slug: 'loja-a', name: 'Loja A', status: 'ACTIVE',
      members: { create: { userId: userA.id, role: 'OWNER' } } } })).id;
    storeB = (await prisma.store.create({ data: { slug: 'loja-b', name: 'Loja B', status: 'ACTIVE',
      members: { create: { userId: userB.id, role: 'OWNER' } } } })).id;
    tokenA = encodeSession(userA);
    tokenB = encodeSession(userB);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SuppliersService).useValue(fakeSuppliers).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('product import / isolation between stores', () => {
    it('imports from supplier data and ignores cost/stock/title sent by the browser', async () => {
      const res = await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({
        externalId: 'X1', priceMode: 'fixed', sellPrice: 150,
        title: 'HACKED', description: 'HACKED', costPrice: 1, stock: 99999, imageUrl: 'https://evil.test/x.png',
      }).expect(201);
      expect(res.body.listing.sellPrice).toBe(150);
      expect(res.body.listing.costPrice).toBe(100);
      const product = await prisma.product.findFirstOrThrow({ where: { externalId: 'X1' } });
      expect(Number(product.costPrice)).toBe(100);
      expect(Number(product.stock)).toBe(10);
      expect(product.title).toBe('Produto do fornecedor X1');
      expect(product.description).toBe('Descrição do fornecedor');
    });

    it('a second store sets its own price and never changes the shared product or the first store', async () => {
      await api().post(`/api/v1/stores/${storeB}/products/import`).set(auth(tokenB))
        .send({ externalId: 'X1', priceMode: 'markup', markupPercent: 60, costPrice: 5, stock: 1 }).expect(201);
      const a = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA } });
      const b = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeB } });
      expect(Number(a.sellPrice)).toBe(150);
      expect(Number(b.sellPrice)).toBe(160);
      expect(a.productId).toBe(b.productId);
      const product = await prisma.product.findUniqueOrThrow({ where: { id: a.productId } });
      expect(Number(product.costPrice)).toBe(100);
      expect(Number(product.stock)).toBe(10);
    });

    it('rejects invalid prices on the server', async () => {
      for (const body of [{ sellPrice: -5 }, { sellPrice: 'abc' }, { sellPrice: 99999999 }, { markupPercent: -1 },
        { priceMode: 'fixed', sellPrice: 0 }]) {
        await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA))
          .send({ externalId: 'Z3', ...body }).expect(400);
      }
      // X1 has a supplier minimum price of 80: selling below it is rejected (nothing is created)
      await api().post(`/api/v1/stores/${storeB}/products/import`).set(auth(tokenB))
        .send({ externalId: 'X1', priceMode: 'fixed', sellPrice: 10 }).expect(400);
      expect(await prisma.storeProduct.count({ where: { storeId: storeA } })).toBe(1);
    });

    it('cannot import into, list, edit or delete from a store the user does not belong to', async () => {
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenB)).send({ externalId: 'Z3', sellPrice: 40 }).expect(404);
      await api().get(`/api/v1/stores/${storeA}/products`).set(auth(tokenB)).expect(404);
      const listing = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA } });
      await api().patch(`/api/v1/stores/${storeB}/products/${listing.id}`).set(auth(tokenB)).send({ title: 'x' }).expect(404);
      await api().delete(`/api/v1/stores/${storeB}/products/${listing.id}`).set(auth(tokenB)).expect(404);
      await api().get('/api/v1/stores/x/products').expect(401);
    });

    it('edits title, description, image, price and visibility per store only', async () => {
      const listing = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA } });
      const res = await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).send({
        title: 'Título da Loja A', description: 'Descrição A', imageUrl: 'https://cdn.example.test/a.jpg',
        priceMode: 'fixed', sellPrice: 175.5, costPrice: 1, stock: 3,
      }).expect(200);
      expect(res.body.listing).toMatchObject({ title: 'Título da Loja A', description: 'Descrição A', sellPrice: 175.5, costPrice: 100, stock: 10 });
      expect(res.body.listing.imageUrl).toBe('https://cdn.example.test/a.jpg');

      const listB = await api().get(`/api/v1/stores/${storeB}/products`).set(auth(tokenB)).expect(200);
      expect(listB.body.products[0]).toMatchObject({ title: 'Produto do fornecedor X1', sellPrice: 160, description: 'Descrição do fornecedor' });
      const shared = await prisma.product.findFirstOrThrow({ where: { externalId: 'X1' } });
      expect(shared.title).toBe('Produto do fornecedor X1');

      await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).send({ imageUrl: 'javascript:alert(1)' }).expect(400);
      await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).send({ sellPrice: -1 }).expect(400);
      await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).send({ sellPrice: 10, priceMode: 'fixed' }).expect(400);
      // clearing overrides restores supplier data
      const cleared = await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA))
        .send({ title: null, description: null, imageUrl: null }).expect(200);
      expect(cleared.body.listing.title).toBe('Produto do fornecedor X1');
      expect(cleared.body.listing.description).toBe('Descrição do fornecedor');
      await api().patch(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).send({ title: 'Título da Loja A' }).expect(200);
    });

    it('lists with pagination, search and status filter', async () => {
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({ externalId: 'Y2', sellPrice: 80, publishedOnSite: false }).expect(201);
      const all = await api().get(`/api/v1/stores/${storeA}/products?pageSize=1&page=2`).set(auth(tokenA)).expect(200);
      expect(all.body).toMatchObject({ total: 2, totalPages: 2, page: 2, summary: { total: 2, published: 1, draft: 1, inactive: 0 } });
      expect(all.body.products).toHaveLength(1);
      const draft = await api().get(`/api/v1/stores/${storeA}/products?status=draft`).set(auth(tokenA)).expect(200);
      expect(draft.body.products.map((p: { externalId: string }) => p.externalId)).toEqual(['Y2']);
      const q = await api().get(`/api/v1/stores/${storeA}/products?q=loja%20a`).set(auth(tokenA)).expect(200);
      expect(q.body.total).toBe(1);
      await api().get(`/api/v1/stores/${storeA}/products?pageSize=1000`).set(auth(tokenA)).expect(400);
    });

    it('shows only published, active listings (with image) on the public storefront', async () => {
      const res = await api().get('/api/v1/public/stores/loja-a/products').expect(200);
      expect(res.body.products).toHaveLength(1);
      expect(res.body.products[0]).toMatchObject({ title: 'Título da Loja A', sellPrice: 175.5, stock: 10 });
      expect(res.body.products[0].imageUrl).toContain('arquivos.mercos.com');
      const draftStore = await api().get('/api/v1/public/stores/loja-b/products').expect(200);
      expect(draftStore.body.products[0].sellPrice).toBe(160);
    });

    it('re-pricing an existing product is allowed when the plan product limit is reached; new ones are blocked', async () => {
      const shared = await prisma.supplier.findFirstOrThrow();
      const filler = Array.from({ length: 497 }, (_, i) => ({ supplierId: shared.id, externalId: `F${i}`, title: `Filler ${i}` }));
      await prisma.product.createMany({ data: filler });
      const ids = await prisma.product.findMany({ where: { externalId: { startsWith: 'F' } }, select: { id: true } });
      await prisma.storeProduct.createMany({ data: ids.map((p) => ({ storeId: storeA, productId: p.id, sellPrice: 10, publishedOnSite: false })) });
      expect(await prisma.storeProduct.count({ where: { store: { members: { some: { userId: userA.id } } } } })).toBe(499);
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({ externalId: 'NOPE', sellPrice: 40 }).expect(404);
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({ externalId: 'Z3', sellPrice: 40 }).expect(201); // 500th
      // at the limit now: reprice existing OK, brand new blocked
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({ externalId: 'X1', priceMode: 'markup', markupPercent: 70 }).expect(201);
      expect(Number((await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA, product: { externalId: 'X1' } } })).sellPrice)).toBe(170);
      const extra = await prisma.product.create({ data: { supplierId: shared.id, externalId: 'EXTRA', title: 'Extra', costPrice: 10 } });
      await api().post(`/api/v1/stores/${storeA}/products/import`).set(auth(tokenA)).send({ productId: extra.id, sellPrice: 20 }).expect(409);
      await prisma.storeProduct.deleteMany({ where: { storeId: storeA, product: { externalId: { startsWith: 'F' } } } });
    });

    it('removes a listing from one store without touching the shared product or other stores', async () => {
      const listing = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA, product: { externalId: 'Z3' } } });
      await api().delete(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).expect(200);
      await api().delete(`/api/v1/stores/${storeA}/products/${listing.id}`).set(auth(tokenA)).expect(404);
      expect(await prisma.product.count({ where: { externalId: 'Z3' } })).toBe(1);
      expect(await prisma.storeProduct.count({ where: { storeId: storeB } })).toBe(1);
    });
  });

  describe('orders, coupons and customers', () => {
    let listingA = '';
    let couponId = '';
    const order = (slug: string, email: string, extra: Record<string, unknown> = {}) =>
      api().post(`/api/v1/public/stores/${slug}/orders`).send({ storeProductId: listingA, quantity: 1,
        customerName: 'Cliente Teste', customerEmail: email, customerPhone: '11999990000', ...extra });

    beforeAll(async () => {
      listingA = (await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeA, product: { externalId: 'X1' } } })).id; // sells at 170
    });

    it('validates and manages coupons', async () => {
      await api().post(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA)).send({ code: 'x', type: 'PERCENT', value: 10 }).expect(400);
      await api().post(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA)).send({ code: 'BIG', type: 'PERCENT', value: 150 }).expect(400);
      await api().post(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA)).send({ code: 'NEG', type: 'FIXED', value: -3 }).expect(400);
      const ok = await api().post(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA))
        .send({ code: 'promo10', type: 'PERCENT', value: 10, maxUses: 1 }).expect(201);
      couponId = ok.body.coupon.id;
      expect(ok.body.coupon.code).toBe('PROMO10');
      await api().post(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA)).send({ code: 'PROMO10', type: 'FIXED', value: 5 }).expect(409);
      await api().get(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenB)).expect(404);
      const list = await api().get(`/api/v1/stores/${storeA}/coupons`).set(auth(tokenA)).expect(200);
      expect(list.body.coupons).toHaveLength(1);
    });

    it('previews and applies the discount on the server, with limited uses', async () => {
      const preview = await api().post('/api/v1/public/stores/loja-a/coupons/check')
        .send({ code: 'promo10', storeProductId: listingA, quantity: 2 }).expect(201);
      expect(preview.body).toMatchObject({ subtotal: 340, discount: 34, total: 306 });

      const first = await order('loja-a', 'maria@example.com', { couponCode: 'promo10', quantity: 2, total: 1, discountTotal: 999 }).expect(201);
      const saved = await prisma.order.findUniqueOrThrow({ where: { id: first.body.orderId } });
      expect(Number(saved.total)).toBe(306);
      expect(Number(saved.discountTotal)).toBe(34);
      expect(saved.couponCode).toBe('PROMO10');

      await order('loja-a', 'joao@example.com', { couponCode: 'PROMO10' }).expect(409); // maxUses 1
      await order('loja-a', 'joao@example.com', { couponCode: 'NAOEXISTE' }).expect(400);
      expect((await prisma.coupon.findUniqueOrThrow({ where: { id: couponId } })).usedCount).toBe(1);

      // the code belongs to store A only
      const otherListing = (await prisma.storeProduct.findFirstOrThrow({ where: { storeId: storeB } })).id;
      await api().post('/api/v1/public/stores/loja-b/orders').send({ storeProductId: otherListing, quantity: 1,
        customerName: 'Cliente B', customerEmail: 'b1@example.com', couponCode: 'PROMO10' }).expect(400);
    });

    it('changes order status along valid transitions and gives the coupon use back on cancellation', async () => {
      const o = await prisma.order.findFirstOrThrow({ where: { storeId: storeA, customerEmail: 'maria@example.com' } });
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenB)).send({ status: 'PAID' }).expect(404);
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenA)).send({ status: 'DELIVERED' }).expect(409);
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenA)).send({ status: 'NOPE' }).expect(400);
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenA)).send({ status: 'PAID' }).expect(200);
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenA)).send({ status: 'CANCELLED' }).expect(200);
      await api().patch(`/api/v1/stores/${storeA}/orders/${o.id}`).set(auth(tokenA)).send({ status: 'PAID' }).expect(409);
      expect((await prisma.coupon.findUniqueOrThrow({ where: { id: couponId } })).usedCount).toBe(0);
    });

    it('lists customers per store from real orders, never leaking across stores', async () => {
      await order('loja-a', 'maria@example.com', { quantity: 1 }).expect(201); // 170
      await order('loja-a', 'maria@example.com', { quantity: 2 }).expect(201); // 340
      const ids = (await prisma.order.findMany({ where: { storeId: storeA, customerEmail: 'maria@example.com', status: 'PENDING' } })).map((o) => o.id);
      for (const id of ids) await api().patch(`/api/v1/stores/${storeA}/orders/${id}`).set(auth(tokenA)).send({ status: 'PAID' }).expect(200);

      const res = await api().get('/api/v1/customers').set(auth(tokenA)).expect(200);
      const maria = res.body.customers.find((c: { email: string }) => c.email === 'maria@example.com');
      expect(maria).toMatchObject({ orders: 3, validOrders: 2, totalSpent: 510, name: 'Cliente Teste', storeName: 'Loja A' });
      expect(res.body.customers.every((c: { storeId: string }) => c.storeId === storeA)).toBe(true);

      const b = await api().get('/api/v1/customers').set(auth(tokenB)).expect(200);
      expect(b.body.customers).toHaveLength(0);
      await api().get(`/api/v1/customers?storeId=${storeA}`).set(auth(tokenB)).expect(404);
      const search = await api().get('/api/v1/customers?q=MARIA').set(auth(tokenA)).expect(200);
      expect(search.body.total).toBe(1);
      await api().get('/api/v1/customers').expect(401);
    });

    it('computes analytics, wallet and growth from real data and scopes them to the user', async () => {
      const a = await api().get('/api/v1/analytics?days=30').set(auth(tokenA)).expect(200);
      expect(a.body.totals).toMatchObject({ confirmedOrders: 2, revenue: 510, cancelled: 1, averageTicket: 255 });
      expect(a.body.daily).toHaveLength(30);
      expect(a.body.topProducts[0]).toMatchObject({ quantity: 3, revenue: 510 });
      const bAn = await api().get('/api/v1/analytics').set(auth(tokenB)).expect(200);
      expect(bAn.body.totals.revenue).toBe(0);
      await api().get(`/api/v1/analytics?storeId=${storeA}`).set(auth(tokenB)).expect(404);

      const w = await api().get('/api/v1/wallet').set(auth(tokenA)).expect(200);
      expect(w.body.summary).toMatchObject({ gross: 510, supplierCost: 300, estimatedProfit: 210, confirmedOrders: 2 });
      expect(w.body.subscription).toMatchObject({ plan: 'Básico' });

      const g = await api().get('/api/v1/growth').set(auth(tokenA)).expect(200);
      expect(g.body.items.find((i: { id: string }) => i.id === 'first-order').done).toBe(true);
      expect(g.body.items.find((i: { id: string }) => i.id === 'catalog').done).toBe(true);

      const i = await api().get('/api/v1/integrations').set(auth(tokenA)).expect(200);
      expect(JSON.stringify(i.body)).not.toMatch(/\$aact_|test-secret/);
      expect(i.body.integrations.length).toBeGreaterThan(3);
    });
  });

  describe('content and newsletter', () => {
    it('manages pages and serves only published ones publicly', async () => {
      const created = await api().post(`/api/v1/stores/${storeA}/pages`).set(auth(tokenA))
        .send({ title: 'Política de Troca', body: 'Trocas em até 7 dias.' }).expect(201);
      expect(created.body.page.slug).toBe('politica-de-troca');
      await api().post(`/api/v1/stores/${storeA}/pages`).set(auth(tokenA)).send({ title: 'Política de Troca', body: 'x' }).expect(409);
      const draft = await api().post(`/api/v1/stores/${storeA}/pages`).set(auth(tokenA)).send({ title: 'Rascunho', body: 'x', published: false }).expect(201);
      await api().patch(`/api/v1/stores/${storeA}/pages/${created.body.page.id}`).set(auth(tokenB)).send({ body: 'hack' }).expect(404);
      const pub = await api().get('/api/v1/public/stores/loja-a/pages').expect(200);
      expect(pub.body.pages).toEqual([{ slug: 'politica-de-troca', title: 'Política de Troca' }]);
      await api().get('/api/v1/public/stores/loja-a/pages/rascunho').expect(404);
      await api().get('/api/v1/public/stores/loja-b/pages/politica-de-troca').expect(404);
      const one = await api().get('/api/v1/public/stores/loja-a/pages/politica-de-troca').expect(200);
      expect(one.body.page.body).toBe('Trocas em até 7 dias.');
      await api().delete(`/api/v1/stores/${storeA}/pages/${draft.body.page.id}`).set(auth(tokenA)).expect(200);
    });

    it('stores newsletter subscribers once per store and rejects bad input', async () => {
      await api().post('/api/v1/public/stores/loja-a/subscribers').send({ email: 'Fan@Example.com' }).expect(201);
      await api().post('/api/v1/public/stores/loja-a/subscribers').send({ email: 'fan@example.com' }).expect(201);
      await api().post('/api/v1/public/stores/loja-a/subscribers').send({ email: 'not-an-email' }).expect(400);
      await api().post('/api/v1/public/stores/loja-a/subscribers').send({ email: 'bot@example.com', website: 'spam' }).expect(201);
      expect(await prisma.storeSubscriber.count({ where: { storeId: storeA } })).toBe(1);
      await api().post('/api/v1/public/stores/naoexiste/subscribers').send({ email: 'x@example.com' }).expect(404);
      const list = await api().get('/api/v1/subscribers').set(auth(tokenA)).expect(200);
      expect(list.body.subscribers.map((s: { email: string }) => s.email)).toEqual(['fan@example.com']);
      expect((await api().get('/api/v1/subscribers').set(auth(tokenB)).expect(200)).body.total).toBe(0);
    });
  });
});
