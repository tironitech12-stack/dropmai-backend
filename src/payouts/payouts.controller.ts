import { BadRequestException, Body, Controller, Get, HttpException, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { requireDatabase } from '../common/db';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { computeBalance, holdDays } from './balance';
import { SubaccountsService, type SubaccountInput } from './subaccounts.service';
import { isValidCpfOrCnpj, digitsOnly, maskDocument, maskPixKey, normalizePixKey, PIX_KEY_TYPES } from './documents';

type PayoutBody = { holderName?: string; document?: string; pixKeyType?: string; pixKey?: string };

@Controller('api/v1/payout-account')
@UseGuards(AuthGuard)
export class PayoutsController {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  constructor(private readonly prisma: PrismaService, private readonly subaccounts: SubaccountsService) {}

  /** Never returns the full document or key: only masked values. */
  @Get()
  async get(@Req() req: { user: SessionUser }) {
    if (!isDatabaseConfigured()) return { account: null, available: false };
    const row = await this.prisma.payoutAccount.findUnique({ where: { userId: req.user.id } });
    return { available: true, account: row ? this.view(row) : null };
  }

  @Put()
  async save(@Req() req: { user: SessionUser }, @Body() body: PayoutBody) {
    requireDatabase();
    const holderName = String(body?.holderName ?? '').trim().replace(/\s+/g, ' ');
    if (holderName.length < 3 || holderName.length > 120) {
      throw new BadRequestException('Informe o nome completo do titular');
    }
    const document = digitsOnly(body?.document);
    if (!isValidCpfOrCnpj(document)) throw new BadRequestException('CPF ou CNPJ inválido');
    const type = String(body?.pixKeyType ?? '');
    if (!(PIX_KEY_TYPES as readonly string[]).includes(type)) throw new BadRequestException('Tipo de chave Pix inválido');
    const key = normalizePixKey(type, body?.pixKey);
    if (!key) throw new BadRequestException('Chave Pix inválida para o tipo escolhido');
    // A CPF/CNPJ Pix key must belong to the account holder, otherwise payouts could go to a third party.
    if ((type === 'CPF' || type === 'CNPJ') && key !== document) {
      throw new BadRequestException('A chave Pix CPF/CNPJ deve ser a mesma do titular');
    }
    // asaasWalletId is deliberately not accepted from the client.
    const row = await this.prisma.payoutAccount.upsert({
      where: { userId: req.user.id },
      create: { userId: req.user.id, holderName, document, pixKeyType: type, pixKey: key },
      update: { holderName, document, pixKeyType: type, pixKey: key },
    });
    return { available: true, account: this.view(row) };
  }

  /** What the platform owes this seller for sales it collected itself (sales paid by split are not counted). */
  @Get('balance')
  async balance(@Req() req: { user: SessionUser }) {
    if (!isDatabaseConfigured()) return { available: false };
    const [sales, transfers] = await Promise.all([
      this.prisma.orderPayment.findMany({
        where: { status: 'RECEIVED', splitWalletId: null, order: { store: { members: { some: { userId: req.user.id, role: 'OWNER' } } } } },
        select: { amountCents: true, platformFeeCents: true, paidAt: true },
      }),
      this.prisma.payoutTransfer.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { amountCents: true, note: true, createdAt: true } }),
    ]);
    const total = await this.prisma.payoutTransfer.aggregate({ where: { userId: req.user.id }, _sum: { amountCents: true } });
    const balance = computeBalance(sales, total._sum.amountCents ?? 0);
    return { available: true, holdDays: holdDays(), ...balance, transfers };
  }

  /** Creates the Asaas subaccount that makes automatic split possible. Needs the payout data first. */
  @Post('subaccount')
  async createSubaccount(@Req() req: { user: SessionUser }, @Body() body: SubaccountInput) {
    requireDatabase();
    const now = Date.now();
    const prev = this.attempts.get(req.user.id);
    const bucket = prev && prev.until > now ? prev : { count: 0, until: now + 10 * 60_000 };
    if (bucket.count >= 4) throw new HttpException('Muitas tentativas. Aguarde alguns minutos.', 429);
    bucket.count += 1;
    this.attempts.set(req.user.id, bucket);
    return this.subaccounts.create(req.user, body ?? {});
  }

  private view(row: { holderName: string; document: string; pixKeyType: string; pixKey: string; asaasWalletId: string | null; subaccountStatus: string; updatedAt: Date }) {
    return {
      holderName: row.holderName,
      documentMasked: maskDocument(row.document),
      pixKeyType: row.pixKeyType,
      pixKeyMasked: maskPixKey(row.pixKeyType, row.pixKey),
      settlement: row.subaccountStatus === 'APPROVED' && row.asaasWalletId ? 'AUTOMATIC_SPLIT' : 'MANUAL',
      subaccountStatus: row.subaccountStatus,
      subaccountAvailable: this.subaccounts.enabled(),
      updatedAt: row.updatedAt,
    };
  }
}
