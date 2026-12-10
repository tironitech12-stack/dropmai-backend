import { BadRequestException } from '@nestjs/common';

export type PricingInput = {
  priceMode?: 'markup' | 'fixed';
  sellPrice?: number | null;
  markupPercent?: number | null;
};

export type PricingResult = {
  sellPrice: number;
  markupPercent: number | null;
  priceMode: 'markup' | 'fixed';
};

export const DEFAULT_MARKUP_PERCENT = 35;
export const MAX_PRICE = 1_000_000;
export const MAX_MARKUP_PERCENT = 10_000;

function money(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function assertNumber(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new BadRequestException(`${label} inválido`);
  }
}

/**
 * Server-side price resolution. The supplier cost and minimum price always come
 * from the stored supplier product, never from the request.
 */
export function resolvePricing(
  input: PricingInput,
  costPrice: number,
  minimumPrice?: number | null,
): PricingResult {
  if (input.sellPrice != null) assertNumber(input.sellPrice, 'Preço de venda', 0, MAX_PRICE);
  if (input.markupPercent != null) assertNumber(input.markupPercent, 'Margem', 0, MAX_MARKUP_PERCENT);

  const cost = Number.isFinite(costPrice) && costPrice > 0 ? costPrice : 0;
  const fixed =
    input.priceMode === 'fixed' || (input.priceMode == null && input.sellPrice != null && input.markupPercent == null);

  let sellPrice: number;
  let markupPercent: number | null;
  if (fixed) {
    sellPrice = money(input.sellPrice ?? cost * (1 + DEFAULT_MARKUP_PERCENT / 100));
    markupPercent = cost > 0 ? Number((((sellPrice - cost) / cost) * 100).toFixed(4)) : null;
  } else {
    markupPercent = input.markupPercent ?? DEFAULT_MARKUP_PERCENT;
    sellPrice = money(cost * (1 + markupPercent / 100));
    if (cost <= 0) {
      throw new BadRequestException('Custo do fornecedor indisponível: informe um preço fixo');
    }
  }

  if (!(sellPrice >= 0.01)) throw new BadRequestException('O preço de venda deve ser maior que zero');
  if (minimumPrice != null && minimumPrice > 0 && sellPrice < minimumPrice) {
    throw new BadRequestException(
      `Preço abaixo do mínimo permitido pelo fornecedor (R$ ${minimumPrice.toFixed(2).replace('.', ',')})`,
    );
  }
  return { sellPrice, markupPercent, priceMode: fixed ? 'fixed' : 'markup' };
}
