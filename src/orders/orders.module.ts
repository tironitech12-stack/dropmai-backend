import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { StoresModule } from '../stores/stores.module';
import { OrdersController } from './orders.controller';

@Module({ imports: [BillingModule, StoresModule], controllers: [OrdersController] })
export class OrdersModule {}
