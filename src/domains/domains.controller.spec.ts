import { DomainsController } from './domains.controller';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { resolveTxt } from 'dns/promises';

jest.mock('dns/promises', () => ({ resolveTxt: jest.fn() }));

describe('Custom domains', () => {
  const row = {
    id: 'domain_1',
    storeId: 'store_1',
    domain: 'loja.example.com',
    verificationToken: 'secret',
    verificationStatus: 'PENDING',
  };
  const stores = { getById: jest.fn() };
  const prisma = {
    customDomain: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const controller = new DomainsController(
    stores as unknown as StoresService,
    prisma as unknown as PrismaService,
  );
  const req = {
    user: { id: 'user_1', email: 'seller@example.com', name: 'Seller' },
  };
  const originalFetch = global.fetch;
  beforeEach(() => {
    jest.resetAllMocks();
    stores.getById.mockResolvedValue({ id: 'store_1' });
    prisma.customDomain.findFirst.mockResolvedValue(row);
    prisma.customDomain.update.mockImplementation(({ data }) =>
      Promise.resolve({ ...row, ...data }),
    );
    delete process.env.VERCEL_TOKEN;
    process.env.VERCEL_API_TOKEN = 'test';
    process.env.VERCEL_PROJECT_ID = 'project';
    global.fetch = jest.fn();
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('requires membership before accessing domain records', async () => {
    stores.getById.mockResolvedValue(null);
    await expect(controller.list(req, 'store_1')).rejects.toThrow(
      'Loja não encontrada',
    );
    expect(prisma.customDomain.findFirst).not.toHaveBeenCalled();
  });
  it('rejects URLs and domains reserved by the platform', async () => {
    for (const domain of [
      'https://example.com',
      'shop.dropmai.com.br',
      'app.vercel.app',
    ]) {
      await expect(
        controller.attach(req, 'store_1', { domain }),
      ).rejects.toThrow('Informe apenas');
    }
  });
  it('never replaces another store domain', async () => {
    prisma.customDomain.findUnique.mockResolvedValue({
      ...row,
      storeId: 'other',
    });
    await expect(
      controller.attach(req, 'store_1', { domain: row.domain }),
    ).rejects.toThrow('outra loja');
    expect(prisma.customDomain.create).not.toHaveBeenCalled();
  });
  it('does not contact hosting until the ownership TXT matches', async () => {
    (resolveTxt as jest.Mock).mockResolvedValue([['wrong-token']]);
    const result = await controller.verify(req, 'store_1', row.id);
    expect(result.domain.verificationStatus).toBe('PENDING');
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('keeps a verified hosting domain pending when DNS is misconfigured', async () => {
    (resolveTxt as jest.Mock).mockResolvedValue([
      ['dropmai-site-verification=', 'secret'],
    ]);
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ verified: true, apexName: 'example.com' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          misconfigured: true,
          recommendedCNAME: [{ rank: 1, value: 'target.example.net' }],
        }),
      });
    const result = await controller.verify(req, 'store_1', row.id);
    expect(result.domain.verificationStatus).toBe('PENDING');
    expect(result.records).toContainEqual({
      type: 'CNAME',
      name: row.domain,
      value: 'target.example.net',
    });
  });
  it('activates only when both hosting ownership and DNS are confirmed', async () => {
    (resolveTxt as jest.Mock).mockResolvedValue([
      ['dropmai-site-verification=secret'],
    ]);
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ verified: true, apexName: 'example.com' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ misconfigured: false }),
      });
    expect(
      (await controller.verify(req, 'store_1', row.id)).domain
        .verificationStatus,
    ).toBe('VERIFIED');
  });
  it('does not try adding a domain when hosting rejects credentials', async () => {
    (resolveTxt as jest.Mock).mockResolvedValue([
      ['dropmai-site-verification=secret'],
    ]);
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 401 });
    await expect(controller.verify(req, 'store_1', row.id)).rejects.toThrow(
      'hospedagem',
    );
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
