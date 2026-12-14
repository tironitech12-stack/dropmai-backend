/** Always allow local + production fronts; merge with CORS_ORIGINS. */
const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://dropmai.vercel.app',
  'https://dropmai.com.br',
  'https://www.dropmai.com.br',
];

export function resolveCorsOrigins(extra: string | undefined): string[] {
  const fromEnv = (extra ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([...DEFAULT_CORS_ORIGINS, ...fromEnv])];
}
