import { BillingService } from './billing.service';
import { PrismaService } from '../prisma/prisma.service';

describe('BillingService checkout', () => {
  const row = { id: 'bill_1', userId: 'user_1', status: 'PENDING' };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'user_1', email: 'seller@example.com', name: 'Seller' }) },
    billingSubscription: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(row),
      update: jest.fn().mockResolvedValue(row),
    },
    asaasWebhookEvent: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService;
  const service = new BillingService(prisma);
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.billingSubscription.findFirst as jest.Mock).mockResolvedValue(null);
    process.env.ASAAS_CHECKOUT_ENABLED = 'true';
    process.env.DROPMAI_BILLING_LAUNCH_READY = 'true';
    process.env.ASAAS_API_KEY = '$aact_prod_test';
    process.env.ASAAS_BASE_URL = 'https://api.asaas.com/v3';
    process.env.FRONTEND_URL = 'https://dropmai.vercel.app';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'checkout_1' }) });
  });

  afterAll(() => { global.fetch = originalFetch; });

  it('sends the server price and recurring 12-month terms to Asaas', async () => {
    const result = await service.checkout('user_1', 'premium', true);
    expect(result.url).toBe('https://asaas.com/checkoutSession/show?id=checkout_1');
    const [url, request] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.asaas.com/v3/checkouts');
    const body = JSON.parse(request.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      billingTypes: ['CREDIT_CARD'], chargeTypes: ['RECURRENT'], externalReference: 'bill_1',
      items: [{ value: 449, quantity: 1 }], subscription: { cycle: 'MONTHLY' },
    });
    expect((body.subscription as Record<string, unknown>).endDate).toBeUndefined();
    expect(body.customerData).toBeUndefined();
    expect((body.subscription as Record<string, unknown>).nextDueDate).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  });

  it('does not create a real checkout without the accepted term', async () => {
    await expect(service.checkout('user_1', 'basico', false)).rejects.toThrow('Confirme a fidelidade');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('creates a new checkout when the pending one expired', async () => {
    (prisma.billingSubscription.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'old', status: 'PENDING', checkoutId: 'old_checkout', planId: 'basico', createdAt: new Date(0) });
    await service.checkout('user_1', 'basico', true);
    expect(prisma.billingSubscription.update).toHaveBeenCalledWith({ where: { id: 'old' }, data: { status: 'FAILED' } });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps checkout closed until launch verification is complete', async () => {
    delete process.env.DROPMAI_BILLING_LAUNCH_READY;
    await expect(service.checkout('user_1', 'basico', true)).rejects.toThrow('Checkout ainda não habilitado');
    expect(global.fetch).not.toHaveBeenCalled();
  });

});

describe('BillingService cancellation', () => {
  const row = { id: 'bill_1', userId: 'user_1', status: 'ACTIVE',
    asaasSubscriptionId: 'sub_1', termEndsAt: new Date('2027-12-08T00:00:00Z'), cancellationRequestedAt: null };
  const prisma = { billingSubscription: {
    findFirst: jest.fn().mockResolvedValue(row), update: jest.fn().mockResolvedValue(row),
  } } as unknown as PrismaService;
  const service = new BillingService(prisma);
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.ASAAS_API_KEY = '$aact_prod_test';
    process.env.ASAAS_BASE_URL = 'https://api.asaas.com/v3';
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    jest.spyOn(service, 'current').mockResolvedValue({ subscription: null, hasAccess: false });
  });
  afterAll(() => { global.fetch = originalFetch; });

  it('schedules the end at the close of the 12-month commitment', async () => {
    await service.requestCancellation('user_1');
    const [url, request] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.asaas.com/v3/subscriptions/sub_1');
    expect(JSON.parse(request.body as string)).toEqual({ endDate: '2027-12-07' });
    expect((prisma.billingSubscription.update as jest.Mock)).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ cancellationRequestedAt: expect.any(Date) }),
    }));
  });
});

