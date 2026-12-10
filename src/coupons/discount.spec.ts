import { computeDiscount, normalizeCouponCode, type CouponLike } from './discount';

const base: CouponLike = { code: 'X', type: 'PERCENT', value: 10, minSubtotal: null, maxUses: null, usedCount: 0, startsAt: null, expiresAt: null, active: true };

describe('computeDiscount', () => {
  it('calculates percent and fixed discounts, never above the subtotal', () => {
    expect(computeDiscount(base, 200)).toEqual({ discount: 20, total: 180 });
    expect(computeDiscount({ ...base, type: 'FIXED', value: 30 }, 200)).toEqual({ discount: 30, total: 170 });
    expect(computeDiscount({ ...base, type: 'FIXED', value: 500 }, 200)).toEqual({ discount: 200, total: 0 });
    expect(computeDiscount({ ...base, value: 33.333 }, 100).discount).toBe(33.33);
  });

  it('rejects inactive, early, expired, exhausted and below-minimum uses', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    expect(() => computeDiscount({ ...base, active: false }, 100, now)).toThrow('Cupom inválido');
    expect(() => computeDiscount({ ...base, startsAt: new Date('2026-12-11') }, 100, now)).toThrow(/ainda não/);
    expect(() => computeDiscount({ ...base, expiresAt: new Date('2026-12-09') }, 100, now)).toThrow('Cupom expirado');
    expect(() => computeDiscount({ ...base, maxUses: 2, usedCount: 2 }, 100, now)).toThrow('Cupom esgotado');
    expect(() => computeDiscount({ ...base, minSubtotal: 150 }, 100, now)).toThrow(/Pedido mínimo/);
  });

  it('normalizes codes', () => {
    expect(normalizeCouponCode('  promo10 ')).toBe('PROMO10');
    expect(normalizeCouponCode(undefined)).toBe('');
  });
});
