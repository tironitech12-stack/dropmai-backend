import {
  invalidateStorefrontImageCache,
  resolveStorefrontImageUrl,
} from './storefront-images';
import { SuppliersService } from './suppliers.service';

const CDN = 'https://arquivos.mercos.com/media/imagem_produto/1/abc.jpg';

function products(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    externalId: String(1000 + i),
    sku: `SKU-${i}`,
    title: `Produto ${i}`,
    stock: 100 - i,
    costPrice: 10,
    active: true,
    imageUrls: [],
  }));
}

function serviceWithCatalog(count: number) {
  const service = new SuppliersService({} as never);
  Object.assign(service, {
    liveCache: {
      at: Date.now(),
      products: products(count),
      categories: [],
      mode: 'live',
      source: 'test',
    },
  });
  return service;
}

const urlOf = (input: string | URL | Request) =>
  input instanceof Request ? input.url : input.toString();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('carregamento do catálogo', () => {
  const realFetch = global.fetch;

  beforeEach(() => invalidateStorefrontImageCache());
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('responde sem esperar a busca de fotos quando o fornecedor está lento', async () => {
    global.fetch = jest.fn(
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(json([], 404)), 5_000).unref(),
        ),
    );

    const started = Date.now();
    const page = await serviceWithCatalog(30).listXnamaiProducts({});

    expect(page.products).toHaveLength(24);
    expect(Date.now() - started).toBeLessThan(2_500);
  }, 30_000);

  it('não repete a consulta no domínio espelho quando o principal respondeu', async () => {
    const urls: string[] = [];
    global.fetch = jest.fn((input: string | URL | Request) => {
      urls.push(urlOf(input));
      return Promise.resolve(
        json([], urlOf(input).includes('busca=') ? 200 : 404),
      );
    });

    await resolveStorefrontImageUrl(
      { productId: '1', sku: 'ABC-1', title: 'Produto' },
      { mode: 'fast' },
    );

    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => u.includes('meuspedidos'))).toEqual([]);
  });

  it('usa o domínio espelho quando o principal está fora do ar', async () => {
    global.fetch = jest.fn((input: string | URL | Request) =>
      urlOf(input).includes('meuspedidos')
        ? Promise.resolve(json({ imagens: [CDN] }))
        : Promise.reject(new Error('fora do ar')),
    );

    await expect(
      resolveStorefrontImageUrl({ productId: '2' }, { mode: 'fast' }),
    ).resolves.toBe(CDN);
  });

  it('a busca completa da imagem não herda o "sem foto" da busca rápida', async () => {
    global.fetch = jest.fn((input: string | URL | Request) =>
      Promise.resolve(
        urlOf(input).includes('/api_b2b/')
          ? json([], 404)
          : new Response(`<meta property="og:image" content="${CDN}">`),
      ),
    );
    const service = serviceWithCatalog(0);

    await expect(
      resolveStorefrontImageUrl({ productId: '3' }, { mode: 'fast' }),
    ).resolves.toBeNull();
    await expect(service.resolveProductImage('3')).resolves.toEqual({
      redirectUrl: CDN,
    });
  });
});
