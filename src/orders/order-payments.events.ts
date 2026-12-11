import { Prisma } from '@prisma/client';

export const ORDER_PAYMENT_REF = 'op:';

type Tx = Prisma.TransactionClient;
type Payload = Record<string, unknown>;

const asRecord = (v: unknown): Payload => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Payload) : {});
const asString = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Applies an Asaas payment event to a storefront order payment.
 * Matches by our own OrderPayment id (externalReference "op:<id>") and checks
 * the Asaas payment id and the amount, so a forged or mismatched event cannot
 * mark an order as paid. Idempotent: every write is conditional on the current status.
 * Returns true when the event belonged to an order payment (handled or ignored).
 */
export async function applyOrderPaymentEvent(tx: Tx, event: { event: string } & Payload): Promise<boolean> {
  const payment = asRecord(event.payment);
  const ref = asString(payment.externalReference);
  if (!ref.startsWith(ORDER_PAYMENT_REF)) return false;
  const row = await tx.orderPayment.findUnique({ where: { id: ref.slice(ORDER_PAYMENT_REF.length) } });
  const asaasId = asString(payment.id);
  if (!row || !asaasId || row.asaasPaymentId !== asaasId) return true;

  if (event.event === 'PAYMENT_CONFIRMED' || event.event === 'PAYMENT_RECEIVED') {
    if (Math.round(Number(payment.value) * 100) !== row.amountCents) return true;
    const moved = await tx.orderPayment.updateMany({
      where: { id: row.id, status: { in: ['CREATING', 'PENDING', 'EXPIRED'] } },
      data: { status: 'RECEIVED', paidAt: new Date() },
    });
    if (moved.count) {
      await tx.order.updateMany({ where: { id: row.orderId, status: 'PENDING' }, data: { status: 'PAID' } });
    }
    return true;
  }

  if (event.event === 'PAYMENT_OVERDUE' || event.event === 'PAYMENT_DELETED') {
    await tx.orderPayment.updateMany({ where: { id: row.id, status: { in: ['CREATING', 'PENDING'] } }, data: { status: 'EXPIRED' } });
    return true;
  }

  if (event.event === 'PAYMENT_REFUNDED') {
    const moved = await tx.orderPayment.updateMany({ where: { id: row.id, status: 'RECEIVED' }, data: { status: 'REFUNDED' } });
    if (moved.count) {
      const order = await tx.order.findUnique({ where: { id: row.orderId } });
      const flipped = await tx.order.updateMany({
        where: { id: row.orderId, status: { in: ['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'] } },
        data: { status: 'REFUNDED' },
      });
      if (flipped.count && order?.couponCode) {
        await tx.coupon.updateMany({ where: { storeId: order.storeId, code: order.couponCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
      }
    }
    return true;
  }
  return true;
}
