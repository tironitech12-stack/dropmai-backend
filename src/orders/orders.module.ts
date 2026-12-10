import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { CouponsModule } from '../coupons/coupons.module';
import { StoresModule } from '../stores/stores.module';
import { OrdersController } from './orders.controller';

@Module({ imports: [BillingModule, StoresModule, CouponsModule], controllers: [OrdersController] })
export class OrdersModule {}
