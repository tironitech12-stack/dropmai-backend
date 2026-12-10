import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpException,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { requireDatabase } from '../common/db';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { CreatePageDto, SubscribeDto, UpdatePageDto } from './content.dto';

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

@Controller('api/v1')
export class ContentController {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService) {}

  private async own(storeId: string, user: SessionUser) {
    const store = await this.stores.getById(storeId, user);
    if (!store) throw new NotFoundException('Loja não encontrada');
    return store;
  }

  // ───────── seller: institutional pages ─────────

  @Get('stores/:storeId/pages')
  @UseGuards(AuthGuard)
  async list(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string) {
    await this.own(storeId, req.user);
    if (!isDatabaseConfigured()) return { pages: [] };
    return { pages: await this.prisma.storePage.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' } }) };
  }

  @Post('stores/:storeId/pages')
  @UseGuards(AuthGuard)
  async create(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string, @Body() body: CreatePageDto) {
    await this.own(storeId, req.user);
    requireDatabase();
    const slug = body.slug || slugify(body.title);
    if (!slug) throw new BadRequestException('Título inválido');
    try {
      const page = await this.prisma.storePage.create({
        data: { storeId, slug, title: body.title, body: body.body, published: body.published ?? true },
      });
      return { page };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Já existe uma página com este endereço');
      }
      throw err;
    }
  }

  @Patch('stores/:storeId/pages/:pageId')
  @UseGuards(AuthGuard)
  async update(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Param('pageId') pageId: string,
    @Body() body: UpdatePageDto,
  ) {
    await this.own(storeId, req.user);
    requireDatabase();
    const current = await this.prisma.storePage.findFirst({ where: { id: pageId, storeId } });
    if (!current) throw new NotFoundException('Página não encontrada');
    try {
      const page = await this.prisma.storePage.update({
        where: { id: current.id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.slug !== undefined ? { slug: body.slug } : {}),
          ...(body.body !== undefined ? { body: body.body } : {}),
          ...(body.published !== undefined ? { published: body.published } : {}),
        },
      });
      return { page };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Já existe uma página com este endereço');
      }
      throw err;
    }
  }

  @Delete('stores/:storeId/pages/:pageId')
  @UseGuards(AuthGuard)
  async remove(@Req() req: { user: SessionUser }, @Param('storeId') storeId: string, @Param('pageId') pageId: string) {
    await this.own(storeId, req.user);
    requireDatabase();
    const removed = await this.prisma.storePage.deleteMany({ where: { id: pageId, storeId } });
    if (!removed.count) throw new NotFoundException('Página não encontrada');
    return { ok: true };
  }

  // ───────── public storefront ─────────

  @Get('public/stores/:slug/pages')
  async publicPages(@Param('slug') slug: string) {
    const store = await this.stores.getBySlug(slug);
    if (!store) throw new NotFoundException('Loja não encontrada');
    if (!isDatabaseConfigured()) return { pages: [] };
    const pages = await this.prisma.storePage.findMany({
      where: { storeId: store.id, published: true },
      orderBy: { createdAt: 'asc' },
      select: { slug: true, title: true },
    });
    return { pages };
  }

  @Get('public/stores/:slug/pages/:pageSlug')
  async publicPage(@Param('slug') slug: string, @Param('pageSlug') pageSlug: string) {
    const store = await this.stores.getBySlug(slug);
    if (!store || !isDatabaseConfigured()) throw new NotFoundException('Página não encontrada');
    const page = await this.prisma.storePage.findFirst({
      where: { storeId: store.id, slug: pageSlug, published: true },
      select: { slug: true, title: true, body: true, updatedAt: true },
    });
    if (!page) throw new NotFoundException('Página não encontrada');
    return { page };
  }

  /** Newsletter sign-up from the storefront (idempotent per store + e-mail). */
  @Post('public/stores/:slug/subscribers')
  async subscribe(@Param('slug') slug: string, @Body() body: SubscribeDto) {
    if (body.website) return { ok: true }; // honeypot: pretend success to bots
    const key = `${slug}:${body.email}`;
    const now = Date.now();
    const prev = this.attempts.get(key);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= 5) throw new HttpException('Aguarde antes de tentar novamente', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);

    requireDatabase();
    const store = await this.stores.getBySlug(slug);
    if (!store) throw new NotFoundException('Loja indisponível');
    await this.prisma.storeSubscriber.upsert({
      where: { storeId_email: { storeId: store.id, email: body.email } },
      create: { storeId: store.id, email: body.email },
      update: {},
    });
    return { ok: true, message: 'Inscrição confirmada. Obrigado!' };
  }
}
