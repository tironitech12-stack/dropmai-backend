import { BadRequestException, Controller, Delete, Get, HttpException, NotFoundException, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';
import { detectImageMime } from './image-type';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_IMAGES_PER_STORE = 60;

@Controller('api/v1')
export class ImagesController {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService) {}

  /** Raw image bytes in the body (Content-Type image/*); returns the public URL path. */
  @Post('stores/:storeId/images')
  @UseGuards(AuthGuard)
  async upload(@Param('storeId') storeId: string, @Req() req: { user: SessionUser; body: unknown }) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const now = Date.now();
    const key = `${req.user.id}`;
    const prev = this.attempts.get(key);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= 30) throw new HttpException('Muitos envios. Aguarde alguns minutos.', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);

    const data = req.body;
    if (!Buffer.isBuffer(data) || data.length === 0) throw new BadRequestException('Envie um arquivo de imagem (PNG, JPG, WEBP ou GIF)');
    if (data.length > MAX_IMAGE_BYTES) throw new BadRequestException('Imagem acima de 3 MB. Reduza o tamanho e tente de novo.');
    const mime = detectImageMime(data);
    if (!mime) throw new BadRequestException('Formato não aceito. Use PNG, JPG, WEBP ou GIF.');
    if ((await this.prisma.storeImage.count({ where: { storeId } })) >= MAX_IMAGES_PER_STORE)
      throw new BadRequestException(`Limite de ${MAX_IMAGES_PER_STORE} fotos por loja atingido.`);
    const image = await this.prisma.storeImage.create({ data: { storeId, mime, size: data.length, data: new Uint8Array(data) }, select: { id: true } });
    return { id: image.id, url: `/api/v1/public/images/${image.id}` };
  }

  /** "Minhas fotos": what this store has already uploaded, newest first (without the bytes). */
  @Get('stores/:storeId/images')
  @UseGuards(AuthGuard)
  async list(@Param('storeId') storeId: string, @Req() req: { user: SessionUser }) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const images = await this.prisma.storeImage.findMany({
      where: { storeId }, select: { id: true, size: true, createdAt: true }, orderBy: { createdAt: 'desc' },
    });
    return { max: MAX_IMAGES_PER_STORE, images: images.map((i) => ({ ...i, url: `/api/v1/public/images/${i.id}` })) };
  }

  @Delete('stores/:storeId/images/:id')
  @UseGuards(AuthGuard)
  async remove(@Param('storeId') storeId: string, @Param('id') id: string, @Req() req: { user: SessionUser }) {
    if (!(await this.stores.getById(storeId, req.user))) throw new NotFoundException('Loja não encontrada');
    const removed = await this.prisma.storeImage.deleteMany({ where: { id, storeId } });
    if (!removed.count) throw new NotFoundException('Imagem não encontrada');
    return { ok: true };
  }

  @Get('public/images/:id')
  async serve(@Param('id') id: string, @Res() res: Response) {
    if (!/^[a-z0-9]{10,40}$/.test(id)) throw new NotFoundException('Imagem não encontrada');
    const image = await this.prisma.storeImage.findUnique({ where: { id }, select: { mime: true, data: true } });
    if (!image) throw new NotFoundException('Imagem não encontrada');
    res.set({
      'Content-Type': image.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.send(Buffer.from(image.data));
  }
}
