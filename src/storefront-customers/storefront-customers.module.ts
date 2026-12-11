import { Module } from '@nestjs/common';
import { StorefrontCustomersController } from './storefront-customers.controller';

@Module({ controllers: [StorefrontCustomersController] })
export class StorefrontCustomersModule {}
