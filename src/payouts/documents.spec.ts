import { isValidCnpj, isValidCpf, maskPixKey, normalizePixKey } from './documents';

describe('documents', () => {
  it('validates CPF check digits', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224726')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
  });
  it('validates CNPJ check digits', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11222333000182')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
  });
  it('normalizes Pix keys by type and rejects mismatches', () => {
    expect(normalizePixKey('CPF', '529.982.247-25')).toBe('52998224725');
    expect(normalizePixKey('CPF', '11222333000181')).toBeNull();
    expect(normalizePixKey('EMAIL', ' Loja@Exemplo.com ')).toBe('loja@exemplo.com');
    expect(normalizePixKey('PHONE', '(11) 98765-4321')).toBe('+5511987654321');
    expect(normalizePixKey('PHONE', '+55 11 98765-4321')).toBe('+5511987654321');
    expect(normalizePixKey('PHONE', '12345')).toBeNull();
    expect(normalizePixKey('EVP', '123e4567-e89b-12d3-a456-426614174000')).toBe('123e4567-e89b-12d3-a456-426614174000');
    expect(normalizePixKey('EVP', 'not-a-uuid')).toBeNull();
    expect(normalizePixKey('OTHER', 'x')).toBeNull();
  });
  it('masks keys', () => {
    expect(maskPixKey('CPF', '52998224725')).toBe('*******4725');
    expect(maskPixKey('EMAIL', 'loja@exemplo.com')).toBe('lo**@exemplo.com');
  });
});
