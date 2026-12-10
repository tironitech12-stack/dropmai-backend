describe('XnamaiCatalogAdapter upstream timeouts', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.resetModules(); });

  it('gives up on a hung supplier instead of waiting forever', async () => {
    process.env.XNAMAI_UPSTREAM_TIMEOUT_MS = '150';
    process.env.DROPMAI_USE_MOCK = 'false';
    global.fetch = jest.fn((_url: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { XnamaiCatalogAdapter } = require('./xnamai.adapter') as typeof import('./xnamai.adapter');
    const adapter = new XnamaiCatalogAdapter({ adaptorUrl: 'https://hung.test', adaptorApiKey: 'k', biUrl: 'https://hung-bi.test', biApiKey: 'k' });
    const started = Date.now();
    const result = await adapter.fetchProducts({ limit: 10, fullCatalog: true });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.products).toEqual([]);
    expect(result.source).toBe('unavailable');
  });
});
