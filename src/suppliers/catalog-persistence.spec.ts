import {
  applyCachedStorefrontImages,
  invalidateStorefrontImageCache,
} from './storefront-images';
import { SuppliersService } from './suppliers.service';
import type { SupplierProduct } from './types';
import { XnamaiCatalogAdapter } from './xnamai.adapter';

const CDN = 'https://arquivos.mercos.com/media/imagem_produto/1/abc.jpg';

const product = (id: string): SupplierProduct => ({
  externalId: id,
  sku: `SKU-${id}`,
  title: `Produto ${id}`,
  stock: 5,
  costPrice: 10,
  imageUrls: [],
  imageHashes: [],
  active: true,
});

const catalog = (ids: string[], partial = false) => ({
  products: ids.map(product),
  nextCursor: null,
  mode: 'live' as const,
  source: 'xnamai-bi-analytics',
  partial,
});

function fakeDb(saved?: { products: SupplierProduct[] }) {
  const row = saved
    ? {
        payload: {
          products: saved.products,
          categories: [],
          source: 'xnamai-bi-analytics',
          images: { '1': CDN },
        },
      }
    : null;
  return {
    supplierCatalogCache: {
      findUnique: jest.fn().mockResolvedValue(row),
      upsert: jest.fn().mockResolvedValue({}),
    },
  };
}

const ids = async (service: SuppliersService) =>
  (await service.listXnamaiProducts({})).products.map((p) => p.id).sort();

const settle = () => new Promise((done) => setImmediate(done));

/** Ages the in-memory snapshot so the next read triggers a refresh. */
function expire(service: SuppliersService) {
  Object.assign((service as unknown as { liveCache: object }).liveCache, {
    at: 0,
  });
  (
    service as unknown as { listResponseCache: Map<string, unknown> }
  ).listResponseCache.clear();
}

describe('catálogo salvo no banco', () => {
  const realFetch = global.fetch;
  const realUrl = process.env.DATABASE_URL;
  let fetchProducts: jest.SpyInstance;

  beforeAll(() => {
    process.env.DATABASE_URL = 'postgresql://x@127.0.0.1:1/x';
  });
  afterAll(() => {
    process.env.DATABASE_URL = realUrl;
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    invalidateStorefrontImageCache();
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response('[]', { status: 404 })),
    );
    jest
      .spyOn(XnamaiCatalogAdapter.prototype, 'fetchCategories')
      .mockResolvedValue({ categories: [], mode: 'live', source: 'test' });
    fetchProducts = jest
      .spyOn(XnamaiCatalogAdapter.prototype, 'fetchProducts')
      .mockReset();
  });

  it('depois de reiniciar, mostra o catálogo salvo sem esperar o fornecedor', async () => {
    fetchProducts.mockReturnValue(new Promise(() => undefined));
    const db = fakeDb({ products: [product('1'), product('2')] });

    const service = new SuppliersService(db as never);

    await expect(ids(service)).resolves.toEqual(['1', '2']);
    expect(applyCachedStorefrontImages(['1']).get('1')).toBe(CDN);
  }, 3_000);

  it('salva o que veio do fornecedor', async () => {
    fetchProducts.mockResolvedValue(catalog(['7']));
    const db = fakeDb();

    await ids(new SuppliersService(db as never));
    await settle();

    const [{ create }] = db.supplierCatalogCache.upsert.mock.calls[0] as [
      { create: { payload: { products: SupplierProduct[] } } },
    ];
    expect(create.payload.products.map((p) => p.externalId)).toEqual(['7']);
  });

  it.each([
    ['o fornecedor não responde', catalog([])],
    ['a busca vem pela metade', catalog(['1'], true)],
  ])('mantém o catálogo anterior quando %s', async (_caso, answer) => {
    fetchProducts.mockResolvedValue(answer);
    const db = fakeDb({ products: [product('1'), product('2')] });
    const service = new SuppliersService(db as never);

    await ids(service);
    await settle();
    expire(service);
    await ids(service);
    await settle();

    await expect(ids(service)).resolves.toEqual(['1', '2']);
    expect(db.supplierCatalogCache.upsert).not.toHaveBeenCalled();
  });

  it('antes de importar, confere preço e estoque no fornecedor', async () => {
    fetchProducts.mockResolvedValue({
      ...catalog([]),
      products: [{ ...product('1'), costPrice: 99 }],
    });
    const service = new SuppliersService(
      fakeDb({ products: [product('1')] }) as never,
    );

    await expect(service.findImportProduct('1')).resolves.toMatchObject({
      costPrice: 99,
    });
  });

  it('funciona enquanto a tabela ainda não existe no banco', async () => {
    fetchProducts.mockResolvedValue(catalog(['3']));
    const db = fakeDb();
    db.supplierCatalogCache.findUnique.mockRejectedValue(new Error('P2021'));
    db.supplierCatalogCache.upsert.mockRejectedValue(new Error('P2021'));

    await expect(ids(new SuppliersService(db as never))).resolves.toEqual([
      '3',
    ]);
  });
});

describe('busca no BI', () => {
  const realFetch = global.fetch;
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('avisa quando uma página falha, em vez de encurtar o catálogo calado', async () => {
    jest.restoreAllMocks();
    global.fetch = jest.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      const page = new URL(url).searchParams.get('page');
      return Promise.resolve(
        page === '1'
          ? new Response(
              JSON.stringify({ items: [{ id: '1', name: 'A', stock: 3 }] }),
            )
          : new Response('{}', { status: 429 }),
      );
    });
    const adapter = new XnamaiCatalogAdapter({
      biUrl: 'http://bi.test',
      biApiKey: 'k',
    });

    const result = await adapter.fetchProducts({
      limit: 300,
      fullCatalog: true,
    });

    expect(result).toMatchObject({ partial: true });
  });
});
