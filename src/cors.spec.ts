import { resolveBridgeOrigin, resolveCorsOrigins } from './cors';

describe('resolveCorsOrigins', () => {
  it('libera o domínio próprio do painel, com e sem www', () => {
    const origins = resolveCorsOrigins(undefined);
    expect(origins).toContain('https://dropmai.com.br');
    expect(origins).toContain('https://www.dropmai.com.br');
    expect(origins).toContain('https://dropmai.vercel.app');
  });

  it('soma os endereços de CORS_ORIGINS sem repetir', () => {
    const origins = resolveCorsOrigins(
      ' https://outro.example.com ,https://dropmai.com.br,',
    );
    expect(origins).toContain('https://outro.example.com');
    expect(origins.filter((o) => o === 'https://dropmai.com.br')).toHaveLength(
      1,
    );
  });
});

describe('resolveBridgeOrigin (volta do login com Google)', () => {
  const front = 'https://dropmai.vercel.app';
  const allowed = resolveCorsOrigins(undefined);

  it('volta para o endereço liberado em que o login começou', () => {
    for (const origin of [
      'https://dropmai.com.br',
      'https://www.dropmai.com.br',
    ]) {
      expect(resolveBridgeOrigin(`${origin}/painel`, front, allowed)).toBe(
        origin,
      );
    }
  });

  it('não entrega a sessão a endereço desconhecido, sem https ou inválido', () => {
    for (const returnTo of [
      'https://dropmai.com.br.invasor.com/painel',
      'https://dropmai.com.br@invasor.com/painel',
      'http://dropmai.com.br/painel',
      'http://localhost:3000/painel',
      '/painel',
      'lixo',
    ]) {
      expect(resolveBridgeOrigin(returnTo, front, allowed)).toBe(front);
    }
  });
});
