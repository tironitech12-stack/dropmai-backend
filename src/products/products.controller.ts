import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { StoresService } from '../stores/stores.service';
import { EditListingDto, ImportProductDto, ListProductsQuery } from './products.dto';
import { ProductsService } from './products.service';

@Controller('api/v1')
export class ProductsController {
  constructor(
    private readonly stores: StoresService,
    private readonly products: ProductsService,
  ) {}

  private async ownStore(storeId: string, user: SessionUser) {
    const store = await this.stores.getById(storeId, user);
    if (!store) throw new NotFoundException('Loja não encontrada');
    return store;
  }

  @Get('stores/:storeId/products')
  @UseGuards(AuthGuard)
  async listForStore(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Query() query: ListProductsQuery,
  ) {
    await this.ownStore(storeId, req.user);
    return this.products.listForStore(storeId, query);
  }

  @Post('stores/:storeId/products')
  @UseGuards(AuthGuard)
  publish(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body() body: ImportProductDto,
  ) {
    return this.import(req, storeId, body);
  }

  /** Explicit import endpoint used by the Xnamai catalog modal. */
  @Post('stores/:storeId/products/import')
  @UseGuards(AuthGuard)
  async import(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body() body: ImportProductDto,
  ) {
    await this.ownStore(storeId, req.user);
    await this.products.assertCanImport(req.user.id, storeId, body);
    return this.products.importProduct(storeId, body);
  }

  @Patch('stores/:storeId/products/:listingId')
  @UseGuards(AuthGuard)
  async edit(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Param('listingId') listingId: string,
    @Body() body: EditListingDto,
  ) {
    await this.ownStore(storeId, req.user);
    return this.products.editListing(storeId, listingId, body);
  }

  @Delete('stores/:storeId/products/:listingId')
  @UseGuards(AuthGuard)
  async remove(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Param('listingId') listingId: string,
  ) {
    await this.ownStore(storeId, req.user);
    return this.products.removeListing(storeId, listingId);
  }

  @Get('public/stores/:slug/products')
  async publicProducts(@Param('slug') slug: string) {
    const store = await this.stores.getBySlug(slug);
    if (!store) throw new NotFoundException('Loja não encontrada');
    return {
      store,
      ordersEnabled: store.status === 'ACTIVE',
      products: await this.products.publicProducts(store.id),
    };
  }
}
