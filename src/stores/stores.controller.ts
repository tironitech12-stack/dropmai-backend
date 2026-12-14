import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import type { ThemeSettings } from '../themes/theme-catalog';
import { StoresService } from './stores.service';
import { BillingService } from '../billing/billing.service';

@Controller('api/v1')
export class StoresController {
  constructor(
    private readonly stores: StoresService,
    private readonly billing: BillingService,
  ) {}

  @Get('store-names/availability')
  checkName(@Query('slug') slug = '') {
    return this.stores.checkSlugAvailability(slug);
  }

  @Get('stores')
  @UseGuards(AuthGuard)
  list(@Req() req: { user: SessionUser }) {
    return this.stores.listForUser(req.user).then((stores) => ({ stores }));
  }

  @Post('stores')
  @UseGuards(AuthGuard)
  create(
    @Req() req: { user: SessionUser },
    @Body() body: { name?: string; slug?: string; description?: string },
  ) {
    if (!body.name?.trim() || !body.slug?.trim()) {
      return { error: 'Nome e slug (subdomínio) são obrigatórios' };
    }
    return this.stores
      .create(req.user, {
        name: body.name,
        slug: body.slug,
        description: body.description,
      })
      .then((store) => ({ store }));
  }

  @Get('stores/:storeId')
  @UseGuards(AuthGuard)
  async getOne(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
  ) {
    const store = await this.stores.getById(storeId, req.user);
    if (!store) throw new NotFoundException('Loja não encontrada');
    return { store };
  }

  @Post('stores/:storeId/theme/apply')
  @UseGuards(AuthGuard)
  async applyTheme(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body() body: { themeId?: string; keepCustomBrand?: boolean },
  ) {
    if (!body.themeId?.trim()) {
      return { error: 'themeId obrigatório' };
    }
    const store = await this.stores.applyTheme(
      storeId,
      req.user,
      body.themeId.trim(),
      body.keepCustomBrand !== false,
    );
    return { store };
  }

  @Patch('stores/:storeId/theme')
  @UseGuards(AuthGuard)
  async patchTheme(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body()
    body: {
      themeId?: string;
      themeSettings?: Partial<ThemeSettings>;
      logoUrl?: string | null;
    },
  ) {
    const store = await this.stores.updateThemeSettings(storeId, req.user, {
      themeId: body.themeId,
      themeSettings: body.themeSettings,
      logoUrl: body.logoUrl,
    });
    return { store };
  }

  @Get('stores/:storeId/themes')
  @UseGuards(AuthGuard)
  async themeLibrary(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string) {
    const library = await this.stores.themeLibrary(storeId, req.user);
    return { ...library, checkoutEnabled: this.billing.checkoutEnabled() };
  }

  @Post('stores/:storeId/themes/:themeId/checkout')
  @UseGuards(AuthGuard)
  buyTheme(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string, @Param('themeId') themeId: string) {
    return this.billing.themeCheckout(req.user.id, storeId, themeId);
  }

  @Put('stores/:storeId/theme/draft')
  @UseGuards(AuthGuard)
  saveDraft(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body() body: { themeId?: string; themeSettings?: unknown },
  ) {
    return this.stores.saveThemeDraft(storeId, req.user, String(body?.themeId || ''), body?.themeSettings);
  }

  @Delete('stores/:storeId/theme/draft')
  @UseGuards(AuthGuard)
  discardDraft(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string) {
    return this.stores.discardThemeDraft(storeId, req.user);
  }

  /** Public storefront lookup by slug */
  @Get('public/stores/:slug')
  async publicBySlug(@Param('slug') slug: string) {
    const store = await this.stores.getBySlug(slug);
    if (!store) throw new NotFoundException('Loja não encontrada');
    return { store };
  }
}
