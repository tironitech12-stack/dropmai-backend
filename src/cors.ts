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

/**
 * Where to hand the Google session back: the origin the login started on, but
 * only when it is an allowed https front. Anything else goes to FRONTEND_URL.
 */
export function resolveBridgeOrigin(
  returnTo: string,
  frontend: string,
  allowed: string[],
): string {
  try {
    const { origin, protocol } = new URL(returnTo);
    if (protocol === 'https:' && allowed.includes(origin)) return origin;
  } catch {
    /* not an absolute URL */
  }
  return frontend;
}
