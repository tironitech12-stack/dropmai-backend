import { BadRequestException, Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { requireDatabase } from '../common/db';
import { isDatabaseConfigured, PrismaService } from '../prisma/prisma.service';
import { isValidCpfOrCnpj, digitsOnly, maskDocument, maskPixKey, normalizePixKey, PIX_KEY_TYPES } from './documents';

type PayoutBody = { holderName?: string; document?: string; pixKeyType?: string; pixKey?: string };

@Controller('api/v1/payout-account')
@UseGuards(AuthGuard)
export class PayoutsController {
  constructor(private readonly prisma: PrismaService) {}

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

  private view(row: { holderName: string; document: string; pixKeyType: string; pixKey: string; asaasWalletId: string | null; updatedAt: Date }) {
    return {
      holderName: row.holderName,
      documentMasked: maskDocument(row.document),
      pixKeyType: row.pixKeyType,
      pixKeyMasked: maskPixKey(row.pixKeyType, row.pixKey),
      settlement: row.asaasWalletId ? 'AUTOMATIC_SPLIT' : 'MANUAL',
      updatedAt: row.updatedAt,
    };
  }
}
