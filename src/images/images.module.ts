import { Module } from '@nestjs/common';
import { StoresModule } from '../stores/stores.module';
import { ImagesController } from './images.controller';

@Module({ imports: [StoresModule], controllers: [ImagesController] })
export class ImagesModule {}
