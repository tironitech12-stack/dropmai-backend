import { BadRequestException, Body, ConflictException, Controller, Get, Headers, HttpException, NotFoundException, Param, Post, UnauthorizedException } from '@nestjs/common';
import { hashPassword, isValidEmail, normalizeEmail, verifyPassword } from '../auth/auth.util';
import { PrismaService } from '../prisma/prisma.service';
import { bearer, signCustomerToken, verifyCustomerToken } from './customer-token';

type Credentials = { name?: string; email?: string; password?: string; phone?: string };

// Same hash for unknown e-mails so the response time does not reveal which accounts exist.
const DUMMY_HASH = hashPassword('dropmai-dummy-password');

/** Buyer accounts that live inside a single store; unrelated to the seller's login. */
@Controller('api/v1/public/stores/:slug/customer')
export class StorefrontCustomersController {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  constructor(private readonly prisma: PrismaService) {}

  private throttle(key: string, max: number) {
    const now = Date.now();
    const prev = this.attempts.get(key);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= max) throw new HttpException('Muitas tentativas. Aguarde alguns minutos.', 429);
    bucket.count += 1;
    this.attempts.set(key, bucket);
  }

  private async store(slug: string) {
    const store = await this.prisma.store.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!store || store.status !== 'ACTIVE') throw new NotFoundException('Loja indisponível');
    return store;
  }

  private async me(slug: string, auth: string | undefined) {
    const claims = verifyCustomerToken(bearer(auth));
    if (!claims) throw new UnauthorizedException('Faça login para continuar');
    const store = await this.store(slug);
    if (claims.sid !== store.id) throw new UnauthorizedException('Faça login para continuar');
    const customer = await this.prisma.storeCustomer.findFirst({ where: { id: claims.cid, storeId: store.id } });
    if (!customer) throw new UnauthorizedException('Faça login para continuar');
    return customer;
  }

  private view(c: { id: string; name: string; email: string; phone: string | null }) {
    return { id: c.id, name: c.name, email: c.email, phone: c.phone };
  }

  @Post('register')
  async register(@Param('slug') slug: string, @Body() body: Credentials) {
    this.throttle(`reg:${slug}`, 20);
    const name = String(body?.name ?? '').trim();
    const email = normalizeEmail(body?.email);
    const password = String(body?.password ?? '');
    const phone = String(body?.phone ?? '').trim();
    if (name.length < 2 || name.length > 120 || !isValidEmail(email) || password.length < 8 || password.length > 200 || phone.length > 30)
      throw new BadRequestException('Confira nome, e-mail e senha (mínimo de 8 caracteres)');
    const store = await this.store(slug);
    const exists = await this.prisma.storeCustomer.findUnique({ where: { storeId_email: { storeId: store.id, email } } });
    if (exists) throw new ConflictException('Este e-mail já tem cadastro nesta loja. Faça login.');
    const customer = await this.prisma.storeCustomer.create({
      data: { storeId: store.id, email, name, phone: phone || null, passwordHash: hashPassword(password) },
    });
    return { token: signCustomerToken({ cid: customer.id, sid: store.id }), customer: this.view(customer) };
  }

  @Post('login')
  async login(@Param('slug') slug: string, @Body() body: Credentials) {
    const email = normalizeEmail(body?.email);
    const password = String(body?.password ?? '');
    this.throttle(`login:${slug}:${email}`, 8);
    const store = await this.store(slug);
    const customer = email && password.length <= 200
      ? await this.prisma.storeCustomer.findUnique({ where: { storeId_email: { storeId: store.id, email } } })
      : null;
    const ok = verifyPassword(password, customer?.passwordHash ?? DUMMY_HASH);
    if (!customer || !ok) throw new UnauthorizedException('E-mail ou senha incorretos');
    return { token: signCustomerToken({ cid: customer.id, sid: store.id }), customer: this.view(customer) };
  }

  @Get('me')
  async profile(@Param('slug') slug: string, @Headers('authorization') auth?: string) {
    return { customer: this.view(await this.me(slug, auth)) };
  }

  @Get('orders')
  async orders(@Param('slug') slug: string, @Headers('authorization') auth?: string) {
    const customer = await this.me(slug, auth);
    const orders = await this.prisma.order.findMany({
      where: { storeId: customer.storeId, customerId: customer.id },
      orderBy: { placedAt: 'desc' }, take: 50,
      include: { items: { select: { title: true, quantity: true, unitPrice: true } } },
    });
    return { orders: orders.map((o) => ({
      id: o.id, status: o.status, placedAt: o.placedAt, total: Number(o.total),
      items: o.items.map((i) => ({ title: i.title, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })),
    })) };
  }
}
