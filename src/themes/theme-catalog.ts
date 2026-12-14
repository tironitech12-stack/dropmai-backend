import { PAID_THEMES } from './paid-themes';
export type ThemeSectionType =
  | 'announcement'
  | 'hero'
  | 'featured_products'
  | 'footer';

export type ThemeSection = {
  id: string;
  type: ThemeSectionType;
  enabled: boolean;
  props: Record<string, string | number | boolean>;
};

export type ThemeSettings = {
  brand: {
    name: string;
    logoUrl: string | null;
    tagline: string;
  };
  colors: {
    primary: string;
    secondary: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
  };
  typography: {
    heading: string;
    body: string;
  };
  home: {
    sections: ThemeSection[];
  };
  /** Theme ids added to this store's library (active = Store.themeId). */
  addedThemeIds?: string[];
  /** Puck visual editor page JSON */
  puck?: unknown;
  /** Page kept from each theme used before, keyed by theme id. */
  history?: Record<string, unknown>;
};

export type ThemeDefinition = {
  id: string;
  name: string;
  tagline: string;
  free: boolean;
  /** Only on paid themes. */
  priceCents?: number;
  previewAccent: string;
  previewAccent2?: string;
  defaultSettings: ThemeSettings;
};

function baseSections(overrides?: {
  heroTitle?: string;
  heroSubtitle?: string;
  announcement?: string;
  announcementEnabled?: boolean;
  featuredTitle?: string;
  featuredLimit?: number;
  ctaLabel?: string;
  footerText?: string;
}): ThemeSection[] {
  return [
    {
      id: 'announcement',
      type: 'announcement',
      enabled: overrides?.announcementEnabled ?? true,
      props: {
        text:
          overrides?.announcement ??
          'Frete calculado no checkout · Estoque com o fornecedor',
      },
    },
    {
      id: 'hero',
      type: 'hero',
      enabled: true,
      props: {
        title: overrides?.heroTitle ?? 'Sua loja, sem estoque próprio',
        subtitle:
          overrides?.heroSubtitle ??
          'Produtos Xnamai publicados com o seu markup.',
        ctaLabel: overrides?.ctaLabel ?? 'Ver produtos',
        ctaHref: '#produtos',
        imageUrl: '',
      },
    },
    {
      id: 'featured_products',
      type: 'featured_products',
      enabled: true,
      props: {
        title: overrides?.featuredTitle ?? 'Destaques',
        limit: overrides?.featuredLimit ?? 12,
      },
    },
    {
      id: 'footer',
      type: 'footer',
      enabled: true,
      props: {
        text: overrides?.footerText ?? 'Loja powered by Dropmai',
      },
    },
  ];
}

/** Niche label used by the gallery filter. */
export const THEME_NICHES: Record<string, string> = {
  'passarela': 'Moda',
  'trico': 'Moda',
  'lapidar': 'Joias e acessórios',
  'brilho': 'Joias e acessórios',
  'aurora': 'Beleza',
  'equilibrio': 'Saúde e bem-estar',
  'vital': 'Saúde e bem-estar',
  'sabor': 'Alimentos e bebidas',
  'cafeteria': 'Alimentos e bebidas',
  'caderno': 'Papelaria e escritório',
  'escritorio': 'Papelaria e escritório',
  'estante': 'Livros e hobbies',
  'hobby': 'Livros e hobbies',
  'quintal': 'Jardim e outdoor',
  'aventura': 'Jardim e outdoor',
  'aconchego': 'Casa e cozinha',
  'noturno': 'Eletrônicos',
  'focinho': 'Pet',
  'giro': 'Esporte e fitness',
  'recreio': 'Infantil e presentes',
  'vitrine': 'Geral',
  'minimal': 'Geral',
  'catalogo': 'Geral',
  'boutique': 'Moda',
  'urbano': 'Moda',
  'solar': 'Casa e cozinha',
  'impeto': 'Esporte e fitness',
  'trilha': 'Esporte e fitness',
  'prateleira': 'Geral',
  'editorial': 'Beleza',
  'multiplica': 'Geral',
  'conceito': 'Eletrônicos',
  'seixo': 'Casa e cozinha',
  'focal': 'Eletrônicos',
  'faisca': 'Eletrônicos',
  'impacto': 'Eletrônicos',
  'deposito': 'Geral',
  'amplia': 'Eletrônicos',
  'extra': 'Infantil e presentes',
  'ultra': 'Eletrônicos',
  'agora': 'Casa e cozinha',
  'monge': 'Casa e cozinha',
  'impecavel': 'Beleza',
  'oficina': 'Ferramentas e auto',
  'bordado': 'Moda',
  'petalas': 'Beleza',
  'horta': 'Casa e cozinha',
  'circuito': 'Eletrônicos',
  'patinhas': 'Pet',
  'arena': 'Esporte e fitness',
  'brincar': 'Infantil e presentes',
  'garagem': 'Ferramentas e auto'
};

