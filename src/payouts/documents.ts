/** CPF/CNPJ and Pix key validation (pure functions, no I/O). */

export const PIX_KEY_TYPES = ['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP'] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export const digitsOnly = (value: unknown): string => String(value ?? '').replace(/\D/g, '');

export function isValidCpf(raw: unknown): boolean {
  const cpf = digitsOnly(raw);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const check = ((sum * 10) % 11) % 10;
    if (check !== Number(cpf[len])) return false;
  }
  return true;
}

export function isValidCnpj(raw: unknown): boolean {
  const cnpj = digitsOnly(raw);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  for (const len of [12, 13]) {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cnpj[i]) * weights[i];
    const rest = sum % 11;
    const check = rest < 2 ? 0 : 11 - rest;
    if (check !== Number(cnpj[len])) return false;
  }
  return true;
}

export const isValidCpfOrCnpj = (raw: unknown) => isValidCpf(raw) || isValidCnpj(raw);

/** Returns the normalized key, or null when it is not valid for the given type. */
export function normalizePixKey(type: string, raw: unknown): string | null {
  const value = String(raw ?? '').trim();
  switch (type) {
    case 'CPF': return isValidCpf(value) ? digitsOnly(value) : null;
    case 'CNPJ': return isValidCnpj(value) ? digitsOnly(value) : null;
    case 'EMAIL': {
      const email = value.toLowerCase();
      return email.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
    }
    case 'PHONE': {
      const digits = digitsOnly(value);
      const national = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
      // DDD (11-99) + 9-digit mobile (starts with 9) or 8-digit landline.
      return /^[1-9][1-9]9\d{8}$/.test(national) || /^[1-9][1-9][2-5]\d{7}$/.test(national) ? `+55${national}` : null;
    }
    case 'EVP': {
      const key = value.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key) ? key : null;
    }
    default: return null;
  }
}

/** Show enough to recognise a value without exposing it. */
export function maskDocument(document: string): string {
  return document.length <= 4 ? '****' : `${'*'.repeat(document.length - 4)}${document.slice(-4)}`;
}

export function maskPixKey(type: string, key: string): string {
  if (type === 'EMAIL') {
    const [user, domain] = key.split('@');
    return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, user.length - 2))}@${domain}`;
  }
  if (type === 'EVP') return `${key.slice(0, 8)}…${key.slice(-4)}`;
  return maskDocument(key);
}
