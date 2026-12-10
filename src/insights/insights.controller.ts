import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { InsightsService } from './insights.service';

@Controller('api/v1')
@UseGuards(AuthGuard)
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('analytics')
  analytics(@Req() req: { user: SessionUser }, @Query('storeId') storeId?: string, @Query('days') days?: string) {
    return this.insights.analytics(req.user, storeId || undefined, Number(days) || 30);
  }

  @Get('wallet')
  wallet(@Req() req: { user: SessionUser }, @Query('storeId') storeId?: string) {
    return this.insights.wallet(req.user, storeId || undefined);
  }

  @Get('growth')
  growth(@Req() req: { user: SessionUser }, @Query('storeId') storeId?: string) {
    return this.insights.growth(req.user, storeId || undefined);
  }

  @Get('integrations')
  integrations(@Req() req: { user: SessionUser }) {
    return this.insights.integrations(req.user);
  }
}