describe('BillingService test access', () => {
  it('grants access for a trial without treating it as a paid Asaas subscription', async () => {
    const trial = { id: 'trial_1', planId: 'basico', status: 'TRIAL',
      currentPeriodEnd: new Date(Date.now() + 24 * 60 * 60 * 1000), termEndsAt: null,
      cancellationRequestedAt: null };
    const prisma = { billingSubscription: { findFirst: jest.fn()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(trial) } } as unknown as PrismaService;
    const current = await new BillingService(prisma).current('user_1');
    expect(current).toMatchObject({ hasAccess: true, subscription: { planId: 'basico', status: 'TRIAL' } });
  });
});

describe('BillingService webhook processing', () => {
  const update = jest.fn().mockResolvedValue({});
  const tx = {
    themePurchase: { findFirst: jest.fn().mockResolvedValue(null) },
    asaasWebhookEvent: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
    billingSubscription: {
      findUnique: jest.fn().mockResolvedValue({ id: 'bill_1', status: 'PENDING', monthlyPriceCents: 14900 }),
      update,
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    store: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    $transaction: (callback: (client: typeof tx) => Promise<void>) => callback(tx),
    asaasWebhookEvent: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService;
  const service = new BillingService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.asaasWebhookEvent.findUnique.mockResolvedValue(null);
  });

  it('activates the matching checkout only after CHECKOUT_PAID', async () => {
    await service.process({ id: 'evt_1', event: 'CHECKOUT_PAID', checkout: { id: 'co_1', customer: 'cus_1', chargeTypes: ['RECURRENT'], items: [{ value: 149, quantity: 1 }] } });
    expect(tx.billingSubscription.findUnique).toHaveBeenCalledWith({ where: { checkoutId: 'co_1' } });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'bill_1' }, data: expect.objectContaining({ status: 'ACTIVE', asaasCustomerId: 'cus_1' }),
    }));
    expect(tx.store.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'ACTIVE' } }));
  });

  it('does not process an already completed event again', async () => {
    tx.asaasWebhookEvent.findUnique.mockResolvedValue({ processedAt: new Date() });
    await service.process({ id: 'evt_1', event: 'CHECKOUT_PAID', checkout: { id: 'co_1' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('does not activate a checkout with a different value', async () => {
    await service.process({ id: 'evt_2', event: 'CHECKOUT_PAID', checkout: {
      id: 'co_1', chargeTypes: ['RECURRENT'], items: [{ value: 1, quantity: 1 }],
    } });
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps an early paid event pending until the checkout is linked', async () => {
    tx.billingSubscription.findUnique.mockResolvedValueOnce(null);
    await service.process({ id: 'evt_early', event: 'CHECKOUT_PAID', checkout: {
      id: 'co_early', chargeTypes: ['RECURRENT'], items: [{ value: 149, quantity: 1 }],
    } });
    expect(tx.asaasWebhookEvent.update).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe('BillingService webhook routing for order payments', () => {
  it('handles an order payment event without touching subscriptions and marks it processed', async () => {
    const tx = {
      asaasWebhookEvent: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn(), update: jest.fn() },
      orderPayment: { findUnique: jest.fn().mockResolvedValue({ id: 'op_1', orderId: 'o1', asaasPaymentId: 'pay_1', amountCents: 1000 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      billingSubscription: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    };
    const prisma = { $transaction: async (fn: (t: unknown) => unknown) => fn(tx), asaasWebhookEvent: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new BillingService(prisma as unknown as PrismaService);
    await service.process({ id: 'evt_9', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', externalReference: 'op:op_1', value: 10 } });
    expect(tx.order.updateMany).toHaveBeenCalledWith({ where: { id: 'o1', status: 'PENDING' }, data: { status: 'PAID' } });
    expect(tx.billingSubscription.update).not.toHaveBeenCalled();
    expect(tx.asaasWebhookEvent.update).toHaveBeenCalledWith({ where: { id: 'evt_9' }, data: { processedAt: expect.any(Date) } });
  });
});

describe('connecting a product without an active plan', () => {
  it('tells the seller to publish the store first', async () => {
    const service = new BillingService({} as never);
    jest.spyOn(service, 'current').mockResolvedValue({ subscription: null, hasAccess: false } as never);
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://test';
    try {
      await expect(service.assertCanConnectProduct('user_1')).rejects.toThrow(
        'É necessário publicar a loja para cadastrar e publicar os produtos',
      );
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });
});