export const THEME_CATALOG: ThemeDefinition[] = [
  {
    id: 'vitrine',
    name: 'Vitrine',
    tagline: 'Hero amplo e vitrine de marca — ideal para loja própria.',
    free: true,
    previewAccent: '#0d9488',
    previewAccent2: '#134e4a',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Loja própria',
      },
      colors: {
        primary: '#0d9488',
        secondary: '#134e4a',
        background: '#f0f7f6',
        surface: '#ffffff',
        text: '#134e4a',
        muted: '#5b7c78',
      },
      typography: {
        heading: 'Georgia, "Times New Roman", serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Novidades da sua vitrine',
          heroSubtitle:
            'Publique do catálogo Xnamai e venda no seu domínio com a sua marca.',
          announcement: 'Novidades toda semana · Frete no checkout',
          ctaLabel: 'Explorar vitrine',
        }),
      },
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    tagline: 'Limpo e tipográfico — pouco ruído, foco no produto.',
    free: true,
    previewAccent: '#292524',
    previewAccent2: '#a8a29e',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: '',
      },
      colors: {
        primary: '#292524',
        secondary: '#57534e',
        background: '#fafaf9',
        surface: '#ffffff',
        text: '#1c1917',
        muted: '#78716c',
      },
      typography: {
        heading: 'system-ui, -apple-system, Segoe UI, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Seleção',
          heroSubtitle: 'Objetiva. Sem ruído. Só o essencial.',
          announcement: 'Envio sob demanda',
          announcementEnabled: false,
          featuredTitle: 'Catálogo',
          ctaLabel: 'Ver tudo',
        }),
      },
    },
  },
  {
    id: 'catalogo',
    name: 'Catálogo',
    tagline: 'Grade densa e preço em evidência — muitas SKUs / B2B.',
    free: true,
    previewAccent: '#2563eb',
    previewAccent2: '#1e3a8a',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Atacado e varejo',
      },
      colors: {
        primary: '#2563eb',
        secondary: '#1e3a8a',
        background: '#eef2ff',
        surface: '#ffffff',
        text: '#0f172a',
        muted: '#64748b',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'ui-sans-serif, system-ui, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Pronto para pedir',
          heroSubtitle:
            'Lista compacta com preço da sua loja sobre o custo do fornecedor.',
          announcement: 'Estoque atualizado com o fornecedor',
          featuredTitle: 'Lista de produtos',
          featuredLimit: 24,
          ctaLabel: 'Ver catálogo',
        }),
      },
    },
  },
  {
    id: 'boutique',
    name: 'Boutique',
    tagline: 'Sofisticado e editorial — moda, beleza e lifestyle.',
    free: true,
    previewAccent: '#9f1239',
    previewAccent2: '#fce7f3',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Coleção da temporada',
      },
      colors: {
        primary: '#9f1239',
        secondary: '#881337',
        background: '#fff5f8',
        surface: '#ffffff',
        text: '#4c0519',
        muted: '#9f6b7c',
      },
      typography: {
        heading: '"Palatino Linotype", Palatino, Georgia, serif',
        body: 'Georgia, "Times New Roman", serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Peças com presença',
          heroSubtitle:
            'Curadoria visual para marcas que querem parecer boutique.',
          announcement: 'Edição limitada · Envio cuidadoso',
          featuredTitle: 'Em destaque',
          featuredLimit: 8,
          ctaLabel: 'Ver coleção',
          footerText: 'Boutique powered by Dropmai',
        }),
      },
    },
  },
  {
    id: 'urbano',
    name: 'Urbano',
    tagline: 'Street e contraste alto — drop, sneaker e cultura jovem.',
    free: true,
    previewAccent: '#fb923c',
    previewAccent2: '#0a0a0a',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Drop semanal',
      },
      colors: {
        primary: '#fb923c',
        secondary: '#ea580c',
        background: '#0a0a0a',
        surface: '#171717',
        text: '#fafafa',
        muted: '#a3a3a3',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'ui-sans-serif, system-ui, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Novo drop',
          heroSubtitle: 'Peças com atitude. Markup seu. Estoque no fornecedor.',
          announcement: 'Restock alert · Frete no checkout',
          featuredTitle: 'No radar',
          ctaLabel: 'Shop now',
          footerText: 'Urbano · Dropmai',
        }),
      },
    },
  },
  {
    id: 'solar',
    name: 'Solar',
    tagline: 'Varejo alegre e solar — casa, kids e presentes.',
    free: true,
    previewAccent: '#ea580c',
    previewAccent2: '#fbbf24',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Feito para o dia a dia',
      },
      colors: {
        primary: '#ea580c',
        secondary: '#c2410c',
        background: '#fff7ed',
        surface: '#ffffff',
        text: '#7c2d12',
        muted: '#b45309',
      },
      typography: {
        heading: '"Trebuchet MS", "Segoe UI", sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Achados com sol',
          heroSubtitle:
            'Vitrine quente e amigável para quem vende volume no varejo.',
          announcement: 'Ofertas da semana · Entrega sob demanda',
          featuredTitle: 'Mais pedidos',
          ctaLabel: 'Ver ofertas',
          footerText: 'Solar · Dropmai',
        }),
      },
    },
  },
  {
    id: 'impeto',
    name: 'Ímpeto',
    tagline: 'Beleza e lifestyle bold — hero overlay e marca no centro.',
    free: true,
    previewAccent: '#111111',
    previewAccent2: '#f5f5f5',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'ESSÊNCIA',
      },
      colors: {
        primary: '#111111',
        secondary: '#404040',
        background: '#fafafa',
        surface: '#ffffff',
        text: '#0a0a0a',
        muted: '#737373',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'ui-sans-serif, system-ui, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'PELE VIVA,',
          heroSubtitle:
            'Curadoria bold para beleza e lifestyle com presença.',
          announcement: 'Leve 3 e ganhe 20% · Shop now',
          featuredTitle: 'Em cena',
          featuredLimit: 8,
          ctaLabel: 'Explorar',
          footerText: 'Ímpeto · Dropmai',
        }),
      },
    },
  },
  {
    id: 'trilha',
    name: 'Trilha',
    tagline: 'Outdoor e performance — cards amplos e foto em evidência.',
    free: true,
    previewAccent: '#171717',
    previewAccent2: '#dc2626',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Performance',
      },
      colors: {
        primary: '#171717',
        secondary: '#dc2626',
        background: '#f5f5f5',
        surface: '#ffffff',
        text: '#0a0a0a',
        muted: '#525252',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Pronto pra trilha',
          heroSubtitle:
            'Layout de outdoor: cards arredondados e foco na foto do produto.',
          announcement: 'Frete sob demanda · Peças em movimento',
          featuredTitle: 'Bikes & gear',
          featuredLimit: 8,
          ctaLabel: 'Ver coleção',
          footerText: 'Trilha · Dropmai',
        }),
      },
    },
  },
  {
    id: 'prateleira',
    name: 'Prateleira',
    tagline: 'Catálogo grande — benefícios, cupom e grade densa.',
    free: true,
    previewAccent: '#f97316',
    previewAccent2: '#0f172a',
    defaultSettings: {
      brand: {
        name: '',
        logoUrl: null,
        tagline: 'Milhares de SKUs',
      },
      colors: {
        primary: '#ea580c',
        secondary: '#0f172a',
        background: '#ffffff',
        surface: '#f8fafc',
        text: '#0f172a',
        muted: '#64748b',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'ui-sans-serif, system-ui, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Top specs. Preço justo.',
          heroSubtitle:
            'Varejo de catálogo grande: benefícios, cupom e grade densa.',
          announcement: 'Frete sob demanda · Ajuda na compra · Aberto 7 dias',
          featuredTitle: 'Mais vendidos',
          featuredLimit: 24,
          ctaLabel: 'Ver catálogo',
          footerText: 'Prateleira · Dropmai',
        }),
      },
    },
  },
  {
    id: 'editorial',
    name: 'Editorial',
    tagline: 'Lookbook lifestyle — beleza e gadgets (ref Gain · Xnamai).',
    free: true,
    previewAccent: '#1c1917',
    previewAccent2: '#e7e5e4',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Lookbook lifestyle — beleza e gadgets' },
      colors: {
        primary: '#1c1917',
        secondary: '#a8a29e',
        background: '#f7f5f2',
        surface: '#ffffff',
        text: '#1c1917',
        muted: '#78716c',
      },
      typography: {
        heading: '"Palatino Linotype", Palatino, Georgia, serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Sua coleção em revista',
          heroSubtitle: 'Lookbook para beleza e lifestyle Xnamai.',
          announcement: 'Edição da semana · Frete sob demanda',
          featuredTitle: 'Em vitrine',
          featuredLimit: 8,
          ctaLabel: 'Abrir lookbook',
          footerText: 'Editorial · Dropmai',
        }),
      },
    },
  },
  {
    id: 'multiplica',
    name: 'Multiplica',
    tagline: 'Mix modular multi-categoria (ref Multiply · Xnamai).',
    free: true,
    previewAccent: '#4f46e5',
    previewAccent2: '#e0e7ff',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Mix modular multi-categoria' },
      colors: {
        primary: '#4f46e5',
        secondary: '#312e81',
        background: '#eef2ff',
        surface: '#ffffff',
        text: '#1e1b4b',
        muted: '#6366f1',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Vários mundos, uma loja',
          heroSubtitle: 'Tiles por cluster Xnamai.',
          announcement: 'Mix da semana',
          featuredTitle: 'Destaques cruzados',
          featuredLimit: 12,
          ctaLabel: 'Ver mix',
          footerText: 'Multiplica · Dropmai',
        }),
      },
    },
  },
  {
    id: 'conceito',
    name: 'Conceito',
    tagline: 'Tech clean — informática (ref Concept · Xnamai).',
    free: true,
    previewAccent: '#0f172a',
    previewAccent2: '#94a3b8',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Tech clean — informática' },
      colors: {
        primary: '#0f172a',
        secondary: '#334155',
        background: '#f8fafc',
        surface: '#ffffff',
        text: '#020617',
        muted: '#64748b',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Setup limpo',
          heroSubtitle: 'Periféricos Xnamai com tipografia objetiva.',
          announcement: 'Informática · Frete sob demanda',
          featuredTitle: 'Periféricos',
          featuredLimit: 9,
          ctaLabel: 'Montar setup',
          footerText: 'Conceito · Dropmai',
        }),
      },
    },
  },
  {
    id: 'seixo',
    name: 'Seixo',
    tagline: 'Casa calma — utilidades (ref Pebble · Xnamai).',
    free: true,
    previewAccent: '#78716c',
    previewAccent2: '#f5f5f4',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Casa calma — utilidades' },
      colors: {
        primary: '#78716c',
        secondary: '#a8a29e',
        background: '#f5f5f4',
        surface: '#ffffff',
        text: '#292524',
        muted: '#78716c',
      },
      typography: {
        heading: 'Georgia, "Times New Roman", serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Casa em ordem',
          heroSubtitle: 'Utilidades e cozinha Xnamai.',
          announcement: 'Utilidades · Organizadores',
          featuredTitle: 'Para a casa',
          featuredLimit: 12,
          ctaLabel: 'Ver casa',
          footerText: 'Seixo · Dropmai',
        }),
      },
    },
  },
  {
    id: 'focal',
    name: 'Focal',
    tagline: 'Close em acessórios de celular (ref Focal · Xnamai).',
    free: true,
    previewAccent: '#0284c7',
    previewAccent2: '#e0f2fe',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Close em acessórios de celular' },
      colors: {
        primary: '#0284c7',
        secondary: '#0c4a6e',
        background: '#f0f9ff',
        surface: '#ffffff',
        text: '#0c4a6e',
        muted: '#0369a1',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Detalhe que vende',
          heroSubtitle: 'Acessórios de celular Xnamai.',
          announcement: 'Cabos · Capas · Películas',
          featuredTitle: 'Em foco',
          featuredLimit: 12,
          ctaLabel: 'Ver acessórios',
          footerText: 'Focal · Dropmai',
        }),
      },
    },
  },
  {
    id: 'faisca',
    name: 'Faísca',
    tagline: 'Energia e power banks (ref Ignite · Xnamai).',
    free: true,
    previewAccent: '#f59e0b',
    previewAccent2: '#111827',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Energia e power banks' },
      colors: {
        primary: '#f59e0b',
        secondary: '#b45309',
        background: '#111827',
        surface: '#1f2937',
        text: '#f9fafb',
        muted: '#9ca3af',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Sempre carregado',
          heroSubtitle: 'Power banks e carregadores Xnamai.',
          announcement: 'Energia · Wireless',
          featuredTitle: 'Power',
          featuredLimit: 12,
          ctaLabel: 'Carregar agora',
          footerText: 'Faísca · Dropmai',
        }),
      },
    },
  },
  {
    id: 'impacto',
    name: 'Impacto',
    tagline: 'Áudio em alto contraste (ref Impact · Xnamai).',
    free: true,
    previewAccent: '#ef4444',
    previewAccent2: '#0a0a0a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Áudio em alto contraste' },
      colors: {
        primary: '#ef4444',
        secondary: '#fafafa',
        background: '#0a0a0a',
        surface: '#171717',
        text: '#fafafa',
        muted: '#a3a3a3',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'SOM QUE BATE',
          heroSubtitle: 'Caixas e fones Xnamai.',
          announcement: 'Áudio · Bluetooth',
          featuredTitle: 'Playlist da loja',
          featuredLimit: 10,
          ctaLabel: 'Ouvir catálogo',
          footerText: 'Impacto · Dropmai',
        }),
      },
    },
  },
  {
    id: 'deposito',
    name: 'Depósito',
    tagline: 'Atacado visual denso (ref Warehouse · Xnamai).',
    free: true,
    previewAccent: '#1d4ed8',
    previewAccent2: '#dbeafe',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Atacado visual denso' },
      colors: {
        primary: '#1d4ed8',
        secondary: '#1e3a8a',
        background: '#f1f5f9',
        surface: '#ffffff',
        text: '#0f172a',
        muted: '#64748b',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Pronto para repor',
          heroSubtitle: 'Lista densa com preço em evidência.',
          announcement: 'Estoque atualizado',
          featuredTitle: 'Lista de SKUs',
          featuredLimit: 24,
          ctaLabel: 'Ver lista',
          footerText: 'Depósito · Dropmai',
        }),
      },
    },
  },
  {
    id: 'amplia',
    name: 'Amplia',
    tagline: 'TV e entretenimento (ref Maximize · Xnamai).',
    free: true,
    previewAccent: '#7c3aed',
    previewAccent2: '#1e1b4b',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'TV e entretenimento' },
      colors: {
        primary: '#7c3aed',
        secondary: '#4c1d95',
        background: '#0f0a1a',
        surface: '#1e1b4b',
        text: '#f5f3ff',
        muted: '#c4b5fd',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Tela cheia',
          heroSubtitle: 'Monitores e TV Xnamai.',
          announcement: 'TV · Monitor · TV Box',
          featuredTitle: 'Em cartaz',
          featuredLimit: 9,
          ctaLabel: 'Assistir catálogo',
          footerText: 'Amplia · Dropmai',
        }),
      },
    },
  },
  {
    id: 'extra',
    name: 'Extra',
    tagline: 'Presentes e kids (ref Xtra · Xnamai).',
    free: true,
    previewAccent: '#ec4899',
    previewAccent2: '#fce7f3',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Presentes e kids' },
      colors: {
        primary: '#ec4899',
        secondary: '#9d174d',
        background: '#fff1f2',
        surface: '#ffffff',
        text: '#831843',
        muted: '#be185d',
      },
      typography: {
        heading: '"Trebuchet MS", "Segoe UI", sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Ache o presente',
          heroSubtitle: 'Kids e ocasiões Xnamai.',
          announcement: 'Presentes · Natal · Bebê',
          featuredTitle: 'Para presentear',
          featuredLimit: 12,
          ctaLabel: 'Escolher presente',
          footerText: 'Extra · Dropmai',
        }),
      },
    },
  },
  {
    id: 'ultra',
    name: 'Ultra',
    tagline: 'Premium escuro (ref Ultra · Xnamai).',
    free: true,
    previewAccent: '#d4af37',
    previewAccent2: '#0a0a0a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Premium escuro' },
      colors: {
        primary: '#d4af37',
        secondary: '#a78b2c',
        background: '#0a0a0a',
        surface: '#171717',
        text: '#fafafa',
        muted: '#a3a3a3',
      },
      typography: {
        heading: '"Palatino Linotype", Palatino, Georgia, serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Acima da curva',
          heroSubtitle: 'Linha premium e smartwatches.',
          announcement: 'Premium · Smartwatch',
          featuredTitle: 'Seleção ultra',
          featuredLimit: 8,
          ctaLabel: 'Ver premium',
          footerText: 'Ultra · Dropmai',
        }),
      },
    },
  },
  {
    id: 'agora',
    name: 'Ágora',
    tagline: 'Decoração clássica (ref Athens · Xnamai).',
    free: true,
    previewAccent: '#92400e',
    previewAccent2: '#fef3c7',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Decoração clássica' },
      colors: {
        primary: '#92400e',
        secondary: '#b45309',
        background: '#fffbeb',
        surface: '#ffffff',
        text: '#451a03',
        muted: '#a16207',
      },
      typography: {
        heading: 'Georgia, "Times New Roman", serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Ambiente com presença',
          heroSubtitle: 'Decoração e iluminação Xnamai.',
          announcement: 'Luminárias · Decoração',
          featuredTitle: 'Peças de ambiente',
          featuredLimit: 10,
          ctaLabel: 'Ver ambiente',
          footerText: 'Ágora · Dropmai',
        }),
      },
    },
  },
  {
    id: 'monge',
    name: 'Monge',
    tagline: 'Cozinha quieta (ref Monk · Xnamai).',
    free: true,
    previewAccent: '#365314',
    previewAccent2: '#f7fee7',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Cozinha quieta' },
      colors: {
        primary: '#365314',
        secondary: '#4d7c0f',
        background: '#f7fee7',
        surface: '#ffffff',
        text: '#1a2e05',
        muted: '#4d7c0f',
      },
      typography: {
        heading: 'system-ui, -apple-system, Segoe UI, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Essencial na bancada',
          heroSubtitle: 'Utensílios Xnamai minimal.',
          announcement: 'Cozinha · Conservação',
          featuredTitle: 'Essenciais',
          featuredLimit: 9,
          ctaLabel: 'Ver essenciais',
          footerText: 'Monge · Dropmai',
        }),
      },
    },
  },
  {
    id: 'impecavel',
    name: 'Impecável',
    tagline: 'Beleza polished (ref Flawless · Xnamai).',
    free: true,
    previewAccent: '#be185d',
    previewAccent2: '#fdf2f8',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Beleza polished' },
      colors: {
        primary: '#be185d',
        secondary: '#9d174d',
        background: '#fdf2f8',
        surface: '#ffffff',
        text: '#831843',
        muted: '#9d174d',
      },
      typography: {
        heading: '"Palatino Linotype", Palatino, Georgia, serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Acabamento impecável',
          heroSubtitle: 'Estética soft glam Xnamai.',
          announcement: 'Estética · Ring light',
          featuredTitle: 'Glow da loja',
          featuredLimit: 8,
          ctaLabel: 'Ver beleza',
          footerText: 'Impecável · Dropmai',
        }),
      },
    },
  },
  {
    id: 'oficina',
    name: 'Oficina',
    tagline: 'Ferramentas DIY (ref Tinker · Xnamai).',
    free: true,
    previewAccent: '#eab308',
    previewAccent2: '#1c1917',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Ferramentas DIY' },
      colors: {
        primary: '#eab308',
        secondary: '#a16207',
        background: '#1c1917',
        surface: '#292524',
        text: '#fafaf9',
        muted: '#a8a29e',
      },
      typography: {
        heading: 'ui-sans-serif, system-ui, sans-serif',
        body: 'system-ui, -apple-system, Segoe UI, sans-serif',
      },
      home: {
        sections: baseSections({
          heroTitle: 'Mão na massa',
          heroSubtitle: 'Ferramentas Xnamai.',
          announcement: 'Ferramentas · Lanternas',
          featuredTitle: 'Bancada',
          featuredLimit: 12,
          ctaLabel: 'Abrir oficina',
          footerText: 'Oficina · Dropmai',
        }),
      },
    },
  },
  {
    id: 'bordado',
    name: 'Bordado',
    tagline: 'Moda com foco na peça: fundo claro e vermelho profundo.',
    free: true,
    previewAccent: '#9f1d3f',
    previewAccent2: '#3b1320',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Moda' },
      colors: { primary: '#9f1d3f', secondary: '#3b1320', background: '#fbf6f5', surface: '#ffffff', text: '#2a1720', muted: '#7a6469' },
      typography: { heading: 'Didot, "Bodoni MT", Georgia, serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Coleção', heroSubtitle: 'Peças selecionadas para você', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'petalas',
    name: 'Pétalas',
    tagline: 'Beleza e cuidados em tons de ameixa e rosa.',
    free: true,
    previewAccent: '#8a3568',
    previewAccent2: '#4a1b3a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Beleza' },
      colors: { primary: '#8a3568', secondary: '#4a1b3a', background: '#fdf3f6', surface: '#ffffff', text: '#3a1a2e', muted: '#86677a' },
      typography: { heading: 'Palatino, "Palatino Linotype", Georgia, serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Beleza', heroSubtitle: 'Cuidados e cosméticos escolhidos a dedo', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'horta',
    name: 'Horta',
    tagline: 'Casa e cozinha em verde-sálvia e papel cru.',
    free: true,
    previewAccent: '#4d6b4a',
    previewAccent2: '#2c3e2a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Casa e cozinha' },
      colors: { primary: '#4d6b4a', secondary: '#2c3e2a', background: '#f4f3ea', surface: '#fffffb', text: '#25301f', muted: '#6c7664' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Casa e cozinha', heroSubtitle: 'Utilidades para o dia a dia', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'circuito',
    name: 'Circuito',
    tagline: 'Eletrônicos e acessórios: azul técnico, leitura limpa.',
    free: true,
    previewAccent: '#0369a1',
    previewAccent2: '#0f172a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Eletrônicos' },
      colors: { primary: '#0369a1', secondary: '#0f172a', background: '#f1f5f9', surface: '#ffffff', text: '#0f172a', muted: '#64748b' },
      typography: { heading: '"Segoe UI", system-ui, sans-serif', body: '"Segoe UI", system-ui, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Eletrônicos', heroSubtitle: 'Acessórios e gadgets com entrega rápida', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'patinhas',
    name: 'Patinhas',
    tagline: 'Pet shop acolhedor: laranja-queimado e creme.',
    free: true,
    previewAccent: '#b8520f',
    previewAccent2: '#5a2a08',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Pet' },
      colors: { primary: '#b8520f', secondary: '#5a2a08', background: '#fff8ee', surface: '#ffffff', text: '#3a2410', muted: '#8a6a4e' },
      typography: { heading: 'Verdana, Geneva, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Pet', heroSubtitle: 'Tudo para o seu melhor amigo', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'arena',
    name: 'Arena',
    tagline: 'Esporte e fitness: verde forte, texto de alto contraste.',
    free: true,
    previewAccent: '#15803d',
    previewAccent2: '#0f2a1a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Esporte e fitness' },
      colors: { primary: '#15803d', secondary: '#0f2a1a', background: '#f3f6f4', surface: '#ffffff', text: '#0b1f13', muted: '#5d7266' },
      typography: { heading: '"Arial Black", Impact, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Esporte', heroSubtitle: 'Equipamentos e acessórios para treinar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'brincar',
    name: 'Brincar',
    tagline: 'Infantil e presentes: azul vivo com toque de amarelo.',
    free: true,
    previewAccent: '#1d4ed8',
    previewAccent2: '#92400e',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Infantil e presentes' },
      colors: { primary: '#1d4ed8', secondary: '#92400e', background: '#fffbea', surface: '#ffffff', text: '#1e2a5a', muted: '#6b6f8e' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Para brincar', heroSubtitle: 'Brinquedos e presentes para todas as idades', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'garagem',
    name: 'Garagem',
    tagline: 'Ferramentas e auto: cinza oficina e âmbar queimado.',
    free: true,
    previewAccent: '#b45309',
    previewAccent2: '#1f2937',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Ferramentas e auto' },
      colors: { primary: '#b45309', secondary: '#1f2937', background: '#eceae6', surface: '#ffffff', text: '#1f2937', muted: '#6b6a66' },
      typography: { heading: '"Franklin Gothic Medium", "Arial Narrow", sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Ferramentas', heroSubtitle: 'Para consertar, montar e cuidar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'passarela',
    name: 'Passarela',
    tagline: 'Moda urbana e enxuta: preto e branco, tipografia firme.',
    free: true,
    previewAccent: '#111827',
    previewAccent2: '#6b7280',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Moda' },
      colors: { primary: '#111827', secondary: '#6b7280', background: '#f7f7f5', surface: '#ffffff', text: '#111827', muted: '#6b7280' },
      typography: { heading: '"Franklin Gothic Medium", "Arial Narrow", sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Novidades', heroSubtitle: 'Peças novas toda semana', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'trico',
    name: 'Tricô',
    tagline: 'Moda aconchegante em marrom-café e tons de lã.',
    free: true,
    previewAccent: '#7c3f2c',
    previewAccent2: '#3d1f15',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Moda' },
      colors: { primary: '#7c3f2c', secondary: '#3d1f15', background: '#f6efe6', surface: '#fffdf9', text: '#3a2218', muted: '#85705f' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Coleção de inverno', heroSubtitle: 'Peças quentinhas para o frio', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'lapidar',
    name: 'Lapidar',
    tagline: 'Joias e bijuterias em dourado fosco sobre marfim.',
    free: true,
    previewAccent: '#8a6a1f',
    previewAccent2: '#3b2f10',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Joias e acessórios' },
      colors: { primary: '#8a6a1f', secondary: '#3b2f10', background: '#faf7f1', surface: '#ffffff', text: '#2e2610', muted: '#857a62' },
      typography: { heading: 'Didot, "Bodoni MT", Georgia, serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Joias', heroSubtitle: 'Acessórios para presentear e para usar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'brilho',
    name: 'Brilho',
    tagline: 'Acessórios e relógios com roxo profundo e fundo lavanda.',
    free: true,
    previewAccent: '#5b3fa0',
    previewAccent2: '#2a1b4d',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Joias e acessórios' },
      colors: { primary: '#5b3fa0', secondary: '#2a1b4d', background: '#f5f3fb', surface: '#ffffff', text: '#241a3f', muted: '#7a7396' },
      typography: { heading: '"Segoe UI", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Acessórios', heroSubtitle: 'Detalhes que completam o look', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tagline: 'Beleza leve em rosa-framboesa e fundo pêssego.',
    free: true,
    previewAccent: '#be185d',
    previewAccent2: '#500724',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Beleza' },
      colors: { primary: '#be185d', secondary: '#500724', background: '#fff5f0', surface: '#ffffff', text: '#3b1022', muted: '#8c6572' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Beleza', heroSubtitle: 'Maquiagem e cuidados para o dia a dia', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'equilibrio',
    name: 'Equilíbrio',
    tagline: 'Saúde e bem-estar em verde-água, calmo e legível.',
    free: true,
    previewAccent: '#0f766e',
    previewAccent2: '#134e4a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Saúde e bem-estar' },
      colors: { primary: '#0f766e', secondary: '#134e4a', background: '#eef6f4', surface: '#ffffff', text: '#12302d', muted: '#5f7f7b' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Bem-estar', heroSubtitle: 'Produtos para cuidar de você', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'vital',
    name: 'Vital',
    tagline: 'Suplementos e vida natural em verde-folha.',
    free: true,
    previewAccent: '#3f7d20',
    previewAccent2: '#1f3d10',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Saúde e bem-estar' },
      colors: { primary: '#3f7d20', secondary: '#1f3d10', background: '#f2f7ee', surface: '#ffffff', text: '#1a2e12', muted: '#68785f' },
      typography: { heading: 'system-ui, -apple-system, Segoe UI, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Vida natural', heroSubtitle: 'Escolhas para uma rotina saudável', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'sabor',
    name: 'Sabor',
    tagline: 'Alimentos e bebidas em vermelho-tomate e creme.',
    free: true,
    previewAccent: '#b91c1c',
    previewAccent2: '#450a0a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Alimentos e bebidas' },
      colors: { primary: '#b91c1c', secondary: '#450a0a', background: '#fff7ed', surface: '#ffffff', text: '#3b1410', muted: '#8a6a60' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Cardápio', heroSubtitle: 'Sabores para levar para casa', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'cafeteria',
    name: 'Cafeteria',
    tagline: 'Cafés e especiarias em marrom-torra e papel kraft.',
    free: true,
    previewAccent: '#6f4e37',
    previewAccent2: '#2e1f15',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Alimentos e bebidas' },
      colors: { primary: '#6f4e37', secondary: '#2e1f15', background: '#f3ebe2', surface: '#fffaf4', text: '#2e1f15', muted: '#85705f' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Cafés e chás', heroSubtitle: 'Grãos, chás e acessórios', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'caderno',
    name: 'Caderno',
    tagline: 'Papelaria com azul-tinta e fundo de papel.',
    free: true,
    previewAccent: '#1e40af',
    previewAccent2: '#1e3a8a',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Papelaria e escritório' },
      colors: { primary: '#1e40af', secondary: '#1e3a8a', background: '#fdfcf7', surface: '#ffffff', text: '#1b2559', muted: '#6b7090' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Papelaria', heroSubtitle: 'Para escrever, planejar e organizar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'escritorio',
    name: 'Escritório',
    tagline: 'Material de escritório em cinza-grafite, bem neutro.',
    free: true,
    previewAccent: '#374151',
    previewAccent2: '#111827',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Papelaria e escritório' },
      colors: { primary: '#374151', secondary: '#111827', background: '#f4f4f5', surface: '#ffffff', text: '#18181b', muted: '#71717a' },
      typography: { heading: 'system-ui, -apple-system, Segoe UI, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Escritório', heroSubtitle: 'Tudo para a sua mesa de trabalho', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'estante',
    name: 'Estante',
    tagline: 'Livros e colecionáveis em vinho e papel envelhecido.',
    free: true,
    previewAccent: '#7c2d12',
    previewAccent2: '#431407',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Livros e hobbies' },
      colors: { primary: '#7c2d12', secondary: '#431407', background: '#f7f1e8', surface: '#fffdf8', text: '#2f1a10', muted: '#85705f' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'Georgia, "Times New Roman", serif' },
      home: { sections: baseSections({ heroTitle: 'Estante', heroSubtitle: 'Leituras e coleções para guardar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'hobby',
    name: 'Hobby',
    tagline: 'Jogos, artesanato e passatempos em violeta vivo.',
    free: true,
    previewAccent: '#6d28d9',
    previewAccent2: '#2e1065',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Livros e hobbies' },
      colors: { primary: '#6d28d9', secondary: '#2e1065', background: '#f0f4ff', surface: '#ffffff', text: '#1e1b4b', muted: '#6b7090' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Hobbies', heroSubtitle: 'Ideias para passar o tempo', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'quintal',
    name: 'Quintal',
    tagline: 'Jardim e ferramentas de campo em verde-musgo.',
    free: true,
    previewAccent: '#3f6212',
    previewAccent2: '#1a2e05',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Jardim e outdoor' },
      colors: { primary: '#3f6212', secondary: '#1a2e05', background: '#f1f8ec', surface: '#ffffff', text: '#1a2e05', muted: '#68785a' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Jardim', heroSubtitle: 'Para plantar, regar e cuidar', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'aventura',
    name: 'Aventura',
    tagline: 'Camping e trilha em terra e areia.',
    free: true,
    previewAccent: '#92400e',
    previewAccent2: '#451a03',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Jardim e outdoor' },
      colors: { primary: '#92400e', secondary: '#451a03', background: '#f3efe6', surface: '#fffdf8', text: '#2b1a0b', muted: '#80705c' },
      typography: { heading: '"Franklin Gothic Medium", "Arial Narrow", sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Outdoor', heroSubtitle: 'Equipamentos para a próxima saída', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'aconchego',
    name: 'Aconchego',
    tagline: 'Decoração e casa em âmbar queimado e linho.',
    free: true,
    previewAccent: '#854d0e',
    previewAccent2: '#422006',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Casa e cozinha' },
      colors: { primary: '#854d0e', secondary: '#422006', background: '#faf5ef', surface: '#ffffff', text: '#3a2410', muted: '#8a7660' },
      typography: { heading: 'Georgia, "Times New Roman", serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Para a casa', heroSubtitle: 'Detalhes que deixam o lar com a sua cara', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'noturno',
    name: 'Noturno',
    tagline: 'Eletrônicos em modo escuro com ciano suave.',
    free: true,
    previewAccent: '#0891b2',
    previewAccent2: '#164e63',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Eletrônicos' },
      colors: { primary: '#0891b2', secondary: '#164e63', background: '#0b1220', surface: '#131c2e', text: '#e5edf7', muted: '#93a4bd' },
      typography: { heading: '"Segoe UI", system-ui, sans-serif', body: '"Segoe UI", system-ui, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Tecnologia', heroSubtitle: 'Gadgets e acessórios', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'focinho',
    name: 'Focinho',
    tagline: 'Pet em azul-petróleo, claro e amigável.',
    free: true,
    previewAccent: '#0369a1',
    previewAccent2: '#0c4a6e',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Pet' },
      colors: { primary: '#0369a1', secondary: '#0c4a6e', background: '#f1f7fb', surface: '#ffffff', text: '#0c2a3d', muted: '#5f7d92' },
      typography: { heading: 'Verdana, Geneva, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Pet shop', heroSubtitle: 'Rações, brinquedos e passeio', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'giro',
    name: 'Giro',
    tagline: 'Bike, corrida e treino em laranja-vivo e grafite.',
    free: true,
    previewAccent: '#c2410c',
    previewAccent2: '#1f2937',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Esporte e fitness' },
      colors: { primary: '#c2410c', secondary: '#1f2937', background: '#f5f5f4', surface: '#ffffff', text: '#1c1917', muted: '#78716c' },
      typography: { heading: '"Arial Black", Impact, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Treino', heroSubtitle: 'Equipamentos para se mover mais', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
  {
    id: 'recreio',
    name: 'Recreio',
    tagline: 'Brinquedos e presentes em verde-limão e rosa.',
    free: true,
    previewAccent: '#be185d',
    previewAccent2: '#365314',
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: 'Infantil e presentes' },
      colors: { primary: '#be185d', secondary: '#365314', background: '#fefce8', surface: '#ffffff', text: '#3b1022', muted: '#8a6572' },
      typography: { heading: '"Trebuchet MS", system-ui, sans-serif', body: 'system-ui, -apple-system, Segoe UI, sans-serif' },
      home: { sections: baseSections({ heroTitle: 'Recreio', heroSubtitle: 'Brinquedos, jogos e lembranças', announcementEnabled: false, featuredTitle: 'Produtos', ctaLabel: 'Ver produtos' }) },
    },
  },
];

export function isKnownThemeId(themeId: string): boolean {
  return THEME_CATALOG.some((t) => t.id === themeId);
}

export function getThemeDefinition(themeId: string): ThemeDefinition {
  return (
    THEME_CATALOG.find((t) => t.id === themeId) ??
    THEME_CATALOG.find((t) => t.id === 'vitrine')!
  );
}

export function buildDefaultSettings(
  themeId: string,
  storeName: string,
  logoUrl?: string | null,
): ThemeSettings {
  const theme = getThemeDefinition(themeId);
  const settings: ThemeSettings = structuredClone(theme.defaultSettings);
  settings.brand.name = storeName;
  if (logoUrl) settings.brand.logoUrl = logoUrl;
  return settings;
}

export function mergeThemeSettings(
  base: ThemeSettings,
  patch: Partial<ThemeSettings> | Record<string, unknown> | null | undefined,
): ThemeSettings {
  if (!patch || typeof patch !== 'object') return structuredClone(base);
  const next = structuredClone(base);
  const p = patch as Partial<ThemeSettings>;

  if (p.brand) next.brand = { ...next.brand, ...p.brand };
  if (p.colors) next.colors = { ...next.colors, ...p.colors };
  if (p.typography) next.typography = { ...next.typography, ...p.typography };
  if (p.home?.sections && Array.isArray(p.home.sections)) {
    const byId = new Map(next.home.sections.map((s) => [s.id, s]));
    for (const section of p.home.sections) {
      if (!section?.id) continue;
      const prev = byId.get(section.id);
      byId.set(section.id, {
        id: section.id,
        type: section.type ?? prev?.type ?? 'hero',
        enabled: section.enabled ?? prev?.enabled ?? true,
        props: { ...(prev?.props ?? {}), ...(section.props ?? {}) },
      });
    }
    const ordered: ThemeSection[] = [];
    for (const s of next.home.sections) {
      ordered.push(byId.get(s.id)!);
      byId.delete(s.id);
    }
    for (const s of byId.values()) ordered.push(s);
    next.home.sections = ordered;
  }
  if ('puck' in p) {
    next.puck = (p as ThemeSettings).puck;
  }
  // Pages of themes used before; the service decides who may write it.
  if (p.history) next.history = p.history;
  if (Array.isArray(p.addedThemeIds)) {
    const ids = p.addedThemeIds
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    next.addedThemeIds = [...new Set(ids)];
  }
  return next;
}

/** Ensure themeId is tracked in the store library. */
export function ensureAddedThemeIds(
  settings: ThemeSettings,
  themeId: string,
  extra: string[] = [],
): ThemeSettings {
  const next = structuredClone(settings);
  const ids = [
    ...(Array.isArray(next.addedThemeIds) ? next.addedThemeIds : []),
    ...extra,
    themeId,
  ]
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  next.addedThemeIds = [...new Set(ids)];
  return next;
}


// Paid signature themes: the page itself is drawn by their own sections in the storefront.
for (const paid of PAID_THEMES) {
  THEME_NICHES[paid.id] = paid.niche;
  THEME_CATALOG.push({
    id: paid.id,
    name: paid.name,
    tagline: paid.tagline,
    free: false,
    priceCents: paid.priceCents,
    previewAccent: paid.colors.primary,
    previewAccent2: paid.colors.secondary,
    defaultSettings: {
      brand: { name: '', logoUrl: null, tagline: paid.niche },
      colors: paid.colors,
      typography: { heading: 'Georgia, serif', body: 'system-ui, sans-serif' },
      home: { sections: baseSections({ heroTitle: paid.name, heroSubtitle: paid.tagline }) },
    },
  });
}
