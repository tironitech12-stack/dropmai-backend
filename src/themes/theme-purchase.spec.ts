import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { applyThemePurchaseEvent } from './theme-purchase.events';

const user = { id: 'user_1', email: 'seller@example.com', name: 'Seller' };

describe('theme checkout', () => {
  const originalFetch = global.fetch;
  const make = () => {
    const prisma = {
      store: { findFirst: jest.fn().mockResolvedValue({ id: 'store_1' }) },
      themePurchase: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'tp_1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      asaasWebhookEvent: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return {
      prisma,
      service: new BillingService(prisma as unknown as PrismaService),
    };
  };

  beforeEach(() => {
    process.env.ASAAS_CHECKOUT_ENABLED = 'true';
    process.env.DROPMAI_BILLING_LAUNCH_READY = 'true';
    process.env.ASAAS_API_KEY = '$aact_prod_test';
    process.env.ASAAS_BASE_URL = 'https://api.asaas.com/v3';
    process.env.FRONTEND_URL = 'https://dropmai.com.br';
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ id: 'chk_1' }) });
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('charges the server price once, never a price sent by the browser', async () => {
    const { service, prisma } = make();
    const result = await service.themeCheckout('user_1', 'store_1', 'quilate');
    expect(result.url).toBe('https://asaas.com/checkoutSession/show?id=chk_1');
    const body = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[0][1].body as string,
    );
    expect(body).toMatchObject({
      chargeTypes: ['DETACHED'],
      billingTypes: ['PIX', 'CREDIT_CARD'],
      externalReference: 'tp_1',
      items: [{ value: 349, quantity: 1 }],
    });
    expect(prisma.themePurchase.create).toHaveBeenCalledWith({
      data: {
        userId: 'user_1',
        storeId: 'store_1',
        themeId: 'quilate',
        amountCents: 34900,
      },
    });
  });

  it('refuses a free theme, a store of someone else and a theme already owned', async () => {
    const a = make();
    await expect(
      a.service.themeCheckout('user_1', 'store_1', 'vitrine'),
    ).rejects.toThrow('gratuito');
    a.prisma.store.findFirst.mockResolvedValueOnce(null);
    await expect(
      a.service.themeCheckout('user_1', 'store_2', 'quilate'),
    ).rejects.toThrow('Loja não encontrada');
    a.prisma.themePurchase.findFirst.mockResolvedValueOnce({
      id: 'old',
      status: 'PAID',
    });
    await expect(
      a.service.themeCheckout('user_1', 'store_1', 'quilate'),
    ).rejects.toThrow('já é seu');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('stays closed while payments are not enabled', async () => {
    delete process.env.DROPMAI_BILLING_LAUNCH_READY;
    await expect(
      make().service.themeCheckout('user_1', 'store_1', 'quilate'),
    ).rejects.toThrow('ainda não habilitado');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('theme purchase events', () => {
  const row = {
    id: 'tp_1',
    storeId: 'store_1',
    themeId: 'quilate',
    amountCents: 34900,
    status: 'PENDING',
    checkoutId: 'chk_1',
  };
  const tx = (current: Record<string, unknown> | null = row) => ({
    themePurchase: {
      findFirst: jest.fn().mockResolvedValue(current),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    store: { findUnique: jest.fn().mockResolvedValue(null), update: jest.fn() },
  });
  const paid = (value: number, chargeTypes = ['DETACHED']) => ({
    id: 'e',
    event: 'CHECKOUT_PAID',
    checkout: { id: 'chk_1', chargeTypes, items: [{ value, quantity: 1 }] },
  });

  it('releases the theme only for the exact amount, paid once', async () => {
    const ok = tx();
    expect(await applyThemePurchaseEvent(ok as never, paid(349))).toBe(true);
    expect(ok.themePurchase.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PAID' }),
      }),
    );
    for (const forged of [paid(1), paid(349, ['RECURRENT'])]) {
      const t = tx();
      await applyThemePurchaseEvent(t as never, forged);
      expect(t.themePurchase.updateMany).not.toHaveBeenCalled();
    }
  });

  it('leaves events of other products alone', async () => {
    expect(await applyThemePurchaseEvent(tx(null) as never, paid(349))).toBe(
      false,
    );
  });

  it('takes the licence back and moves the live store to a free theme on refund', async () => {
    const t = tx({ ...row, status: 'PAID' });
    t.store.findUnique.mockResolvedValue({
      id: 'store_1',
      name: 'Loja',
      logoUrl: null,
      themeId: 'quilate',
      themeSettings: { brand: { name: 'Loja' }, puck: { root: {} } },
    });
    await applyThemePurchaseEvent(t as never, {
      id: 'e2',
      event: 'PAYMENT_REFUNDED',
      payment: { externalReference: 'tp_1' },
    });
    expect(t.themePurchase.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'REFUNDED' } }),
    );
    expect(t.store.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ themeId: 'vitrine' }),
      }),
    );
  });
});

