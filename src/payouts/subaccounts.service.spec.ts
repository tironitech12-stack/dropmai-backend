import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { SubaccountsService } from './subaccounts.service';
import { PrismaService } from '../prisma/prisma.service';

const user = { id: 'u1', email: 'maria@loja.com' };
const form = { mobilePhone: '(41) 99999-0000', incomeValue: 5000, postalCode: '83540-000', address: 'Rua A', addressNumber: '10', province: 'Centro', birthDate: '1990-05-10' };

function makePrisma(payout: Record<string, unknown> | null = { document: '52998224725', holderName: 'Maria da Silva', asaasAccountId: null, subaccountStatus: 'NONE' }) {
  return {
    payoutAccount: {
      findUnique: jest.fn().mockResolvedValue(payout),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
  } as unknown as PrismaService;
}

describe('SubaccountsService', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    process.env.SUBACCOUNTS_ENABLED = 'true';
    process.env.ASAAS_API_KEY = 'test_key';
    process.env.ASAAS_BASE_URL = 'https://api-sandbox.asaas.com/v3';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'acc_1', walletId: 'wal_1', apiKey: 'SECRET_SUB_KEY' }) });
  });
  afterAll(() => { global.fetch = originalFetch; });

  it('is off unless SUBACCOUNTS_ENABLED=true', async () => {
    process.env.SUBACCOUNTS_ENABLED = 'false';
    await expect(new SubaccountsService(makePrisma()).create(user, form)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('creates the subaccount, keeps the wallet as PENDING and never stores the returned API key', async () => {
    const prisma = makePrisma();
    const result = await new SubaccountsService(prisma).create(user, form);
    expect(result).toEqual({ subaccountStatus: 'PENDING' });
    const sent = JSON.parse(((global.fetch as jest.Mock).mock.calls[0][1] as RequestInit).body as string);
    expect(sent).toMatchObject({ cpfCnpj: '52998224725', email: 'maria@loja.com', mobilePhone: '41999990000', postalCode: '83540000', birthDate: '1990-05-10' });
    expect(JSON.stringify((prisma.payoutAccount.update as jest.Mock).mock.calls)).not.toContain('SECRET_SUB_KEY');
    expect(prisma.payoutAccount.update).toHaveBeenCalledWith({ where: { userId: 'u1' }, data: { asaasAccountId: 'acc_1', asaasWalletId: 'wal_1', subaccountStatus: 'PENDING' } });
  });

  it('requires payout data first and refuses a second creation', async () => {
    await expect(new SubaccountsService(makePrisma(null)).create(user, form)).rejects.toBeInstanceOf(BadRequestException);
    const done = makePrisma({ document: '52998224725', holderName: 'M', asaasAccountId: 'acc_1', subaccountStatus: 'PENDING' });
    await expect(new SubaccountsService(done).create(user, form)).rejects.toBeInstanceOf(ConflictException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('validates fields before calling the gateway (minor, bad CEP, CNPJ without company type)', async () => {
    const s = new SubaccountsService(makePrisma());
    await expect(s.create(user, { ...form, birthDate: new Date().toISOString().slice(0, 10) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.create(user, { ...form, postalCode: '123' })).rejects.toBeInstanceOf(BadRequestException);
    const pj = new SubaccountsService(makePrisma({ document: '11222333000181', holderName: 'Loja Ltda', asaasAccountId: null, subaccountStatus: 'NONE' }));
    await expect(pj.create(user, form)).rejects.toBeInstanceOf(BadRequestException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('releases the claim when the gateway refuses so the seller can retry', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ errors: [{ description: 'CEP não localizado' }] }) });
    const prisma = makePrisma();
    await expect(new SubaccountsService(prisma).create(user, form)).rejects.toThrow('CEP não localizado');
    expect(prisma.payoutAccount.updateMany).toHaveBeenLastCalledWith({ where: { userId: 'u1', asaasAccountId: null }, data: { subaccountStatus: 'NONE' } });
  });

  it('does not call the gateway when another request already claimed the slot', async () => {
    const prisma = makePrisma();
    (prisma.payoutAccount.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
    await expect(new SubaccountsService(prisma).create(user, form)).rejects.toBeInstanceOf(ConflictException);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
