import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { CouponsModule } from '../coupons/coupons.module';
import { StoresModule } from '../stores/stores.module';
import { OrdersController } from './orders.controller';
import { OrderPaymentsController } from './order-payments.controller';
import { OrderPaymentsService } from './order-payments.service';

@Module({ imports: [BillingModule, StoresModule, CouponsModule], controllers: [OrdersController, OrderPaymentsController], providers: [OrderPaymentsService] })
export class OrdersModule {}
