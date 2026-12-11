import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { DomainsModule } from './domains/domains.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { StoresModule } from './stores/stores.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { ThemesModule } from './themes/themes.module';
import { BillingModule } from './billing/billing.module';
import { OrdersModule } from './orders/orders.module';
import { CouponsModule } from './coupons/coupons.module';
import { CustomersModule } from './customers/customers.module';
import { ContentModule } from './content/content.module';
import { InsightsModule } from './insights/insights.module';
import { PayoutsModule } from './payouts/payouts.module';
import { ImagesModule } from './images/images.module';
import { StorefrontCustomersModule } from './storefront-customers/storefront-customers.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    StoresModule,
    ThemesModule,
    ProductsModule,
    DomainsModule,
    MarketplaceModule,
    SuppliersModule,
    BillingModule,
    OrdersModule,
    CouponsModule,
    CustomersModule,
    ContentModule,
    InsightsModule,
    PayoutsModule,
    StorefrontCustomersModule,
    ImagesModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
