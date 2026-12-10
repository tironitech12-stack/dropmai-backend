import { Controller, Get, NotFoundException, Query, Req, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { round2, VOID_STATUSES } from '../common/db';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';

/**
 * Customers are the buyers found on real orders of the seller's own stores,
 * grouped by store + e-mail. A buyer of store A is never visible in store B.
 */
@Controller('api/v1')
export class CustomersController {
  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService) {}

  private async scope(user: SessionUser, storeId?: string) {
    const mine = await this.stores.listForUser(user);
    if (storeId) {
      const store = mine.find((s) => s.id === storeId);
      if (!store) throw new NotFoundException('Loja não encontrada');
      return [store];
    }
    return mine;
  }

  @Get('customers')
  @UseGuards(AuthGuard)
  async list(
    @Req() req: { user: SessionUser },
    @Query('storeId') storeId?: string,
    @Query('q') q?: string,
    @Query('page') pageRaw?: string,
  ) {
    const stores = await this.scope(req.user, storeId);
    const page = Math.max(1, Math.floor(Number(pageRaw)) || 1);
    const pageSize = 25;
    const empty = { customers: [], total: 0, page, totalPages: 1, subscribers: 0, stores: stores.map((s) => ({ id: s.id, name: s.name })) };
    if (!isDatabaseConfigured() || stores.length === 0) return empty;

    const storeIds = stores.map((s) => s.id);
    const needle = (q ?? '').trim().slice(0, 100);
    const where: Prisma.OrderWhereInput = {
      storeId: { in: storeIds },
      customerEmail: { not: null },
      ...(needle ? { OR: [
        { customerEmail: { contains: needle, mode: 'insensitive' } },
        { customerName: { contains: needle, mode: 'insensitive' } },
        { customerPhone: { contains: needle } },
      ] } : {}),
    };

    const all = await this.prisma.order.groupBy({
      by: ['storeId', 'customerEmail'],
      where,
      _count: { _all: true },
      _max: { placedAt: true },
      _min: { placedAt: true },
      orderBy: [{ _max: { placedAt: 'desc' } }],
    });
    const slice = all.slice((page - 1) * pageSize, page * pageSize);
    const subscribers = await this.prisma.storeSubscriber.count({ where: { storeId: { in: storeIds } } });
    if (slice.length === 0) return { ...empty, total: all.length, subscribers, totalPages: Math.max(1, Math.ceil(all.length / pageSize)) };

    const emails = [...new Set(slice.map((g) => g.customerEmail as string))];
    const [spent, recent] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['storeId', 'customerEmail'],
        where: { storeId: { in: storeIds }, customerEmail: { in: emails }, status: { notIn: [...VOID_STATUSES] } },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.order.findMany({
        where: { storeId: { in: storeIds }, customerEmail: { in: emails } },
        orderBy: { placedAt: 'desc' },
        select: { id: true, storeId: true, customerEmail: true, customerName: true, customerPhone: true, status: true, total: true, placedAt: true },
        take: 1000,
      }),
    ]);
    const spentBy = new Map(spent.map((s) => [`${s.storeId}|${s.customerEmail}`, s]));
    const storeName = new Map(stores.map((s) => [s.id, s.name]));

    const customers = slice.map((g) => {
      const key = `${g.storeId}|${g.customerEmail}`;
      const mine = recent.filter((o) => `${o.storeId}|${o.customerEmail}` === key);
      const latest = mine[0];
      const valid = spentBy.get(key);
      return {
        key,
        storeId: g.storeId,
        storeName: storeName.get(g.storeId) ?? '',
        email: g.customerEmail as string,
        name: latest?.customerName ?? null,
        phone: mine.find((o) => o.customerPhone)?.customerPhone ?? null,
        orders: g._count._all,
        validOrders: valid?._count._all ?? 0,
        totalSpent: round2(Number(valid?._sum.total ?? 0)),
        firstOrderAt: g._min.placedAt,
        lastOrderAt: g._max.placedAt,
        recentOrders: mine.slice(0, 5).map((o) => ({ id: o.id, status: o.status, total: Number(o.total), placedAt: o.placedAt })),
      };
    });

    return { ...empty, customers, total: all.length, subscribers, totalPages: Math.max(1, Math.ceil(all.length / pageSize)) };
  }

  @Get('subscribers')
  @UseGuards(AuthGuard)
  async subscribers(@Req() req: { user: SessionUser }, @Query('storeId') storeId?: string) {
    const stores = await this.scope(req.user, storeId);
    if (!isDatabaseConfigured() || stores.length === 0) return { subscribers: [], total: 0 };
    const rows = await this.prisma.storeSubscriber.findMany({
      where: { storeId: { in: stores.map((s) => s.id) } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const names = new Map(stores.map((s) => [s.id, s.name]));
    return {
      total: rows.length,
      subscribers: rows.map((r) => ({ id: r.id, email: r.email, storeId: r.storeId, storeName: names.get(r.storeId) ?? '', createdAt: r.createdAt })),
    };
  }
}
