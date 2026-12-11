import { Body, Controller, HttpCode, HttpException, Param, Post } from '@nestjs/common';
import { OrderPaymentsService } from './order-payments.service';

@Controller('api/v1/public/orders')
export class OrderPaymentsController {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  constructor(private readonly payments: OrderPaymentsService) {}

  private throttle(key: string, max: number) {
    const now = Date.now();
    const prev = this.attempts.get(key);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= max) throw new HttpException('Muitas tentativas. Aguarde alguns minutos.', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);
  }

  @Post(':orderId/pix')
  pix(@Param('orderId') orderId: string, @Body() body: { customerEmail?: string; customerDocument?: string }) {
    this.throttle(`pix:${orderId}`, 6);
    return this.payments.createPix(orderId, String(body?.customerEmail ?? ''), body?.customerDocument);
  }

  /** POST (not GET) so the buyer's e-mail travels in the body and never lands in access logs. */
  @Post(':orderId/payment')
  @HttpCode(200)
  status(@Param('orderId') orderId: string, @Body() body: { customerEmail?: string }) {
    this.throttle(`status:${orderId}`, 200);
    return this.payments.status(orderId, String(body?.customerEmail ?? ''));
  }
}
