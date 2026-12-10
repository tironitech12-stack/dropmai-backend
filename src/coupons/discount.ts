import { BadRequestException, ConflictException } from '@nestjs/common';
import { round2 } from '../common/db';

export type CouponLike = {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minSubtotal: number | null;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
};

export function normalizeCouponCode(raw: unknown) {
  return String(raw ?? '').trim().toUpperCase();
}

/** Pure, server-side discount calculation. Throws a user-facing reason when not applicable. */
export function computeDiscount(coupon: CouponLike, subtotal: number, now = new Date()) {
  if (!coupon.active) throw new BadRequestException('Cupom inválido');
  if (coupon.startsAt && coupon.startsAt > now) throw new BadRequestException('Cupom ainda não está válido');
  if (coupon.expiresAt && coupon.expiresAt < now) throw new BadRequestException('Cupom expirado');
  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) throw new ConflictException('Cupom esgotado');
  if (coupon.minSubtotal != null && subtotal < coupon.minSubtotal) {
    throw new BadRequestException(
      `Pedido mínimo de R$ ${coupon.minSubtotal.toFixed(2).replace('.', ',')} para este cupom`,
    );
  }
  const raw = coupon.type === 'PERCENT' ? (subtotal * coupon.value) / 100 : coupon.value;
  const discount = round2(Math.min(Math.max(raw, 0), subtotal));
  return { discount, total: round2(subtotal - discount) };
}
