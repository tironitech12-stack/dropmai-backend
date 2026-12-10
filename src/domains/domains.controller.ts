import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { resolveTxt } from 'dns/promises';
import { domainToASCII } from 'url';
import { AuthGuard } from '../auth/auth.guard';
import type { SessionUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { StoresService } from '../stores/stores.service';

type Hosting = {
  apexName: string;
  verified: boolean;
  verification?: { type: string; domain: string; value: string }[];
};
type Config = {
  misconfigured: boolean;
  recommendedIPv4?: { rank: number; value: string[] }[];
  recommendedCNAME?: { rank: number; value: string }[];
};

class HostingError extends ServiceUnavailableException {
  constructor(readonly upstreamStatus: number) {
    super('Não foi possível configurar a hospedagem. Contate o suporte.');
  }
}

function normalize(input: string) {
  const domain = domainToASCII(input.trim().toLowerCase().replace(/\.$/, ''));
  if (
    domain.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ||
    /(^|\.)(dropmai\.com\.br|vercel\.app)$/.test(domain)
  )
    throw new BadRequestException(
      'Informe apenas o domínio, sem https ou caminho.',
    );
  return domain;
}

@Controller('api/v1')
export class DomainsController {
  constructor(
    private readonly stores: StoresService,
    private readonly prisma: PrismaService,
  ) {}

  private async authorize(storeId: string, user: SessionUser) {
    if (!(await this.stores.getById(storeId, user)))
      throw new NotFoundException('Loja não encontrada');
  }

  private async hosting<T>(
    path: string,
    method = 'GET',
    body?: unknown,
  ): Promise<T> {
    const token = process.env.VERCEL_API_TOKEN || process.env.VERCEL_TOKEN;
    if (!token || !process.env.VERCEL_PROJECT_ID)
      throw new ServiceUnavailableException(
        'Conexão de domínios indisponível. Contate o suporte.',
      );
    const url = new URL(path, 'https://api.vercel.com');
    if (process.env.VERCEL_TEAM_ID)
      url.searchParams.set('teamId', process.env.VERCEL_TEAM_ID);
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new HostingError(response.status);
    return response.json() as Promise<T>;
  }

  @Get('stores/:storeId/domains')
  @UseGuards(AuthGuard)
  async list(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
  ) {
    await this.authorize(storeId, req.user);
    return {
      domains: await this.prisma.customDomain.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
      }),
    };
  }

  @Post('stores/:storeId/domains')
  @UseGuards(AuthGuard)
  async attach(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Body() body: { domain?: string },
  ) {
    await this.authorize(storeId, req.user);
    const domain = normalize(
      typeof body.domain === 'string' ? body.domain : '',
    );
    const existing = await this.prisma.customDomain.findUnique({
      where: { domain },
    });
    if (existing && existing.storeId !== storeId)
      throw new ConflictException('Domínio já vinculado a outra loja');
    try {
      const row =
        existing ||
        (await this.prisma.customDomain.create({
          data: {
            storeId,
            domain,
            verificationToken: randomBytes(32).toString('hex'),
          },
        }));
      return { domain: row };
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new ConflictException('Domínio já vinculado');
      throw error;
    }
  }

  @Post('stores/:storeId/domains/:domainId/verify')
  @UseGuards(AuthGuard)
  async verify(
    @Req() req: { user: SessionUser },
    @Param('storeId') storeId: string,
    @Param('domainId') domainId: string,
  ) {
    await this.authorize(storeId, req.user);
    const row = await this.prisma.customDomain.findFirst({
      where: { id: domainId, storeId },
    });
    if (!row) throw new NotFoundException('Domínio não encontrado');
    const proof = {
      type: 'TXT',
      name: `_dropmai.${row.domain}`,
      value: `dropmai-site-verification=${row.verificationToken}`,
    };
    const txt: string[][] = await resolveTxt(proof.name).catch(
      (): string[][] => [],
    );
    if (
      !row.verificationToken ||
      !txt.some((parts) => parts.join('') === proof.value)
    )
      return {
        domain: row,
        records: [proof],
        message: 'Adicione o TXT na GoDaddy e aguarde a propagação.',
      };
    const project = encodeURIComponent(process.env.VERCEL_PROJECT_ID || '');
    const path = `/v9/projects/${project}/domains/${encodeURIComponent(row.domain)}`;
    let hosting: Hosting;
    try {
      hosting = await this.hosting<Hosting>(path);
    } catch (error) {
      if (!(error instanceof HostingError) || error.upstreamStatus !== 404)
        throw error;
      hosting = await this.hosting<Hosting>(
        `/v10/projects/${project}/domains`,
        'POST',
        { name: row.domain },
      );
    }
    if (!hosting.verified) {
      try {
        hosting = await this.hosting<Hosting>(`${path}/verify`, 'POST');
      } catch (error) {
        if (!(error instanceof HostingError) || error.upstreamStatus !== 400)
          throw error;
      }
    }
    const config = await this.hosting<Config>(
      `/v6/domains/${encodeURIComponent(row.domain)}/config?projectIdOrName=${project}`,
    );
    const records = [
      proof,
      ...(hosting.verification || []).map((item) => ({
        type: item.type,
        name: item.domain,
        value: item.value,
      })),
    ];
    if (row.domain === hosting.apexName) {
      for (const value of config.recommendedIPv4?.find(
        (item) => item.rank === 1,
      )?.value || [])
        records.push({ type: 'A', name: row.domain, value });
    } else {
      const value = config.recommendedCNAME?.find(
        (item) => item.rank === 1,
      )?.value;
      if (value) records.push({ type: 'CNAME', name: row.domain, value });
    }
    const ready = hosting.verified && config.misconfigured === false;
    const domain = await this.prisma.customDomain.update({
      where: { id: row.id },
      data: {
        verificationStatus: ready ? 'VERIFIED' : 'PENDING',
        verifiedAt: ready ? new Date() : null,
      },
    });
    return {
      domain,
      records,
      message: ready
        ? 'Domínio conectado. Aguarde a emissão do HTTPS.'
        : 'Configure os registros na GoDaddy e verifique novamente.',
    };
  }

  @Get('public/domains/lookup')
  async lookup(@Query('host') hostQuery = '') {
    const row = await this.prisma.customDomain.findFirst({
      where: { domain: normalize(hostQuery), verificationStatus: 'VERIFIED',
        store: { status: 'ACTIVE', members: { some: { role: 'OWNER', user: {
          billingSubscriptions: { some: { status: { in: ['ACTIVE', 'TRIAL'] }, currentPeriodEnd: { gt: new Date() } } },
        } } } } },
      include: { store: true },
    });
    return {
      store: row
        ? {
            id: row.store.id,
            slug: row.store.slug,
            name: row.store.name,
            domain: row.domain,
          }
        : null,
    };
  }
}
