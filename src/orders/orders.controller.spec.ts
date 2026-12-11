import { Prisma } from '@prisma/client';
import { OrdersController } from './orders.controller';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { BillingService } from '../billing/billing.service';
import { OrderPaymentsService } from './order-payments.service';

describe('Manual storefront orders', () => {
  const listing = { id: 'listing_1', storeId: 'store_1', sellPrice: new Prisma.Decimal(149),
    active: true, publishedOnSite: true, product: { active: true, stock: new Prisma.Decimal(10), title: 'Produto', sku: 'SKU1' } };
  const prisma = {
    store: { findUnique: jest.fn().mockResolvedValue({ id: 'store_1', status: 'ACTIVE', members: [{ userId: 'owner_1', role: 'OWNER' }] }) },
    storeProduct: { findFirst: jest.fn().mockResolvedValue(listing) },
    order: { count: jest.fn().mockResolvedValue(0), create: jest.fn().mockResolvedValue({ id: 'order_1', status: 'PENDING' }), findMany: jest.fn() },
  };
  const stores = { getById: jest.fn() };
  const billing = { checkoutEnabled: jest.fn().mockReturnValue(true),
    current: jest.fn().mockResolvedValue({ hasAccess: true, subscription: { planId: 'basico' } }) };
  const controller = new OrdersController(prisma as unknown as PrismaService,
    stores as unknown as StoresService, billing as unknown as BillingService, { availableForOwner: jest.fn().mockResolvedValue(false) } as unknown as OrderPaymentsService);

  beforeEach(() => { jest.clearAllMocks(); billing.checkoutEnabled.mockReturnValue(true); });

  it('uses the published server price, not a client supplied price', async () => {
    const result = await controller.requestOrder('minhaloja', { storeProductId: 'listing_1', quantity: 2,
      customerName: 'Cliente', customerEmail: 'cliente@example.com', sellPrice: 1 } as never);
    expect(result.orderId).toBe('order_1');
    expect(prisma.order.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      total: new Prisma.Decimal(298), items: { create: [expect.objectContaining({ unitPrice: listing.sellPrice })] },
    }) });
  });

  it('continues to accept orders for paid stores when new checkouts are closed', async () => {
    billing.checkoutEnabled.mockReturnValue(false);
    await controller.requestOrder('minhaloja', { storeProductId: 'listing_1', quantity: 1,
      customerName: 'Cliente', customerEmail: 'cliente@example.com' });
    expect(prisma.order.create).toHaveBeenCalledTimes(1);
  });
});
