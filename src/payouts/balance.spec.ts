import { computeBalance, holdDays } from './balance';

const day = 24 * 3600 * 1000;
const now = new Date('2026-12-20T12:00:00Z');
const sale = (daysAgo: number, amountCents = 10000, platformFeeCents = 500) => ({ amountCents, platformFeeCents, paidAt: new Date(now.getTime() - daysAgo * day) });

describe('computeBalance', () => {
  afterEach(() => { delete process.env.PAYOUT_HOLD_DAYS; });

  it('holds recent sales and releases old ones, net of the platform fee', () => {
    const b = computeBalance([sale(10), sale(2)], 0, now);
    expect(b.availableCents).toBe(9500);
    expect(b.heldCents).toBe(9500);
    expect(b.nextReleaseAt).toEqual(new Date(now.getTime() + 5 * day));
  });

  it('subtracts transfers already made and never goes negative', () => {
    expect(computeBalance([sale(10)], 4000, now).availableCents).toBe(5500);
    expect(computeBalance([sale(10)], 99999, now).availableCents).toBe(0);
  });

  it('respects PAYOUT_HOLD_DAYS and ignores an invalid value', () => {
    process.env.PAYOUT_HOLD_DAYS = '0';
    expect(computeBalance([sale(0)], 0, now).availableCents).toBe(9500);
    process.env.PAYOUT_HOLD_DAYS = '-5';
    expect(holdDays()).toBe(7);
  });

  it('never counts a negative net when the fee exceeds the sale', () => {
    expect(computeBalance([sale(10, 300, 500)], 0, now).availableCents).toBe(0);
  });
});
