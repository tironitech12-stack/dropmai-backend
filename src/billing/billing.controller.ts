import { Body, Controller, Get, Headers, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { BillingService } from './billing.service';
import { PLANS } from './plans';

@Controller('api/v1/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('plans')
  plans() {
    return { currency: 'BRL', interval: 'MONTHLY', termMonths: 12,
      checkoutEnabled: process.env.ASAAS_CHECKOUT_ENABLED === 'true' &&
        !!process.env.ASAAS_API_KEY?.trim().startsWith('$aact_prod_') &&
        process.env.ASAAS_BASE_URL?.replace(/\/$/, '') === 'https://api.asaas.com/v3' &&
        !!process.env.FRONTEND_URL?.startsWith('https://'), plans: PLANS };
  }

  @Post('checkout')
  @UseGuards(AuthGuard)
  checkout(@Req() req: { user: SessionUser }, @Body() body: { planId?: string; acceptedTerm?: boolean }) {
    return this.billing.checkout(req.user.id, String(body?.planId || ''), body?.acceptedTerm === true);
  }

  @Get('current')
  @UseGuards(AuthGuard)
  current(@Req() req: { user: SessionUser }) {
    return this.billing.current(req.user.id);
  }

  @Post('cancel')
  @UseGuards(AuthGuard)
  cancel(@Req() req: { user: SessionUser }) {
    return this.billing.requestCancellation(req.user.id);
  }

  @Post('webhooks/asaas')
  @HttpCode(200)
  async asaasWebhook(
    @Headers('asaas-access-token') provided: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
    if (!expected || !provided || !equalToken(provided, expected)) {
      throw new UnauthorizedException('Token do webhook inválido');
    }
    if (typeof body?.id !== 'string' || typeof body?.event !== 'string') {
      throw new UnauthorizedException('Evento inválido');
    }
    await this.billing.process(body as { id: string; event: string });
    return { received: true };
  }
}

function equalToken(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}
