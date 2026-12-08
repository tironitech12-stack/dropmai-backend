import { UnauthorizedException } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('Asaas webhook', () => {
  const upsert = jest.fn().mockResolvedValue({});
  const controller = new BillingController({
    asaasWebhookEvent: { upsert },
  } as unknown as PrismaService);

  beforeEach(() => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'a'.repeat(40);
    upsert.mockClear();
  });

  it('rejects requests without the configured token', async () => {
    await expect(
      controller.asaasWebhook('wrong', { id: 'evt_1', event: 'CHECKOUT_PAID' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('persists an event by its Asaas id for idempotent delivery', async () => {
    const body = { id: 'evt_1', event: 'CHECKOUT_PAID', checkout: { id: 'co_1' } };
    await expect(controller.asaasWebhook('a'.repeat(40), body)).resolves.toEqual({ received: true });
    expect(upsert).toHaveBeenCalledWith({
      where: { id: 'evt_1' },
      create: { id: 'evt_1', event: 'CHECKOUT_PAID', payload: body },
      update: {},
    });
  });
});
