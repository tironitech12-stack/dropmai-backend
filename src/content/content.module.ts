import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StoresModule } from '../stores/stores.module';
import { ContentController } from './content.controller';

@Module({ imports: [AuthModule, StoresModule], controllers: [ContentController] })
export class ContentModule {}
