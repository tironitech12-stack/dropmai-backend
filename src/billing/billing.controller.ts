import { Body, Controller, Get, Headers, HttpCode, Post, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PLANS } from './plans';

@Controller('api/v1/billing')
export class BillingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('plans')
  plans() {
    return { currency: 'BRL', interval: 'MONTHLY', plans: PLANS };
  }

  @Post('checkout')
  checkout() {
    // The existing Asaas key belongs to a production account. Keep checkout
    // closed until sandbox, webhook verification and persistence are ready.
    throw new ServiceUnavailableException('Checkout ainda não habilitado');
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
    await this.prisma.asaasWebhookEvent.upsert({
      where: { id: body.id },
      create: { id: body.id, event: body.event, payload: body as object },
      update: {},
    });
    return { received: true };
  }
}

function equalToken(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}
