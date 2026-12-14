import { paidTheme, requiredPaidThemes } from './paid-themes';
import { buildDefaultSettings, mergeThemeSettings } from './theme-catalog';

describe('requiredPaidThemes', () => {
  it('asks nothing for a free theme with free blocks', () => {
    expect(
      requiredPaidThemes('vitrine', {
        puck: {
          root: { props: { themeId: 'vitrine' } },
          content: [{ type: 'HeroBanner' }],
        },
      }),
    ).toEqual([]);
  });
  it('asks for the paid theme being selected', () => {
    expect(requiredPaidThemes('quilate', {})).toEqual(['quilate']);
  });
  it('catches a paid look smuggled through the page root', () => {
    expect(
      requiredPaidThemes('vitrine', {
        puck: { root: { props: { themeId: 'voltagem' } }, content: [] },
      }),
    ).toEqual(['voltagem']);
    expect(
      requiredPaidThemes('vitrine', { puck: { root: { themeId: 'orvalho' } } }),
    ).toEqual(['orvalho']);
  });
  it('catches paid sections placed inside a free theme, including nested zones', () => {
    expect(
      requiredPaidThemes('vitrine', {
        puck: {
          content: [{ type: 'AsDrop' }],
          zones: { 'x:y': [{ type: 'QlRing' }] },
        },
      }).sort(),
    ).toEqual(['asfalto', 'quilate']);
  });
});

describe('theme history', () => {
  it('survives the read merge, so switching back restores the page', () => {
    const stored = { history: { quilate: { content: [] } } };
    expect(
      mergeThemeSettings(buildDefaultSettings('minimal', 'Loja'), stored)
        .history,
    ).toEqual(stored.history);
  });
});

describe('deeply nested sections', () => {
  it('are still found, however deep they are hidden', () => {
    let node: unknown = { type: 'QlRing', props: {} };
    for (let i = 0; i < 40; i++)
      node = { type: 'Columns', props: { slot: [node] } };
    expect(
      requiredPaidThemes('vitrine', { puck: { content: [node] } }),
    ).toEqual(['quilate']);
  });
});

describe('the second set of signature themes', () => {
  it.each([
    ['morada', 'MoPlan', 24900],
    ['solo', 'SoHero', 19900],
    ['armazem', 'ArCatalog', 34900],
    ['feira', 'FeStalls', 19900],
  ])(
    '%s is paid, also when only its section is used',
    (id, block, priceCents) => {
      expect(paidTheme(id)?.priceCents).toBe(priceCents);
      expect(
        requiredPaidThemes('vitrine', { puck: { content: [{ type: block }] } }),
      ).toEqual([id]);
    },
  );
});
