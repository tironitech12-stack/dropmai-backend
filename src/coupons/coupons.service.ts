import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isDatabaseConfigured } from '../prisma/prisma.service';
import { requireDatabase, round2 } from '../common/db';
import { computeDiscount, normalizeCouponCode, type CouponLike } from './discount';
import type { CreateCouponDto, UpdateCouponDto } from './coupons.dto';

type CouponRow = Awaited<ReturnType<PrismaService['coupon']['findFirstOrThrow']>>;

export function toCouponLike(row: CouponRow): CouponLike {
  return {
    code: row.code,
    type: row.type,
    value: Number(row.value),
    minSubtotal: row.minSubtotal != null ? Number(row.minSubtotal) : null,
    maxUses: row.maxUses,
    usedCount: row.usedCount,
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    active: row.active,
  };
}

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  private serialize(row: CouponRow) {
    return { ...toCouponLike(row), id: row.id, storeId: row.storeId, createdAt: row.createdAt };
  }

  private validateRules(dto: { type?: string; value?: number; startsAt?: Date | null; expiresAt?: Date | null }) {
    if (dto.type === 'PERCENT' && dto.value != null && dto.value > 100) {
      throw new BadRequestException('Desconto percentual não pode passar de 100%');
    }
    if (dto.startsAt && dto.expiresAt && dto.expiresAt <= dto.startsAt) {
      throw new BadRequestException('A validade deve ser posterior ao início');
    }
  }

  async list(storeId: string) {
    if (!isDatabaseConfigured()) return { coupons: [] };
    const rows = await this.prisma.coupon.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take: 200 });
    return { coupons: rows.map((row) => this.serialize(row)) };
  }

  async create(storeId: string, dto: CreateCouponDto) {
    requireDatabase();
    this.validateRules(dto);
    try {
      const row = await this.prisma.coupon.create({
        data: {
          storeId,
          code: normalizeCouponCode(dto.code),
          type: dto.type,
          value: new Prisma.Decimal(dto.value),
          minSubtotal: dto.minSubtotal != null ? new Prisma.Decimal(dto.minSubtotal) : null,
          maxUses: dto.maxUses ?? null,
          startsAt: dto.startsAt ?? null,
          expiresAt: dto.expiresAt ?? null,
          active: dto.active ?? true,
        },
      });
      return { coupon: this.serialize(row) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Já existe um cupom com este código nesta loja');
      }
      throw err;
    }
  }

  async update(storeId: string, couponId: string, dto: UpdateCouponDto) {
    requireDatabase();
    const current = await this.prisma.coupon.findFirst({ where: { id: couponId, storeId } });
    if (!current) throw new NotFoundException('Cupom não encontrado');
    this.validateRules({
      type: dto.type ?? current.type,
      value: dto.value ?? Number(current.value),
      startsAt: dto.startsAt === undefined ? current.startsAt : dto.startsAt,
      expiresAt: dto.expiresAt === undefined ? current.expiresAt : dto.expiresAt,
    });
    const row = await this.prisma.coupon.update({
      where: { id: current.id },
      data: {
        ...(dto.type ? { type: dto.type } : {}),
        ...(dto.value !== undefined ? { value: new Prisma.Decimal(dto.value) } : {}),
        ...(dto.minSubtotal !== undefined ? { minSubtotal: dto.minSubtotal === null ? null : new Prisma.Decimal(dto.minSubtotal) } : {}),
        ...(dto.maxUses !== undefined ? { maxUses: dto.maxUses } : {}),
        ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
    return { coupon: this.serialize(row) };
  }

  async remove(storeId: string, couponId: string) {
    requireDatabase();
    const removed = await this.prisma.coupon.deleteMany({ where: { id: couponId, storeId } });
    if (!removed.count) throw new NotFoundException('Cupom não encontrado');
    return { ok: true };
  }

  /** Public preview for the storefront; the order endpoint re-validates authoritatively. */
  async preview(slug: string, code: string, storeProductId: string, quantity: number) {
    requireDatabase();
    const store = await this.prisma.store.findUnique({ where: { slug } });
    if (!store || store.status !== 'ACTIVE') throw new NotFoundException('Loja indisponível');
    const listing = await this.prisma.storeProduct.findFirst({
      where: { id: storeProductId, storeId: store.id, active: true, publishedOnSite: true },
    });
    if (!listing) throw new NotFoundException('Produto indisponível');
    const coupon = await this.prisma.coupon.findUnique({
      where: { storeId_code: { storeId: store.id, code: normalizeCouponCode(code) } },
    });
    if (!coupon) throw new BadRequestException('Cupom inválido');
    const subtotal = round2(Number(listing.sellPrice) * quantity);
    const { discount, total } = computeDiscount(toCouponLike(coupon), subtotal);
    return { valid: true, subtotal, discount, total, code: coupon.code };
  }
}
