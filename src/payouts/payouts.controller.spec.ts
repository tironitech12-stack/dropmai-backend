import { BadRequestException } from '@nestjs/common';
import { PayoutsController } from './payouts.controller';
import { PrismaService } from '../prisma/prisma.service';
import { SubaccountsService } from './subaccounts.service';

describe('PayoutsController', () => {
  const upsert = jest.fn().mockImplementation(async ({ create }) => ({ ...create, asaasWalletId: null, subaccountStatus: 'NONE', updatedAt: new Date() }));
  const prisma = { payoutAccount: { upsert, findUnique: jest.fn() } } as unknown as PrismaService;
  const controller = new PayoutsController(prisma, new SubaccountsService(prisma));
  const req = { user: { id: 'u1', email: 'a@b.com', name: 'A' } };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://real:secret@db.example.com:5432/dropmai';
    delete process.env.DROPMAI_USE_MOCK;
  });

  const valid = { holderName: 'Maria da Silva', document: '529.982.247-25', pixKeyType: 'EMAIL', pixKey: 'maria@loja.com' };

  it('saves normalized data and returns only masked values', async () => {
    const result = await controller.save(req, valid);
    expect(upsert.mock.calls[0][0].create).toMatchObject({ userId: 'u1', document: '52998224725', pixKey: 'maria@loja.com' });
    expect(JSON.stringify(result)).not.toContain('52998224725');
    expect(result.account.documentMasked).toBe('*******4725');
  });

  it('never accepts a wallet id from the client', async () => {
    await controller.save(req, { ...valid, asaasWalletId: 'wallet_evil' } as never);
    expect(JSON.stringify(upsert.mock.calls[0][0])).not.toContain('wallet_evil');
  });

  it('rejects invalid document, key and a CPF key from someone else', async () => {
    await expect(controller.save(req, { ...valid, document: '111.111.111-11' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.save(req, { ...valid, pixKey: 'nao-e-email' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.save(req, { ...valid, pixKeyType: 'CPF', pixKey: '11222333000181' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.save(req, { ...valid, holderName: 'A' })).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses to save without a database instead of pretending', async () => {
    process.env.DROPMAI_USE_MOCK = 'true';
    await expect(controller.save(req, valid)).rejects.toThrow();
  });

  it('balance counts only unsplit received sales of stores the user owns, net of fee and transfers', async () => {
    const paid = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const findMany = jest.fn().mockResolvedValueOnce([{ amountCents: 10000, platformFeeCents: 649, paidAt: paid }]).mockResolvedValueOnce([]);
    const db = { orderPayment: { findMany }, payoutTransfer: { findMany: findMany, aggregate: jest.fn().mockResolvedValue({ _sum: { amountCents: 1000 } }) } } as unknown as PrismaService;
    const result = await new PayoutsController(db, new SubaccountsService(db)).balance(req);
    expect(findMany.mock.calls[0][0].where).toMatchObject({ status: 'RECEIVED', splitWalletId: null, order: { store: { members: { some: { userId: 'u1', role: 'OWNER' } } } } });
    expect(result).toMatchObject({ availableCents: 8351, heldCents: 0, transferredCents: 1000 });
  });
});
