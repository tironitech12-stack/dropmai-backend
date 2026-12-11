import { DomainsController } from './domains.controller';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { resolveTxt } from 'dns/promises';
import { EventEmitter } from 'events';
import { connect } from 'tls';

jest.mock('dns/promises', () => ({ resolveTxt: jest.fn() }));
jest.mock('tls', () => ({ connect: jest.fn() }));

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
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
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
    expect(result.phase).toBe('OWNERSHIP');
    expect(result.records).toEqual([
      {
        type: 'TXT',
        name: '_dropmai.loja.example.com',
        host: '_dropmai.loja',
        value: 'dropmai-site-verification=secret',
      },
    ]);
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('recovers a previously saved pending domain with no ownership token', async () => {
    prisma.customDomain.findFirst.mockResolvedValue({
      ...row,
      verificationToken: null,
    });
    prisma.customDomain.findUniqueOrThrow.mockImplementation(() => {
      const [{ data }] = prisma.customDomain.updateMany.mock.calls[0];
      return Promise.resolve({ ...row, ...data });
    });
    (resolveTxt as jest.Mock).mockResolvedValue([]);

    const result = await controller.verify(req, 'store_1', row.id);

    expect(result.phase).toBe('OWNERSHIP');
    expect(result.records[0].value).toMatch(
      /^dropmai-site-verification=[a-f0-9]{64}$/,
    );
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
    expect(result.phase).toBe('DNS');
    expect(result.records).toContainEqual({
      type: 'CNAME',
      name: row.domain,
      host: 'loja',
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
    const result = await controller.verify(req, 'store_1', row.id);
    expect(result.domain.verificationStatus).toBe('VERIFIED');
    expect(result.phase).toBe('HTTPS');
  });
  it('resumes DNS instructions without changing hosting or the stored domain', async () => {
    const brazilianDomain = { ...row, domain: 'example.com.br' };
    prisma.customDomain.findFirst.mockResolvedValue(brazilianDomain);
    (resolveTxt as jest.Mock).mockResolvedValue([
      ['dropmai-site-verification=secret'],
    ]);
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          verified: true,
          apexName: brazilianDomain.domain,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          misconfigured: false,
          recommendedIPv4: [{ rank: 1, value: ['192.0.2.1'] }],
        }),
      });

    const result = await controller.setup(req, 'store_1', row.id);

    expect(result.phase).toBe('DNS');
    expect(result.records).toEqual([
      {
        type: 'A',
        name: brazilianDomain.domain,
        host: '@',
        value: '192.0.2.1',
      },
    ]);
    expect(prisma.customDomain.update).not.toHaveBeenCalled();
    expect(
      (global.fetch as jest.Mock).mock.calls.map(
        ([, options]) => options.method,
      ),
    ).toEqual(['GET', 'GET']);
  });
  it('reports HTTPS only after the project edge presents a valid certificate', async () => {
    prisma.customDomain.findFirst.mockResolvedValue({
      ...row,
      verificationStatus: 'VERIFIED',
    });
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ verified: true, apexName: 'example.com' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          misconfigured: false,
          recommendedIPv4: [{ rank: 1, value: ['192.0.2.1'] }],
        }),
      });
    const socket = Object.assign(new EventEmitter(), { destroy: jest.fn() });
    (connect as jest.Mock).mockImplementationOnce(() => {
      queueMicrotask(() => socket.emit('secureConnect'));
      return socket;
    });

    const result = await controller.setup(req, 'store_1', row.id);

    expect(result.phase).toBe('CONNECTED');
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({
        host: '192.0.2.1',
        servername: row.domain,
        rejectUnauthorized: true,
      }),
    );
    expect(socket.destroy).toHaveBeenCalled();
    expect(prisma.customDomain.update).not.toHaveBeenCalled();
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