describe('refund of a theme mixed into another one', () => {
  const run = async (themeSettings: unknown) => {
    const t = {
      themePurchase: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            id: 'tp_1',
            storeId: 'store_1',
            themeId: 'quilate',
            amountCents: 34900,
            status: 'PAID',
          }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      store: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'store_1',
            name: 'Loja',
            logoUrl: null,
            themeId: 'asfalto',
            themeSettings,
          }),
        update: jest.fn(),
      },
    };
    await applyThemePurchaseEvent(t as never, {
      id: 'e',
      event: 'PAYMENT_CHARGEBACK_REQUESTED',
      payment: { externalReference: 'tp_1' },
    });
    return t.store.update;
  };

  it('drops every page that uses it and keeps the licensed base theme', async () => {
    const update = await run({
      brand: { name: 'Loja' },
      puck: {
        root: { props: { themeId: 'quilate' } },
        content: [{ type: 'AsDrop' }],
      },
      history: {
        minimal: { content: [{ type: 'QlIndex' }] },
        solar: { content: [{ type: 'HeroBanner' }] },
      },
    });
    const { data } = update.mock.calls[0][0];
    expect(data.themeId).toBe('asfalto');
    expect(data.themeSettings.puck).toBeUndefined();
    expect(Object.keys(data.themeSettings.history)).toEqual(['solar']);
  });

  it('cannot be blocked by hiding a section very deep or outside a list', async () => {
    let deep: unknown = { type: 'QlRing' };
    for (let i = 0; i < 50000; i++) deep = [deep];
    for (const puck of [
      { content: deep },
      { zones: { a: [{ type: 'X', props: { slot: { type: 'QlHero' } } }] } },
    ]) {
      const update = await run({ puck });
      expect(update.mock.calls[0][0].data.themeSettings.puck).toBeUndefined();
    }
  });

  it('leaves a page that does not use the theme alone', async () => {
    expect(
      await run({ puck: { content: [{ type: 'AsDrop' }] } }),
    ).not.toHaveBeenCalled();
  });
});

describe('theme licence on publishing', () => {
  const store = {
    id: 'store_1',
    slug: 'loja',
    name: 'Loja',
    status: 'ACTIVE',
    themeId: 'vitrine',
    themeSettings: null,
    createdAt: new Date(),
  };
  const make = (owned: string[]) => {
    const prisma = {
      store: {
        findFirst: jest.fn().mockResolvedValue(store),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(store),
      },
      themePurchase: {
        findMany: jest
          .fn()
          .mockResolvedValue(owned.map((themeId) => ({ themeId }))),
      },
    };
    return {
      prisma,
      service: new StoresService(prisma as unknown as PrismaService),
    };
  };
  beforeAll(() => {
    process.env.DATABASE_URL = 'postgresql://test';
  });
  afterAll(() => {
    delete process.env.DATABASE_URL;
  });

  it('blocks applying or publishing an unpaid theme', async () => {
    const { service, prisma } = make([]);
    await expect(
      service.applyTheme('store_1', user, 'quilate'),
    ).rejects.toThrow('Compre o tema');
    await expect(
      service.updateThemeSettings('store_1', user, {
        themeSettings: { puck: { content: [{ type: 'VoHero' }] } },
      }),
    ).rejects.toThrow('Compre o tema');
    expect(prisma.store.updateMany).not.toHaveBeenCalled();
  });

  it('publishes once the store owns it', async () => {
    const { service, prisma } = make(['quilate']);
    await service.applyTheme('store_1', user, 'quilate');
    expect(prisma.store.updateMany).toHaveBeenCalled();
  });
});
