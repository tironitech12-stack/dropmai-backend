import { Prisma } from '@prisma/client';
import { requiredPaidThemes, withoutTheme } from './paid-themes';
import {
  buildDefaultSettings,
  ensureAddedThemeIds,
  type ThemeSettings,
} from './theme-catalog';

type Tx = Prisma.TransactionClient;
type Payload = Record<string, unknown>;

const asRecord = (v: unknown): Payload =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Payload) : {};
const asString = (v: unknown) => (typeof v === 'string' ? v : '');

const REVOKING = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'];

/**
 * Applies an Asaas event to a theme purchase. The licence is only released by
 * CHECKOUT_PAID with the exact amount of a one-off charge. Every write is
 * conditional on the current status, so repeated events change nothing.
 * Returns true when the event belonged to a theme purchase.
 */
export async function applyThemePurchaseEvent(
  tx: Tx,
  event: { event: string } & Payload,
): Promise<boolean> {
  const checkout = asRecord(event.checkout);
  const payment = asRecord(event.payment);
  const checkoutId = asString(checkout.id) || asString(payment.checkoutSession);
  const reference =
    asString(payment.externalReference) || asString(checkout.externalReference);
  const or = [
    ...(checkoutId ? [{ checkoutId }] : []),
    ...(reference ? [{ id: reference }] : []),
  ];
  if (!or.length) return false;
  const row = await tx.themePurchase.findFirst({ where: { OR: or } });
  if (!row) return false;

  if (event.event === 'CHECKOUT_PAID') {
    const items = Array.isArray(checkout.items) ? checkout.items : [];
    const cents = Math.round(
      items.reduce(
        (sum: number, item: unknown) =>
          sum + Number(asRecord(item).value) * Number(asRecord(item).quantity),
        0,
      ) * 100,
    );
    const oneOff =
      Array.isArray(checkout.chargeTypes) &&
      checkout.chargeTypes.includes('DETACHED');
    if (cents !== row.amountCents || !oneOff) return true;
    // FAILED too: a payment that lands after our own expiry window is still a payment.
    await tx.themePurchase.updateMany({
      where: { id: row.id, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'PAID', paidAt: new Date() },
    });
    return true;
  }

  if (
    event.event === 'CHECKOUT_CANCELED' ||
    event.event === 'CHECKOUT_EXPIRED'
  ) {
    await tx.themePurchase.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
    return true;
  }

  if (REVOKING.includes(event.event)) {
    const moved = await tx.themePurchase.updateMany({
      where: { id: row.id, status: 'PAID' },
      data: { status: 'REFUNDED' },
    });
    if (moved.count) await takeThemeOffline(tx, row.storeId, row.themeId);
  }
  return true;
}

/** Only the look changes: products, orders, customers and domain are not touched. */
async function takeThemeOffline(tx: Tx, storeId: string, themeId: string) {
  const store = await tx.store.findUnique({ where: { id: storeId } });
  if (!store) return;
  const current = (store.themeSettings ?? {}) as unknown as ThemeSettings;
  const history = Object.fromEntries(
    Object.entries(current.history ?? {}).map(([id, page]) => [
      id,
      id === themeId ? page : withoutTheme(page, themeId, id),
    ]),
  );
  let next: ThemeSettings;
  let nextThemeId = store.themeId;
  if (store.themeId === themeId) {
    nextThemeId = 'vitrine';
    next = buildDefaultSettings('vitrine', store.name, store.logoUrl);
    if (current.brand) next.brand = { ...next.brand, ...current.brand };
    delete next.puck;
    if (current.puck) history[themeId] = current.puck;
    next = ensureAddedThemeIds(next, 'vitrine', current.addedThemeIds ?? []);
  } else if (requiredPaidThemes(store.themeId, current).includes(themeId)) {
    // Its sections or page look were mixed into another theme: take out just those.
    next = {
      ...current,
      puck: withoutTheme(current.puck, themeId, store.themeId),
    };
  } else {
    return;
  }
  next.history = history;
  await tx.store.update({
    where: { id: storeId },
    data: {
      themeId: nextThemeId,
      themeSettings: next as unknown as Prisma.InputJsonValue,
    },
  });
}
