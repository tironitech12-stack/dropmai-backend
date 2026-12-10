import { Body, Controller, Delete, Get, HttpException, NotFoundException, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { StoresService } from '../stores/stores.service';
import { CheckCouponDto, CreateCouponDto, UpdateCouponDto } from './coupons.dto';
import { CouponsService } from './coupons.service';

@Controller('api/v1')
export class CouponsController {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  constructor(private readonly stores: StoresService, private readonly coupons: CouponsService) {}

  private async own(storeId: string, user: SessionUser) {
    if (!(await this.stores.getById(storeId, user))) throw new NotFoundException('Loja não encontrada');
  }

  @Get('stores/:storeId/coupons')
  @UseGuards(AuthGuard)
  async list(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string) {
    await this.own(storeId, req.user);
    return this.coupons.list(storeId);
  }

  @Post('stores/:storeId/coupons')
  @UseGuards(AuthGuard)
  async create(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string, @Body() body: CreateCouponDto) {
    await this.own(storeId, req.user);
    return this.coupons.create(storeId, body);
  }

  @Patch('stores/:storeId/coupons/:couponId')
  @UseGuards(AuthGuard)
  async update(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Param('couponId') couponId: string,
    @Body() body: UpdateCouponDto,
  ) {
    await this.own(storeId, req.user);
    return this.coupons.update(storeId, couponId, body);
  }

  @Delete('stores/:storeId/coupons/:couponId')
  @UseGuards(AuthGuard)
  async remove(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string, @Param('couponId') couponId: string) {
    await this.own(storeId, req.user);
    return this.coupons.remove(storeId, couponId);
  }

  /** Public: lets the storefront show the discount before the order is sent. */
  @Post('public/stores/:slug/coupons/check')
  check(@Param('slug') slug: string, @Body() body: CheckCouponDto) {
    const key = `${slug}:check`;
    const now = Date.now();
    const prev = this.attempts.get(key);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 60_000 };
    if (bucket.count >= 60) throw new HttpException('Muitas tentativas. Tente novamente em instantes', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);
    return this.coupons.preview(slug, body.code, body.storeProductId, body.quantity);
  }
}
