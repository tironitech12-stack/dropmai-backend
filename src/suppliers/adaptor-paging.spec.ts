import { XnamaiCatalogAdapter } from './xnamai.adapter';

const PAGE_SIZE = 50;

/** Fake Mercos adaptor: `total` products, oldest first, one cursor per page. */
function adaptor(total: number, failAtPage?: number) {
  const calls: string[] = [];
  global.fetch = jest.fn((input: string | URL | Request) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    calls.push(url.search);
    const cursor = url.searchParams.get('alterado_apos');
    const page = cursor ? Number(cursor) + 1 : 1;
    if (page === failAtPage) {
      return Promise.resolve(new Response('{}', { status: 429 }));
    }
    const first = (page - 1) * PAGE_SIZE;
    const rows = Array.from(
      { length: Math.max(Math.min(PAGE_SIZE, total - first), 0) },
      (_, i) => ({
        id: first + i + 1,
        nome: `Produto ${first + i + 1}`,
        saldo_estoque: 1,
        ativo: true,
      }),
    );
    const more = first + PAGE_SIZE < total;
    return Promise.resolve(
      new Response(
        JSON.stringify({ data: rows, nextCursor: more ? String(page) : null }),
      ),
    );
  });
  return calls;
}

const run = () =>
  new XnamaiCatalogAdapter({
    adaptorUrl: 'http://adaptor.test',
    adaptorApiKey: 'k',
  }).fetchProducts({ limit: 5000, fullCatalog: true });

describe('busca do catálogo pelo adaptador', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('vai até o último produto, mesmo com mais de 40 páginas', async () => {
    adaptor(6_000);

    const result = await run();

    expect(result.products).toHaveLength(6_000);
    expect(result.products.at(-1)?.externalId).toBe('6000');
    expect(result).not.toHaveProperty('partial', true);
  });

  it('se uma página falha, devolve o que já veio e avisa que está incompleto', async () => {
    adaptor(1_000, 5);

    const result = await run();

    expect(result.products).toHaveLength(4 * PAGE_SIZE);
    expect(result).toMatchObject({ partial: true, source: 'mercos-adaptor' });
  });

  it('não repete produtos que aparecem em duas páginas', async () => {
    const calls = adaptor(120);
    const base = global.fetch as jest.Mock;
    global.fetch = jest.fn(async (input: string | URL | Request) => {
      const res = await base(input);
      const body = (await res.json()) as { data: { id: number }[] };
      // Every page repeats the last row of the previous one.
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      const page = Number(url.searchParams.get('alterado_apos') ?? 0);
      if (page > 0) body.data.unshift({ id: page * PAGE_SIZE });
      return new Response(JSON.stringify(body));
    });

    const result = await run();

    expect(calls.length).toBeGreaterThan(0);
    expect(result.products).toHaveLength(120);
  });

  it('com falha logo na primeira página, deixa o BI assumir', async () => {
    adaptor(1_000, 1);

    await expect(run()).resolves.toMatchObject({ source: 'unavailable' });
  });
});
