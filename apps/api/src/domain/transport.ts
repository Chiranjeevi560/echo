/**
 * Echo is served only over HTTPS (D11-20, the seven doors; OWASP ASVS V12; Google, Apple and Meta serve every product
 * page over TLS with HSTS preload). A plain http:// origin is allowed on the developer's own machine only, so a
 * deployment configured with one refuses to start instead of sending sessions in clear text.
 */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
export function originDecision(origin: string): void {
  const u = new URL(origin);
  if (u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK.has(u.hostname))) return;
  throw new Error('ECHO_ORIGIN must be an https:// address (plain http:// is allowed only on localhost)');
}
/** Behind a trusted proxy: what to do with a request that reached the proxy over plain HTTP. */
export function plainHttp(method: string, origin: string, url: string): { redirect: string } | { refuse: true } | null {
  if (!origin.startsWith('https://')) return null;
  return method === 'GET' || method === 'HEAD' ? { redirect: `${origin}${url}` } : { refuse: true };
}
