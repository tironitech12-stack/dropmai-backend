/**
 * Platform fee charged on each storefront sale paid online.
 *
 * Basis points (1 bp = 0,01%) on the amount the buyer pays, plus a fixed amount per sale.
 * Decreases with the plan. Derived from the pricing study of 2026-12-11; the gateway
 * costs behind it (Asaas: Pix R$ 2,15 and credit card 2,99% + R$ 0,49 at full price)
 * must be re-checked whenever Asaas changes its table or the promotion ends (16/02/2027).
 */
export type PlanFee = { percentBps: number; fixedCents: number };

export const PLAN_FEES: Record<string, PlanFee> = {
  basico: { percentBps: 400, fixedCents: 49 },
  avancado: { percentBps: 350, fixedCents: 49 },
  premium: { percentBps: 300, fixedCents: 49 },
  max: { percentBps: 270, fixedCents: 49 },
};

/** Used when the seller has no readable plan: the highest (Básico) fee, never zero. */
export const DEFAULT_PLAN_FEE: PlanFee = PLAN_FEES.basico;

/**
 * Asaas takes its own fee out of the charge before the split is applied, so the platform
 * fee can never be smaller than that cost or the split would exceed what is available.
 * Full (non-promotional) Pix price; override with GATEWAY_PIX_COST_CENTS if it changes.
 */
export function gatewayPixCostCents(): number {
  const raw = Number(process.env.GATEWAY_PIX_COST_CENTS ?? 215);
  return Number.isInteger(raw) && raw >= 0 && raw <= 1000 ? raw : 215;
}

export type FeeBreakdown = { feeCents: number; sellerCents: number };

/** Fee for one charge, in cents. The seller share is exactly what the split should send. */
export function computePlatformFee(amountCents: number, planId: string | null | undefined): FeeBreakdown {
  const plan = (planId && PLAN_FEES[planId]) || DEFAULT_PLAN_FEE;
  const floor = gatewayPixCostCents() + 10; // keep at least R$ 0,10 above the gateway cost
  const raw = Math.round((amountCents * plan.percentBps) / 10_000) + plan.fixedCents;
  // Never take the whole sale: leave the seller at least R$ 0,01.
  const feeCents = Math.min(Math.max(raw, floor), Math.max(amountCents - 1, 0));
  return { feeCents, sellerCents: amountCents - feeCents };
}
