import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { OrderPaymentsService } from './order-payments.service';
import { applyOrderPaymentEvent } from './order-payments.events';
import { PrismaService } from '../prisma/prisma.service';

const order = { id: 'order_1', storeId: 'store_1', channel: 'STOREFRONT', status: 'PENDING', customerEmail: 'cli@example.com', customerName: 'Cli',
  total: 149.9, couponCode: null, store: { name: 'Loja', status: 'ACTIVE', members: [{ role: 'OWNER', userId: 'owner_1' }] } };

function makePrisma(over: Record<string, unknown> = {}) {
  return {
    order: { findUnique: jest.fn().mockResolvedValue(order) },
    payoutAccount: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', asaasWalletId: null, subaccountStatus: 'NONE' }) },
    billingSubscription: { findFirst: jest.fn().mockResolvedValue({ planId: 'basico' }) },
    orderPayment: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'op_1' }),
      update: jest.fn().mockImplementation(async ({ data }) => ({ id: 'op_1', amountCents: 14990, ...data })),
    },
    ...over,
  } as unknown as PrismaService;
}

describe('OrderPaymentsService', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    process.env.ORDER_PAYMENTS_ENABLED = 'true';
    process.env.ASAAS_API_KEY = 'test_key';
    process.env.ASAAS_BASE_URL = 'https://api-sandbox.asaas.com/v3';
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'cus_1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'pay_1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ payload: '000201pix', encodedImage: 'AAA', expirationDate: '2026-12-12 10:00:00' }) });
  });
  afterAll(() => { global.fetch = originalFetch; });

  it('is off unless explicitly enabled with an allowed Asaas host', () => {
    const s = new OrderPaymentsService(makePrisma());
    expect(s.enabled()).toBe(true);
    process.env.ORDER_PAYMENTS_ENABLED = 'false';
    expect(s.enabled()).toBe(false);
    process.env.ORDER_PAYMENTS_ENABLED = 'true';
    process.env.ASAAS_BASE_URL = 'https://evil.example.com/v3';
    expect(s.enabled()).toBe(false);
  });

  it('charges the server-side order total (never a client value) with our reference', async () => {
    const s = new OrderPaymentsService(makePrisma());
    const view = await s.createPix('order_1', 'CLI@example.com', '529.982.247-25');
    expect(view).toMatchObject({ status: 'PENDING', pixPayload: '000201pix', amount: 149.9 });
    const charge = JSON.parse(((global.fetch as jest.Mock).mock.calls[1][1] as RequestInit).body as string);
    expect(charge).toMatchObject({ billingType: 'PIX', value: 149.9, externalReference: 'op:op_1' });
    expect(charge.split).toBeUndefined();
  });

  it('splits with a fixed seller value (sale minus plan fee) only once the subaccount is approved', async () => {
    const approved = { id: 'p1', asaasWalletId: 'w_1', subaccountStatus: 'APPROVED' };
    const prisma = makePrisma({ payoutAccount: { findUnique: jest.fn().mockResolvedValue(approved) } });
    await new OrderPaymentsService(prisma).createPix('order_1', 'cli@example.com', '52998224725');
    const charge = JSON.parse(((global.fetch as jest.Mock).mock.calls[1][1] as RequestInit).body as string);
    // R$ 149,90 on Básico: 4% (R$ 5,996 -> 600) + R$ 0,49 = R$ 6,49 fee, seller R$ 143,41
    expect(charge.split).toEqual([{ walletId: 'w_1', fixedValue: 143.41 }]);
    expect(prisma.orderPayment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ platformFeeCents: 649, splitWalletId: 'w_1' }) });
  });

  it('does not split while the subaccount is still pending, even with a wallet id saved', async () => {
    const pending = { id: 'p1', asaasWalletId: 'w_1', subaccountStatus: 'PENDING' };
    const prisma = makePrisma({ payoutAccount: { findUnique: jest.fn().mockResolvedValue(pending) } });
    await new OrderPaymentsService(prisma).createPix('order_1', 'cli@example.com', '52998224725');
    const charge = JSON.parse(((global.fetch as jest.Mock).mock.calls[1][1] as RequestInit).body as string);
    expect(charge.split).toBeUndefined();
  });

  it('uses the fee of the plan the owner is paying for', async () => {
    const prisma = makePrisma({ billingSubscription: { findFirst: jest.fn().mockResolvedValue({ planId: 'max' }) } });
    await new OrderPaymentsService(prisma).createPix('order_1', 'cli@example.com', '52998224725');
    // 2,7% of 14990 = 404.73 -> 405 + 49
    expect(prisma.orderPayment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ platformFeeCents: 454 }) });
  });

  it('hides orders from a wrong e-mail and refuses sellers without a payout account', async () => {
    const s = new OrderPaymentsService(makePrisma());
    await expect(s.createPix('order_1', 'other@example.com', '52998224725')).rejects.toBeInstanceOf(NotFoundException);
    const none = new OrderPaymentsService(makePrisma({ payoutAccount: { findUnique: jest.fn().mockResolvedValue(null) } }));
    await expect(none.createPix('order_1', 'cli@example.com', '52998224725')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects an invalid document and amounts under R$ 5 before calling the gateway', async () => {
    const s = new OrderPaymentsService(makePrisma());
    await expect(s.createPix('order_1', 'cli@example.com', '111.111.111-11')).rejects.toBeInstanceOf(BadRequestException);
    const cheap = new OrderPaymentsService(makePrisma({ order: { findUnique: jest.fn().mockResolvedValue({ ...order, total: 4.5 }) } }));
    await expect(cheap.createPix('order_1', 'cli@example.com', '52998224725')).rejects.toBeInstanceOf(BadRequestException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('marks the payment FAILED when the gateway refuses', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    const prisma = makePrisma();
    await expect(new OrderPaymentsService(prisma).createPix('order_1', 'cli@example.com', '52998224725')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.orderPayment.update).toHaveBeenCalledWith({ where: { id: 'op_1' }, data: { status: 'FAILED' } });
  });

  it('reuses a recent pending charge instead of creating another', async () => {
    const prisma = makePrisma({ orderPayment: { findFirst: jest.fn().mockResolvedValue({ id: 'op_9', status: 'PENDING', amountCents: 14990, pixPayload: 'x', pixQrImage: null, expiresAt: null }), create: jest.fn(), update: jest.fn() } });
    const view = await new OrderPaymentsService(prisma).createPix('order_1', 'cli@example.com', '52998224725');
    expect(view.paymentId).toBe('op_9');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('applyOrderPaymentEvent', () => {
  const row = { id: 'op_1', orderId: 'order_1', asaasPaymentId: 'pay_1', amountCents: 14990 };
  const tx = () => ({
    orderPayment: { findUnique: jest.fn().mockResolvedValue(row), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUnique: jest.fn().mockResolvedValue({ storeId: 's', couponCode: 'X' }) },
    coupon: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  });
  const ev = (event: string, payment: Record<string, unknown>) => ({ id: 'e1', event, payment });

  it('ignores events that are not order payments', async () => {
    const t = tx();
    expect(await applyOrderPaymentEvent(t as never, ev('PAYMENT_RECEIVED', { id: 'pay_1', subscription: 'sub_1' }))).toBe(false);
    expect(t.orderPayment.findUnique).not.toHaveBeenCalled();
  });

  it('marks the order PAID on a matching received payment', async () => {
    const t = tx();
    await applyOrderPaymentEvent(t as never, ev('PAYMENT_RECEIVED', { id: 'pay_1', externalReference: 'op:op_1', value: 149.9 }));
    expect(t.order.updateMany).toHaveBeenCalledWith({ where: { id: 'order_1', status: 'PENDING' }, data: { status: 'PAID' } });
  });

  it('does not pay the order when the amount or gateway id differ', async () => {
    const wrongValue = tx();
    await applyOrderPaymentEvent(wrongValue as never, ev('PAYMENT_RECEIVED', { id: 'pay_1', externalReference: 'op:op_1', value: 1 }));
    const wrongId = tx();
    await applyOrderPaymentEvent(wrongId as never, ev('PAYMENT_RECEIVED', { id: 'pay_other', externalReference: 'op:op_1', value: 149.9 }));
    expect(wrongValue.order.updateMany).not.toHaveBeenCalled();
    expect(wrongId.order.updateMany).not.toHaveBeenCalled();
  });

  it('is idempotent: a repeated event that finds no payable row does not touch the order', async () => {
    const t = tx();
    t.orderPayment.updateMany.mockResolvedValue({ count: 0 });
    await applyOrderPaymentEvent(t as never, ev('PAYMENT_RECEIVED', { id: 'pay_1', externalReference: 'op:op_1', value: 149.9 }));
    expect(t.order.updateMany).not.toHaveBeenCalled();
  });

  it('refunds the order and gives the coupon use back', async () => {
    const t = tx();
    await applyOrderPaymentEvent(t as never, ev('PAYMENT_REFUNDED', { id: 'pay_1', externalReference: 'op:op_1' }));
    expect(t.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'REFUNDED' } }));
    expect(t.coupon.updateMany).toHaveBeenCalled();
  });
});
