/**
 * Seller balance for sales the platform collected itself (no split): what the platform owes
 * the seller. Sales paid through a split already reached the seller and never appear here.
 */
export type PaidSale = { amountCents: number; platformFeeCents: number; paidAt: Date | null };

export type Balance = { heldCents: number; availableCents: number; transferredCents: number; nextReleaseAt: Date | null };

/** Days a paid sale stays on hold before the seller can receive it (chargeback and delivery cushion). */
export function holdDays(): number {
  const raw = Number(process.env.PAYOUT_HOLD_DAYS ?? 7);
  return Number.isInteger(raw) && raw >= 0 && raw <= 60 ? raw : 7;
}

export function computeBalance(sales: PaidSale[], transferredCents: number, now = new Date()): Balance {
  const holdMs = holdDays() * 24 * 3600 * 1000;
  let held = 0;
  let released = 0;
  let nextRelease: Date | null = null;
  for (const sale of sales) {
    const net = Math.max(sale.amountCents - sale.platformFeeCents, 0);
    const releaseAt = new Date((sale.paidAt ?? now).getTime() + holdMs);
    if (releaseAt <= now) released += net;
    else {
      held += net;
      if (!nextRelease || releaseAt < nextRelease) nextRelease = releaseAt;
    }
  }
  return { heldCents: held, availableCents: Math.max(released - transferredCents, 0), transferredCents, nextReleaseAt: nextRelease };
}
