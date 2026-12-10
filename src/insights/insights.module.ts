import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StoresModule } from '../stores/stores.module';
import { InsightsController } from './insights.controller';
import { InsightsService } from './insights.service';

@Module({ imports: [AuthModule, StoresModule], controllers: [InsightsController], providers: [InsightsService] })
export class InsightsModule {}
