/**
 * Paid signature themes. This file is the source of truth for what each one costs:
 * prices sent by the browser are never used. `blocks` are the page sections that only
 * a licence of that theme may publish.
 */
export type PaidTheme = {
  id: string;
  name: string;
  tagline: string;
  niche: string;
  priceCents: number;
  blocks: string[];
  colors: {
    primary: string;
    secondary: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
  };
};

export const PAID_THEMES: PaidTheme[] = [
  {
    id: 'quilate',
    name: 'Quilate',
    niche: 'Joias e acessórios',
    priceCents: 34900,
    tagline: 'Editorial de joalheria com índice de peças e anel em 3D.',
    blocks: ['QlHero', 'QlIndex', 'QlRing', 'QlAtelier', 'QlFooter'],
    colors: {
      primary: '#0f3128',
      secondary: '#9a7b4f',
      background: '#e7e6e1',
      surface: '#dddcd5',
      text: '#121413',
      muted: '#5d615c',
    },
  },
  {
    id: 'asfalto',
    name: 'Asfalto',
    niche: 'Moda',
    priceCents: 24900,
    tagline:
      'Streetwear em muro de cartazes, com drop lateral e foto comprável.',
    blocks: ['AsHero', 'AsTapes', 'AsDrop', 'AsLook', 'AsFooter'],
    colors: {
      primary: '#ff4d00',
      secondary: '#101010',
      background: '#cfcdc6',
      surface: '#dedcd5',
      text: '#101010',
      muted: '#45443f',
    },
  },
  {
    id: 'voltagem',
    name: 'Voltagem',
    niche: 'Eletrônicos',
    priceCents: 24900,
    tagline: 'Página de lançamento com produto em cena e comparador.',
    blocks: ['VoHero', 'VoSpecs', 'VoCatalog', 'VoFooter'],
    colors: {
      primary: '#2447f5',
      secondary: '#14171c',
      background: '#e9ebee',
      surface: '#ffffff',
      text: '#14171c',
      muted: '#59616d',
    },
  },
  {
    id: 'orvalho',
    name: 'Orvalho',
    niche: 'Beleza',
    priceCents: 24900,
    tagline: 'Cosméticos com capa na água, ritual em passos e prateleira.',
    blocks: ['OrHero', 'OrRitual', 'OrShelf', 'OrFooter'],
    colors: {
      primary: '#2c1b3d',
      secondary: '#f2a477',
      background: '#e9dff4',
      surface: '#f4eefa',
      text: '#2c1b3d',
      muted: '#6a5a7d',
    },
  },
  {
    id: 'morada',
    name: 'Morada',
    niche: 'Casa e decoração',
    priceCents: 24900,
    tagline:
      'A casa em planta baixa: cada cômodo abre uma categoria, e a luz da foto segue a hora.',
    blocks: ['MoHero', 'MoPlan', 'MoShelf', 'MoFooter'],
    colors: {
      primary: '#1f2a44',
      secondary: '#b98b1e',
      background: '#d9ddd3',
      surface: '#e7eae2',
      text: '#1b2033',
      muted: '#50586a',
    },
  },
  {
    id: 'solo',
    name: 'Solo',
    niche: 'Produto único',
    priceCents: 19900,
    tagline:
      'Uma loja para um produto: ficha em desenho técnico, passo a passo e botão de compra que acompanha.',
    blocks: ['SoHero', 'SoAnatomy', 'SoUse', 'SoFaq', 'SoFooter'],
    colors: {
      primary: '#14110f',
      secondary: '#d91a11',
      background: '#f3f1ee',
      surface: '#ffffff',
      text: '#14110f',
      muted: '#5f5a55',
    },
  },
  {
    id: 'armazem',
    name: 'Armazém',
    niche: 'Catálogo grande',
    priceCents: 34900,
    tagline:
      'Busca em primeiro lugar, seções, preço máximo e visão em lista para milhares de itens.',
    blocks: ['ArCatalog', 'ArFooter'],
    colors: {
      primary: '#10151c',
      secondary: '#ffd23f',
      background: '#eceeef',
      surface: '#ffffff',
      text: '#10151c',
      muted: '#55606b',
    },
  },
  {
    id: 'feira',
    name: 'Feira',
    niche: 'Loja generalista',
    priceCents: 19900,
    tagline:
      'Barracas por categoria, toldo listrado e plaquinhas de preço para quem vende de tudo.',
    blocks: ['FeHero', 'FeStalls', 'FeFooter'],
    colors: {
      primary: '#0f6b3e',
      secondary: '#ff5c8a',
      background: '#fff6c9',
      surface: '#ffffff',
      text: '#14301f',
      muted: '#4d6455',
    },
  },
];

export const paidTheme = (id: string) => PAID_THEMES.find((t) => t.id === id);

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Every paid theme a page would put online: the selected id, the page root and the sections used. */
export function requiredPaidThemes(
  themeId: string,
  settings: unknown,
): string[] {
  const puck = record(record(settings).puck);
  const root = record(puck.root);
  const needed = new Set<string>();
  for (const id of [themeId, root.themeId, record(root.props).themeId]) {
    if (typeof id === 'string' && paidTheme(id)) needed.add(id);
  }
  const blocks = [
    ...list(puck.content),
    ...Object.values(record(puck.zones)).flatMap(list),
  ];
  // Slots keep their children inside the props of the parent block. No depth limit:
  // stopping early would let a deeply nested section through.
  const queue: unknown[] = [...blocks];
  while (queue.length) {
    const value = queue.pop();
    if (!value || typeof value !== 'object') continue;
    const type = record(value).type;
    if (typeof type === 'string') {
      const owner = PAID_THEMES.find((t) => t.blocks.includes(type));
      if (owner) needed.add(owner.id);
    }
    for (const child of Object.values(value)) queue.push(child);
  }
  return [...needed];
}
