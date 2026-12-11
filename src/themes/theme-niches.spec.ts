import { THEME_CATALOG, THEME_NICHES } from './theme-catalog';

describe('theme catalog niches', () => {
  it('has unique ids and a niche for every theme', () => {
    const ids = THEME_CATALOG.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(THEME_NICHES[id]).toBeTruthy();
  });
  it('covers the main niches with simple themes', () => {
    const niches = new Set(Object.values(THEME_NICHES));
    for (const n of ['Moda', 'Beleza', 'Pet', 'Esporte e fitness', 'Infantil e presentes', 'Ferramentas e auto']) expect(niches).toContain(n);
  });
});
