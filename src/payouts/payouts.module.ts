import { Module } from '@nestjs/common';
import { PayoutsController } from './payouts.controller';
import { SubaccountsService } from './subaccounts.service';

@Module({ controllers: [PayoutsController], providers: [SubaccountsService] })
export class PayoutsModule {}
