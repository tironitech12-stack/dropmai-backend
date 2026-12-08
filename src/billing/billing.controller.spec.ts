import { UnauthorizedException } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';

describe('Asaas webhook', () => {
  const processEvent = jest.fn().mockResolvedValue(undefined);
  const controller = new BillingController({ process: processEvent } as unknown as BillingService);

  beforeEach(() => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'a'.repeat(40);
    processEvent.mockClear();
  });

  it('rejects requests without the configured token', async () => {
    await expect(
      controller.asaasWebhook('wrong', { id: 'evt_1', event: 'CHECKOUT_PAID' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(processEvent).not.toHaveBeenCalled();
  });

  it('persists an event by its Asaas id for idempotent delivery', async () => {
    const body = { id: 'evt_1', event: 'CHECKOUT_PAID', checkout: { id: 'co_1' } };
    await expect(controller.asaasWebhook('a'.repeat(40), body)).resolves.toEqual({ received: true });
    expect(processEvent).toHaveBeenCalledWith(body);
  });
});
