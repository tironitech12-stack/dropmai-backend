import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StoresModule } from '../stores/stores.module';
import { CustomersController } from './customers.controller';

@Module({ imports: [AuthModule, StoresModule], controllers: [CustomersController] })
export class CustomersModule {}
