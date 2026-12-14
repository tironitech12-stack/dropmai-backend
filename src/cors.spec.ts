import { resolveCorsOrigins } from './cors';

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
    expect(
      origins.filter((o) => o === 'https://dropmai.com.br'),
    ).toHaveLength(1);
  });
});
