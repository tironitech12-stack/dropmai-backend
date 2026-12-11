import { computePlatformFee, gatewayPixCostCents } from './fees';

describe('computePlatformFee', () => {
  afterEach(() => { delete process.env.GATEWAY_PIX_COST_CENTS; });

  it('applies percent plus fixed per plan (R$ 150 ticket)', () => {
    expect(computePlatformFee(15000, 'basico')).toEqual({ feeCents: 649, sellerCents: 14351 });
    expect(computePlatformFee(15000, 'avancado').feeCents).toBe(574);
    expect(computePlatformFee(15000, 'premium').feeCents).toBe(499);
    expect(computePlatformFee(15000, 'max').feeCents).toBe(454);
  });

  it('falls back to the Básico fee for an unknown or missing plan', () => {
    expect(computePlatformFee(15000, undefined).feeCents).toBe(649);
    expect(computePlatformFee(15000, 'inexistente').feeCents).toBe(649);
  });

  it('never goes below the gateway Pix cost, so the split stays payable', () => {
    const { feeCents } = computePlatformFee(500, 'max');
    expect(feeCents).toBe(gatewayPixCostCents() + 10);
    expect(feeCents).toBeGreaterThan(215);
  });

  it('never takes the whole sale', () => {
    process.env.GATEWAY_PIX_COST_CENTS = '1000';
    const { feeCents, sellerCents } = computePlatformFee(500, 'basico');
    expect(feeCents).toBe(499);
    expect(sellerCents).toBe(1);
  });

  it('ignores an invalid cost override', () => {
    process.env.GATEWAY_PIX_COST_CENTS = '-3';
    expect(gatewayPixCostCents()).toBe(215);
  });

  it('always adds up to the charged amount', () => {
    for (const cents of [500, 999, 4999, 12345, 99999]) {
      const { feeCents, sellerCents } = computePlatformFee(cents, 'premium');
      expect(feeCents + sellerCents).toBe(cents);
    }
  });
});
