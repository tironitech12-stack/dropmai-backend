import { BadRequestException } from '@nestjs/common';
import { resolvePricing } from './pricing';

describe('resolvePricing', () => {
  it('applies the default 35% markup over the supplier cost', () => {
    expect(resolvePricing({}, 100)).toEqual({ sellPrice: 135, markupPercent: 35, priceMode: 'markup' });
  });

  it('derives the markup from a fixed price', () => {
    expect(resolvePricing({ priceMode: 'fixed', sellPrice: 150 }, 100)).toEqual({ sellPrice: 150, markupPercent: 50, priceMode: 'fixed' });
    expect(resolvePricing({ sellPrice: 80 }, 100).priceMode).toBe('fixed'); // may sell below cost, flagged in the UI
  });

  it.each([
    [{ sellPrice: -1 }], [{ sellPrice: Number.NaN }], [{ sellPrice: Infinity }], [{ sellPrice: 1_000_001 }],
    [{ markupPercent: -5 }], [{ markupPercent: 10_001 }], [{ priceMode: 'fixed' as const, sellPrice: 0 }],
    [{ sellPrice: '12' as unknown as number }],
  ])('rejects invalid input %j', (input) => {
    expect(() => resolvePricing(input, 100)).toThrow(BadRequestException);
  });

  it('enforces the supplier minimum price', () => {
    expect(() => resolvePricing({ priceMode: 'fixed', sellPrice: 79.99 }, 100, 80)).toThrow(/mínimo/);
    expect(resolvePricing({ priceMode: 'fixed', sellPrice: 80 }, 100, 80).sellPrice).toBe(80);
  });

  it('refuses markup pricing when the supplier cost is unknown', () => {
    expect(() => resolvePricing({ markupPercent: 20 }, 0)).toThrow(/Custo do fornecedor/);
    expect(resolvePricing({ priceMode: 'fixed', sellPrice: 20 }, 0).markupPercent).toBeNull();
  });
});
