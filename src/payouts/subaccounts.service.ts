import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const ALLOWED_BASES = ['https://api.asaas.com/v3', 'https://api-sandbox.asaas.com/v3', 'https://sandbox.asaas.com/api/v3'];
const COMPANY_TYPES = ['MEI', 'LIMITED', 'INDIVIDUAL', 'ASSOCIATION'] as const;

export type SubaccountInput = {
  mobilePhone?: unknown; incomeValue?: unknown; postalCode?: unknown; address?: unknown; addressNumber?: unknown;
  complement?: unknown; province?: unknown; birthDate?: unknown; companyType?: unknown;
};

const text = (value: unknown, min: number, max: number, label: string) => {
  const out = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (out.length < min || out.length > max) throw new BadRequestException(`${label} inválido`);
  return out;
};

/**
 * Creates the seller's Asaas subaccount (needed for automatic split). Off unless
 * SUBACCOUNTS_ENABLED=true. The subaccount API key Asaas returns is deliberately
 * never stored: we only need the wallet id, and a stored key would be a liability.
 */
@Injectable()
export class SubaccountsService {
  constructor(private readonly prisma: PrismaService) {}

  enabled(): boolean {
    const base = process.env.ASAAS_BASE_URL?.replace(/\/$/, '') ?? '';
    return process.env.SUBACCOUNTS_ENABLED === 'true' && !!process.env.ASAAS_API_KEY?.trim() && ALLOWED_BASES.includes(base);
  }

  async create(user: { id: string; email: string }, input: SubaccountInput) {
    if (!this.enabled()) throw new ServiceUnavailableException('Recebimento automático indisponível no momento');
    const payout = await this.prisma.payoutAccount.findUnique({ where: { userId: user.id } });
    if (!payout) throw new BadRequestException('Cadastre primeiro os dados de recebimento');
    if (payout.asaasAccountId) throw new ConflictException('Sua conta de recebimento automático já foi criada');

    const isCnpj = payout.document.length === 14;
    const phone = String(input.mobilePhone ?? '').replace(/\D/g, '');
    if (phone.length < 10 || phone.length > 11) throw new BadRequestException('Celular inválido');
    const postalCode = String(input.postalCode ?? '').replace(/\D/g, '');
    if (postalCode.length !== 8) throw new BadRequestException('CEP inválido');
    const income = Number(input.incomeValue);
    if (!Number.isFinite(income) || income <= 0 || income > 100_000_000) throw new BadRequestException('Faturamento ou renda mensal inválido');

    const body: Record<string, unknown> = {
      name: payout.holderName, email: user.email, cpfCnpj: payout.document, mobilePhone: phone,
      incomeValue: Number(income.toFixed(2)), postalCode,
      address: text(input.address, 3, 120, 'Endereço'), addressNumber: text(input.addressNumber, 1, 20, 'Número'),
      province: text(input.province, 2, 80, 'Bairro'),
    };
    const complement = String(input.complement ?? '').trim();
    if (complement) body.complement = complement.slice(0, 60);
    if (isCnpj) {
      const type = String(input.companyType ?? '');
      if (!(COMPANY_TYPES as readonly string[]).includes(type)) throw new BadRequestException('Tipo de empresa inválido');
      body.companyType = type;
    } else {
      const birth = String(input.birthDate ?? '');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(birth) ? new Date(`${birth}T00:00:00Z`) : null;
      const eighteen = new Date(); eighteen.setUTCFullYear(eighteen.getUTCFullYear() - 18);
      if (!date || Number.isNaN(date.getTime()) || date > eighteen) throw new BadRequestException('Data de nascimento inválida (mínimo 18 anos)');
      body.birthDate = birth;
    }

    // Claim the slot before calling Asaas so two clicks cannot create two accounts.
    const claimed = await this.prisma.payoutAccount.updateMany({
      where: { userId: user.id, asaasAccountId: null, subaccountStatus: 'NONE' },
      data: { subaccountStatus: 'PENDING' },
    });
    if (claimed.count !== 1) throw new ConflictException('Criação já em andamento');

    let json: { id?: string; walletId?: string; errors?: { description?: string }[] };
    try {
      const res = await fetch(`${process.env.ASAAS_BASE_URL!.replace(/\/$/, '')}/accounts`, {
        method: 'POST',
        headers: { access_token: process.env.ASAAS_API_KEY!.trim(), 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Dropmai/1.0' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
      });
      json = (await res.json().catch(() => ({}))) as typeof json;
      if (!res.ok || !json.id || !json.walletId) {
        await this.release(user.id);
        const detail = Array.isArray(json.errors) ? json.errors.map((e) => e.description).filter(Boolean).join('; ').slice(0, 200) : '';
        if (res.status === 400 || res.status === 422) throw new BadRequestException(detail || 'O gateway recusou os dados informados');
        throw new ServiceUnavailableException('Não foi possível criar a conta de recebimento agora');
      }
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException) throw error;
      await this.release(user.id);
      throw new ServiceUnavailableException('Gateway de pagamento indisponível. Tente novamente.');
    }

    await this.prisma.payoutAccount.update({
      where: { userId: user.id },
      data: { asaasAccountId: json.id, asaasWalletId: json.walletId, subaccountStatus: 'PENDING' },
    });
    return { subaccountStatus: 'PENDING' as const };
  }

  private release(userId: string) {
    return this.prisma.payoutAccount.updateMany({ where: { userId, asaasAccountId: null }, data: { subaccountStatus: 'NONE' } });
  }
}
