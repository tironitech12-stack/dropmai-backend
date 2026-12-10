import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { placeholderImageSvg } from './storefront-images';
import { SuppliersService } from './suppliers.service';

@Controller('api/v1')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  /**
   * Public image proxy for catalog thumbs (storefront CDN is already public).
   * Browser <img> cannot send session headers cross-origin, so this stays open.
   * Streams bytes (with CORS *) so Vercel pages never depend on redirect quirks.
   */
  @Get('suppliers/xnamai/products/:productId/image')
  @Header('Cache-Control', 'public, max-age=86400')
  async productImage(
    @Param('productId') productId: string,
    @Query('sku') sku: string | undefined,
    @Query('q') q: string | undefined,
    @Query('force') force: string | undefined,
    @Query('redirect') redirect: string | undefined,
    @Res() res: Response,
  ) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Timing-Allow-Origin', '*');

    const result = await this.suppliers.resolveProductImage(productId, {
      sku,
      q,
      force: force === '1' || force === 'true',
    });
    if (!('redirectUrl' in result)) {
      // Never return JSON 404 to <img> — browsers show a broken-icon glyph.
      const label = (sku || q || productId || 'X').trim().slice(0, 2);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).send(placeholderImageSvg(label));
    }

    // Optional redirect mode (debug); default streams the CDN bytes.
    if (redirect === '1' || redirect === 'true') {
      return res.redirect(302, result.redirectUrl);
    }

    try {
      const upstream = await fetch(result.redirectUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer: 'https://xnamai.mercos.com/',
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!upstream.ok || !upstream.body) {
        return res.redirect(302, result.redirectUrl);
      }
      const contentType =
        upstream.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      const buf = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buf);
    } catch {
      return res.redirect(302, result.redirectUrl);
    }
  }

  /** Merchant panel: Xnamai catalog with stock/category filters + destaques. */
  @Get('suppliers/xnamai/products')
  @UseGuards(AuthGuard)
  async listXnamaiProducts(
    @Query('inStock') inStock?: string,
    @Query('limit') limit?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('categoryId') categoryId?: string,
    @Query('q') q?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const parsedLimit = limit ? Number(limit) : undefined;
    const parsedPage = page ? Number(page) : undefined;
    const parsedPageSize = pageSize ? Number(pageSize) : undefined;
    const payload = await this.suppliers.listXnamaiProducts({
      inStock:
        inStock === undefined ? true : inStock !== 'false' && inStock !== '0',
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      page: Number.isFinite(parsedPage) ? parsedPage : undefined,
      pageSize: Number.isFinite(parsedPageSize) ? parsedPageSize : undefined,
      categoryId,
      q,
    });
    if (res?.setHeader) {
      res.setHeader(
        'X-Dropmai-Cache',
        payload.cache === 'HIT' ? 'HIT' : 'MISS',
      );
      if (typeof payload.timingMs === 'number') {
        res.setHeader(
          'Server-Timing',
          `xnamai;dur=${payload.timingMs};desc="${payload.cache || 'MISS'}"`,
        );
      }
    }
    return payload;
  }

  @Get('suppliers/xnamai/categories')
  @UseGuards(AuthGuard)
  listXnamaiCategories() {
    return this.suppliers.listXnamaiCategories();
  }

  @Post('sync/xnamai')
  @UseGuards(AuthGuard)
  syncXnamai(@Body() body: { limit?: number }) {
    // forceMock is intentionally not accepted from clients: it would write demo
    // rows into the catalog shared by every store.
    const limit = Number(body?.limit);
    return this.suppliers.syncXnamai({
      limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 1000) : undefined,
    });
  }
}
