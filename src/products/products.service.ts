import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BillingService } from '../billing/billing.service';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import type { SupplierProduct } from '../suppliers/types';
import type { EditListingDto, ImportProductDto, ListProductsQuery } from './products.dto';
import { resolvePricing } from './pricing';

export type ListingRow = {
  id: string;
  storeProductId: string | null;
  externalId: string;
  sku: string | null;
  title: string;
  supplierTitle: string;
  description: string | null;
  supplierDescription: string | null;
  imageUrl: string | null;
  supplierImageUrl: string | null;
  costPrice: number;
  stock: number;
  sellPrice: number;
  markupPercent: number | null;
  profit: number;
  belowCost: boolean;
  categoryName: string | null;
  active: boolean;
  supplierActive: boolean;
  publishedOnSite: boolean;
  customized: { title: boolean; description: boolean; image: boolean };
};

type MemoryListing = {
  id: string;
  storeId: string;
  externalId: string;
  titleOverride: string | null;
  descriptionOverride: string | null;
  imageUrlOverride: string | null;
  sellPrice: number;
  markupPercent: number | null;
  publishedOnSite: boolean;
  active: boolean;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function proxyImageUrl(externalId: string, sku?: string | null) {
  const api = (process.env.PUBLIC_API_URL?.trim() || 'https://dropmai-backend.onrender.com').replace(/\/$/, '');
  const qs = sku ? `?sku=${encodeURIComponent(sku)}` : '';
  return `${api}/api/v1/suppliers/xnamai/products/${encodeURIComponent(externalId)}/image${qs}`;
}

@Injectable()
export class ProductsService {
  /** In-memory listings when DATABASE_URL is missing (local demo only). */
  private readonly memory = new Map<string, MemoryListing[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly suppliers: SuppliersService,
    private readonly billing: BillingService,
  ) {}

  // ───────────────────────── listing ─────────────────────────

  async listForStore(storeId: string, query: ListProductsQuery) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const status = query.status ?? 'all';
    const q = (query.q ?? '').trim();

    if (!isDatabaseConfigured()) return this.listMemory(storeId, { page, pageSize, status, q });

    const where: Prisma.StoreProductWhereInput = { storeId };
    if (status === 'published') Object.assign(where, { publishedOnSite: true, active: true });
    if (status === 'draft') Object.assign(where, { publishedOnSite: false, active: true });
    if (status === 'inactive') where.active = false;
    if (q) {
      where.OR = [
        { titleOverride: { contains: q, mode: 'insensitive' } },
        { product: { title: { contains: q, mode: 'insensitive' } } },
        { product: { sku: { contains: q, mode: 'insensitive' } } },
        { product: { externalId: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, rows, published, draft, inactive] = await Promise.all([
      this.prisma.storeProduct.count({ where }),
      this.prisma.storeProduct.findMany({
        where,
        include: { product: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.storeProduct.count({ where: { storeId, publishedOnSite: true, active: true } }),
      this.prisma.storeProduct.count({ where: { storeId, publishedOnSite: false, active: true } }),
      this.prisma.storeProduct.count({ where: { storeId, active: false } }),
    ]);

    return {
      storeId,
      mode: 'database' as const,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      summary: { total: published + draft + inactive, published, draft, inactive },
      products: rows.map((row) => this.toRow(row)),
    };
  }

  private toRow(
    listing: Prisma.StoreProductGetPayload<{ include: { product: true } }>,
  ): ListingRow {
    const p = listing.product;
    const cost = Number(p.costPrice);
    const sell = Number(listing.sellPrice);
    const supplierImage = p.imageUrls?.[0] || proxyImageUrl(p.externalId, p.sku);
    return {
      id: p.id,
      storeProductId: listing.id,
      externalId: p.externalId,
      sku: p.sku,
      title: listing.titleOverride || p.title,
      supplierTitle: p.title,
      description: listing.descriptionOverride ?? p.description,
      supplierDescription: p.description,
      imageUrl: listing.imageUrlOverride || supplierImage,
      supplierImageUrl: supplierImage,
      costPrice: cost,
      stock: Number(p.stock),
      sellPrice: sell,
      markupPercent: listing.markupPercent != null ? Number(listing.markupPercent) : null,
      profit: round2(sell - cost),
      belowCost: cost > 0 && sell < cost,
      categoryName: p.categoryName,
      active: listing.active,
      supplierActive: p.active,
      publishedOnSite: listing.publishedOnSite,
      customized: {
        title: !!listing.titleOverride,
        description: listing.descriptionOverride != null,
        image: !!listing.imageUrlOverride,
      },
    };
  }

  // ───────────────────────── import ─────────────────────────

  /** A plan limit must not block changing something that is already connected. */
  async assertCanImport(userId: string, storeId: string, dto: ImportProductDto) {
    if (!isDatabaseConfigured()) return;
    const externalId = dto.externalId || '';
    const existing = await this.prisma.storeProduct.findFirst({
      where: {
        storeId,
        product: externalId
          ? { externalId, supplier: { code: 'xnamai' } }
          : { id: dto.productId || '' },
      },
      select: { id: true },
    });
    if (existing) return;
    await this.billing.assertCanConnectProduct(userId);
  }

  async importProduct(storeId: string, dto: ImportProductDto) {
    const externalId = (dto.externalId || dto.productId || '').trim();
    if (!externalId) throw new BadRequestException('externalId ou productId obrigatório');

    if (!isDatabaseConfigured()) return this.importMemory(storeId, externalId, dto);

    const supplier = await this.prisma.supplier.upsert({
      where: { code: 'xnamai' },
      create: { code: 'xnamai', name: 'Xnamai', active: true },
      update: { active: true },
    });

    // Resolve the shared supplier product. It is only ever *created* here (from the
    // supplier's own data) and never updated: one store must not alter what others see.
    let product = await this.prisma.product.findUnique({
      where: { supplierId_externalId: { supplierId: supplier.id, externalId } },
    });
    if (!product && dto.productId && !dto.externalId) {
      product = await this.prisma.product.findFirst({ where: { id: dto.productId, supplierId: supplier.id } });
    }
    if (!product) {
      const source = await this.suppliers.findImportProduct(externalId);
      if (!source) throw new NotFoundException('Produto não encontrado no fornecedor');
      product = await this.prisma.product.upsert({
        where: { supplierId_externalId: { supplierId: supplier.id, externalId } },
        update: {},
        create: this.createFromSupplier(supplier.id, source),
      });
    }
    if (!product.active) throw new BadRequestException('Produto indisponível no fornecedor');

    const pricing = resolvePricing(
      dto,
      Number(product.costPrice),
      product.minimumPrice != null ? Number(product.minimumPrice) : null,
    );

    const data = {
      sellPrice: new Prisma.Decimal(pricing.sellPrice),
      markupPercent: pricing.markupPercent != null ? new Prisma.Decimal(pricing.markupPercent) : null,
    };
    const listing = await this.prisma.storeProduct.upsert({
      where: { storeId_productId: { storeId, productId: product.id } },
      create: { storeId, productId: product.id, ...data, publishedOnSite: dto.publishedOnSite ?? true },
      update: { ...data, ...(dto.publishedOnSite !== undefined ? { publishedOnSite: dto.publishedOnSite } : {}), active: true },
    });

    const cost = Number(product.costPrice);
    return {
      ok: true,
      mode: 'database' as const,
      priceMode: pricing.priceMode,
      listing: {
        id: listing.id,
        storeId: listing.storeId,
        productId: listing.productId,
        sellPrice: Number(listing.sellPrice),
        markupPercent: listing.markupPercent != null ? Number(listing.markupPercent) : null,
        publishedOnSite: listing.publishedOnSite,
        title: listing.titleOverride || product.title,
        costPrice: cost,
        profit: round2(pricing.sellPrice - cost),
      },
    };
  }

  private createFromSupplier(supplierId: string, source: SupplierProduct): Prisma.ProductUncheckedCreateInput {
    return {
      supplierId,
      externalId: source.externalId,
      sku: source.sku ?? null,
      title: source.title,
      description: source.description ?? null,
      categoryExternalId: source.categoryExternalId ?? null,
      categoryName: source.categoryName ?? null,
      unit: source.unit ?? null,
      costPrice: new Prisma.Decimal(source.costPrice),
      minimumPrice: source.minimumPrice != null ? new Prisma.Decimal(source.minimumPrice) : null,
      stock: new Prisma.Decimal(source.stock),
      ncm: source.ncm ?? null,
      imageUrls: source.imageUrls ?? [],
      imageHashes: source.imageHashes ?? [],
      active: source.active,
    };
  }

  // ───────────────────────── edit / remove ─────────────────────────

  async editListing(storeId: string, listingId: string, dto: EditListingDto) {
    if (!isDatabaseConfigured()) return this.editMemory(storeId, listingId, dto);

    const listing = await this.prisma.storeProduct.findFirst({
      where: { id: listingId, storeId },
      include: { product: true },
    });
    if (!listing) throw new NotFoundException('Produto não encontrado nesta loja');

    const data: Prisma.StoreProductUpdateInput = {};
    if (dto.title !== undefined) data.titleOverride = dto.title?.trim() ? dto.title.trim() : null;
    if (dto.description !== undefined) data.descriptionOverride = dto.description === null ? null : dto.description.trim();
    if (dto.imageUrl !== undefined) data.imageUrlOverride = dto.imageUrl ? dto.imageUrl.trim() : null;
    if (dto.publishedOnSite !== undefined) data.publishedOnSite = dto.publishedOnSite;
    if (dto.active !== undefined) data.active = dto.active;

    if (dto.sellPrice !== undefined || dto.markupPercent !== undefined || dto.priceMode !== undefined) {
      const pricing = resolvePricing(
        dto,
        Number(listing.product.costPrice),
        listing.product.minimumPrice != null ? Number(listing.product.minimumPrice) : null,
      );
      data.sellPrice = new Prisma.Decimal(pricing.sellPrice);
      data.markupPercent = pricing.markupPercent != null ? new Prisma.Decimal(pricing.markupPercent) : null;
    }

    const updated = await this.prisma.storeProduct.update({
      where: { id: listing.id },
      data,
      include: { product: true },
    });
    return { ok: true, listing: this.toRow(updated) };
  }

  /** Removes the listing from this store only; the shared supplier product is untouched. */
  async removeListing(storeId: string, listingId: string) {
    if (!isDatabaseConfigured()) {
      const list = this.memory.get(storeId) ?? [];
      const next = list.filter((l) => l.id !== listingId);
      if (next.length === list.length) throw new NotFoundException('Produto não encontrado nesta loja');
      this.memory.set(storeId, next);
      return { ok: true };
    }
    const removed = await this.prisma.storeProduct.deleteMany({ where: { id: listingId, storeId } });
    if (!removed.count) throw new NotFoundException('Produto não encontrado nesta loja');
    return { ok: true };
  }

  // ───────────────────────── public storefront ─────────────────────────

  async publicProducts(storeId: string) {
    if (!isDatabaseConfigured()) {
      const imported = this.memory.get(storeId) ?? [];
      const catalog = new Map(this.suppliers.getMemoryCatalog().map((p) => [p.externalId, p]));
      return imported
        .filter((l) => l.publishedOnSite && l.active && catalog.get(l.externalId)?.active !== false)
        .map((l) => {
          const p = catalog.get(l.externalId);
          return {
            id: l.id,
            title: l.titleOverride || p?.title || l.externalId,
            description: l.descriptionOverride ?? p?.description ?? null,
            imageUrl: l.imageUrlOverride || p?.imageUrls?.[0] || proxyImageUrl(l.externalId, p?.sku),
            sku: p?.sku ?? l.externalId,
            sellPrice: l.sellPrice,
            stock: Number(p?.stock ?? 0),
          };
        });
    }

    const listings = await this.prisma.storeProduct.findMany({
      where: { storeId, publishedOnSite: true, active: true, product: { active: true } },
      include: { product: true },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return listings.map((l) => ({
      id: l.id,
      title: l.titleOverride || l.product.title,
      description: l.descriptionOverride ?? l.product.description,
      imageUrl: l.imageUrlOverride || l.product.imageUrls?.[0] || proxyImageUrl(l.product.externalId, l.product.sku),
      sku: l.product.sku ?? l.product.externalId,
      sellPrice: Number(l.sellPrice),
      stock: Number(l.product.stock),
    }));
  }

  // ───────────────────────── memory mode (no DATABASE_URL) ─────────────────────────

  private memoryRow(l: MemoryListing, p: SupplierProduct | undefined): ListingRow {
    const cost = Number(p?.costPrice ?? 0);
    const supplierImage = p?.imageUrls?.[0] || proxyImageUrl(l.externalId, p?.sku);
    return {
      id: l.externalId,
      storeProductId: l.id,
      externalId: l.externalId,
      sku: p?.sku ?? null,
      title: l.titleOverride || p?.title || l.externalId,
      supplierTitle: p?.title ?? l.externalId,
      description: l.descriptionOverride ?? p?.description ?? null,
      supplierDescription: p?.description ?? null,
      imageUrl: l.imageUrlOverride || supplierImage,
      supplierImageUrl: supplierImage,
      costPrice: cost,
      stock: Number(p?.stock ?? 0),
      sellPrice: l.sellPrice,
      markupPercent: l.markupPercent,
      profit: round2(l.sellPrice - cost),
      belowCost: cost > 0 && l.sellPrice < cost,
      categoryName: p?.categoryName ?? null,
      active: l.active,
      supplierActive: p?.active ?? false,
      publishedOnSite: l.publishedOnSite,
      customized: { title: !!l.titleOverride, description: l.descriptionOverride != null, image: !!l.imageUrlOverride },
    };
  }

  private listMemory(
    storeId: string,
    opts: { page: number; pageSize: number; status: string; q: string },
  ) {
    const catalog = new Map(this.suppliers.getMemoryCatalog().map((p) => [p.externalId, p]));
    const all = (this.memory.get(storeId) ?? []).map((l) => this.memoryRow(l, catalog.get(l.externalId)));
    const needle = opts.q.toLowerCase();
    const filtered = all.filter((r) => {
      if (opts.status === 'published' && !(r.publishedOnSite && r.active)) return false;
      if (opts.status === 'draft' && !(!r.publishedOnSite && r.active)) return false;
      if (opts.status === 'inactive' && r.active) return false;
      return !needle || `${r.title} ${r.sku ?? ''} ${r.externalId}`.toLowerCase().includes(needle);
    });
    const start = (opts.page - 1) * opts.pageSize;
    return {
      storeId,
      mode: 'memory' as const,
      page: opts.page,
      pageSize: opts.pageSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / opts.pageSize)),
      summary: {
        total: all.length,
        published: all.filter((r) => r.publishedOnSite && r.active).length,
        draft: all.filter((r) => !r.publishedOnSite && r.active).length,
        inactive: all.filter((r) => !r.active).length,
      },
      products: filtered.slice(start, start + opts.pageSize),
    };
  }

  private async importMemory(storeId: string, externalId: string, dto: ImportProductDto) {
    const source = await this.suppliers.findImportProduct(externalId);
    if (!source) throw new NotFoundException('Produto não encontrado no fornecedor');
    const pricing = resolvePricing(dto, source.costPrice, source.minimumPrice ?? null);
    const list = this.memory.get(storeId) ?? [];
    const existing = list.find((l) => l.externalId === externalId);
    const listing: MemoryListing = existing ?? {
      id: `spl-${storeId}-${externalId}`,
      storeId,
      externalId,
      titleOverride: null,
      descriptionOverride: null,
      imageUrlOverride: null,
      sellPrice: pricing.sellPrice,
      markupPercent: pricing.markupPercent,
      publishedOnSite: true,
      active: true,
    };
    listing.sellPrice = pricing.sellPrice;
    listing.markupPercent = pricing.markupPercent;
    listing.active = true;
    if (dto.publishedOnSite !== undefined) listing.publishedOnSite = dto.publishedOnSite;
    if (!existing) list.unshift(listing);
    this.memory.set(storeId, list);
    return {
      ok: true,
      mode: 'memory' as const,
      priceMode: pricing.priceMode,
      listing: {
        id: listing.id,
        storeId,
        productId: externalId,
        sellPrice: listing.sellPrice,
        markupPercent: listing.markupPercent,
        publishedOnSite: listing.publishedOnSite,
        title: source.title,
        costPrice: source.costPrice,
        profit: round2(pricing.sellPrice - source.costPrice),
      },
      message: 'Importado em memória (sem PostgreSQL). Com DATABASE_URL a listagem persiste no banco.',
    };
  }

  private async editMemory(storeId: string, listingId: string, dto: EditListingDto) {
    const l = (this.memory.get(storeId) ?? []).find((item) => item.id === listingId);
    if (!l) throw new NotFoundException('Produto não encontrado nesta loja');
    const source = this.suppliers.getMemoryCatalog().find((p) => p.externalId === l.externalId);
    if (dto.title !== undefined) l.titleOverride = dto.title?.trim() || null;
    if (dto.description !== undefined) l.descriptionOverride = dto.description === null ? null : dto.description.trim();
    if (dto.imageUrl !== undefined) l.imageUrlOverride = dto.imageUrl?.trim() || null;
    if (dto.publishedOnSite !== undefined) l.publishedOnSite = dto.publishedOnSite;
    if (dto.active !== undefined) l.active = dto.active;
    if (dto.sellPrice !== undefined || dto.markupPercent !== undefined || dto.priceMode !== undefined) {
      const pricing = resolvePricing(dto, source?.costPrice ?? 0, source?.minimumPrice ?? null);
      l.sellPrice = pricing.sellPrice;
      l.markupPercent = pricing.markupPercent;
    }
    return { ok: true, listing: this.memoryRow(l, source) };
  }
}
