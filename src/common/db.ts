import { ServiceUnavailableException } from '@nestjs/common';
import { isDatabaseConfigured } from '../prisma/prisma.service';

/** Writes that need persistence fail loudly instead of silently succeeding in memory. */
export function requireDatabase() {
  if (!isDatabaseConfigured()) {
    throw new ServiceUnavailableException('Recurso disponível somente com o banco de dados configurado');
  }
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Orders that represent confirmed revenue. */
export const CONFIRMED_STATUSES = ['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'] as const;
export const VOID_STATUSES = ['CANCELLED', 'REFUNDED'] as const;
