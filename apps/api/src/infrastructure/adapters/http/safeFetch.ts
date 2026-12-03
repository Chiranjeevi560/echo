/* SSRF defence (D08-13): the only way the server may fetch a URL that a person supplied (link previews, unfurls).
   - https on port 443 only, no credentials in the URL;
   - every address the name resolves to must be public: private, loopback, link-local (cloud metadata at
     169.254.169.254 and fd00:ec2::254), carrier-grade NAT, multicast, reserved, documentation, and IPv6 forms that
     embed IPv4 (mapped, NAT64, 6to4, Teredo) are refused; if any one address is not public, the URL is refused;
   - the connection goes to the address that was checked (the lookup is pinned), so a second DNS answer cannot swap
     in a private address (DNS rebinding);
   - redirects are followed by hand, at most three, each checked again from the start;
   - one total time limit for the whole fetch, DNS and redirects included, not only an idle timeout: a server that
     sends one byte just inside each idle window is still cut off (review of the fixes, finding 3);
   - a size limit while streaming, and the body is returned only for allowed content types.
   The real connector is tested against a local TLS server (apps/api/test/ssrf.test.ts), so the pinned lookup, the
   size cap and the deadline are each proven on a real socket (review of the fixes, finding 2). */
import { lookup as dnsLookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(net, bits, 'ipv4');
// '::ffff:0:0:0/96' is the IPv4-translated form (RFC 2765), e.g. ::ffff:0:7f00:1 for 127.0.0.1 (review of the fixes,
// finding 7); the mapped form ::ffff:0:0/96 is matched against the IPv4 rules by BlockList itself.
for (const [net, bits] of [['::', 128], ['::1', 128], ['::', 96], ['::ffff:0:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) blocked.addSubnet(net, bits, 'ipv6');

/** True only for an address on the public internet. Anything unparsable is not public. */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 0) return false;
  return !blocked.check(ip, v === 4 ? 'ipv4' : 'ipv6'); // BlockList also matches IPv4-mapped IPv6 against IPv4 rules
}

export type SafeFetchError = 'BAD_URL' | 'PRIVATE_ADDRESS' | 'NO_ADDRESS' | 'TOO_MANY_REDIRECTS' | 'TOO_LARGE' | 'TIMEOUT' | 'BAD_TYPE' | 'FAILED';
export class SafeFetchRefused extends Error { readonly reason: SafeFetchError; constructor(reason: SafeFetchError) { super(reason); this.reason = reason; } }
export type Resolve = (host: string) => Promise<string[]>;
/** One request to a vetted address; the host name is still sent for TLS (SNI) and the Host header. */
export type Connect = (url: URL, address: string, limits: { timeoutMs: number; maxBytes: number }) => Promise<{ status: number; headers: Record<string, string | undefined>; body: Buffer }>;
export interface SafeFetchOptions { resolve?: Resolve; connect?: Connect; timeoutMs?: number; maxBytes?: number; maxRedirects?: number; types?: RegExp }

const systemResolve: Resolve = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);
/** The real connector. `port` and `ca` exist for the tests' local TLS server; production uses 443 and the system CAs. */
export function httpsConnector({ port = 443, ca }: { port?: number; ca?: string } = {}): Connect {
  return (url, address, { timeoutMs, maxBytes }) => new Promise((resolve, reject) => {
    const family = isIP(address);
    const req = request({ host: url.hostname, servername: isIP(url.hostname) ? undefined : url.hostname, port, ca, path: url.pathname + url.search, method: 'GET',
      headers: { 'user-agent': 'EchoPreview/1', accept: 'text/html,image/*;q=0.8' }, timeout: timeoutMs,
      // Pinned: the socket goes to the address that was checked, whatever DNS says now. Node asks for every address
      // (all: true) when it may try several families; either way the only answer is the checked one.
      lookup: (_h, o, cb) => (o.all ? (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address, family }]) : cb(null, address, family)) }, (res) => {
      const chunks: Buffer[] = []; let n = 0;
      res.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) { req.destroy(new SafeFetchRefused('TOO_LARGE')); return; } chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])), body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    // A total deadline (finding 3). The `timeout` option above is only an idle timeout.
    const deadline = setTimeout(() => req.destroy(new SafeFetchRefused('TIMEOUT')), timeoutMs);
    req.on('close', () => clearTimeout(deadline));
    req.on('timeout', () => req.destroy(new SafeFetchRefused('TIMEOUT')));
    req.on('error', reject);
    req.end();
  });
}
const httpsConnect = httpsConnector();

/** Settles with p, or rejects with TIMEOUT once the deadline (a Date.now() time) passes. */
function before<T>(deadline: number, p: Promise<T>): Promise<T> {
  const left = deadline - Date.now();
  if (left <= 0) return Promise.reject(new SafeFetchRefused('TIMEOUT'));
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SafeFetchRefused('TIMEOUT')), left); })]).finally(() => clearTimeout(timer));
}

/** Fetches a URL a person gave, or throws SafeFetchRefused with the reason. */
export async function safeFetch(input: string, o: SafeFetchOptions = {}): Promise<{ url: string; contentType: string; body: Buffer }> {
  const resolve = o.resolve ?? systemResolve, connect = o.connect ?? httpsConnect;
  const timeoutMs = o.timeoutMs ?? 5000, maxBytes = o.maxBytes ?? 512 * 1024, types = o.types ?? /^(text\/html|image\/(png|jpeg|webp|gif))\b/;
  const deadline = Date.now() + timeoutMs; // one limit for the whole fetch: every lookup, hop and byte
  let url: URL;
  try { url = new URL(input); } catch { throw new SafeFetchRefused('BAD_URL'); }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new SafeFetchRefused('BAD_URL');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let addresses: string[];
    try { addresses = isIP(host) ? [host] : await before(deadline, resolve(host)); } catch (e) { throw e instanceof SafeFetchRefused ? e : new SafeFetchRefused('NO_ADDRESS'); }
    if (!addresses.length) throw new SafeFetchRefused('NO_ADDRESS');
    if (!addresses.every(isPublicAddress)) throw new SafeFetchRefused('PRIVATE_ADDRESS');
    let res;
    try { res = await before(deadline, connect(url, addresses[0]!, { timeoutMs: Math.max(1, deadline - Date.now()), maxBytes })); }
    catch (e) { throw e instanceof SafeFetchRefused ? e : new SafeFetchRefused('FAILED'); }
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      if (hop >= (o.maxRedirects ?? 3)) throw new SafeFetchRefused('TOO_MANY_REDIRECTS');
      try { url = new URL(res.headers.location, url); } catch { throw new SafeFetchRefused('BAD_URL'); }
      continue;
    }
    if (res.status !== 200) throw new SafeFetchRefused('FAILED');
    const contentType = res.headers['content-type'] ?? '';
    if (!types.test(contentType)) throw new SafeFetchRefused('BAD_TYPE');
    if (res.body.length > maxBytes) throw new SafeFetchRefused('TOO_LARGE');
    return { url: url.href, contentType, body: res.body };
  }
}
