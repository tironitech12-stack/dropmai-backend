import { createHash, createHmac, timingSafeEqual } from 'crypto';

const TTL_MS = 1000 * 60 * 60 * 24 * 30;

function key(): string {
  const base = process.env.SESSION_SECRET?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!base && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET não configurado');
  // Derived key: a buyer token can never validate as a seller session (and vice versa).
  return createHash('sha256').update(`${base || 'dropmai-dev-session-secret'}:store-customer`).digest('hex');
}

export type CustomerClaims = { cid: string; sid: string };

export function signCustomerToken(claims: CustomerClaims): string {
  const body = Buffer.from(JSON.stringify({ ...claims, exp: Date.now() + TTL_MS }), 'utf8').toString('base64url');
  const sig = createHmac('sha256', key()).update(body).digest('base64url');
  return `dc1.${body}.${sig}`;
}

export function verifyCustomerToken(raw: string | undefined | null): CustomerClaims | null {
  if (!raw || !raw.startsWith('dc1.')) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const expected = createHmac('sha256', key()).update(parts[1]).digest('base64url');
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as CustomerClaims & { exp: number };
    if (!p.cid || !p.sid || typeof p.exp !== 'number' || p.exp < Date.now()) return null;
    return { cid: p.cid, sid: p.sid };
  } catch {
    return null;
  }
}

export function bearer(header: string | undefined): string | undefined {
  return header && /^Bearer\s+/i.test(header) ? header.replace(/^Bearer\s+/i, '').trim() : undefined;
}
