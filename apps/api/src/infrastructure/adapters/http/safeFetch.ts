/* SSRF defence (D08-13): the only way the server may fetch a URL that a person supplied (link previews, unfurls).
   - https on port 443 only, no credentials in the URL;
   - every address the name resolves to must be public: private, loopback, link-local (cloud metadata at
     169.254.169.254 and fd00:ec2::254), carrier-grade NAT, multicast, reserved, documentation, and IPv6 forms that
     embed IPv4 (mapped, NAT64, 6to4, Teredo) are refused; if any one address is not public, the URL is refused;
   - the connection goes to the address that was checked (the lookup is pinned), so a second DNS answer cannot swap
     in a private address (DNS rebinding);
   - redirects are followed by hand, at most three, each checked again from the start;
   - a time limit and a size limit, and the body is returned only for allowed content types. */
import { lookup as dnsLookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 128], ['::1', 128], ['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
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
const httpsConnect: Connect = (url, address, { timeoutMs, maxBytes }) => new Promise((resolve, reject) => {
  const req = request({ host: url.hostname, servername: isIP(url.hostname) ? undefined : url.hostname, port: 443, path: url.pathname + url.search, method: 'GET',
    headers: { 'user-agent': 'EchoPreview/1', accept: 'text/html,image/*;q=0.8' }, timeout: timeoutMs,
    // Pinned: the socket goes to the address that was checked, whatever DNS says now.
    lookup: (_h, _o, cb) => cb(null, address, isIP(address)) }, (res) => {
    const chunks: Buffer[] = []; let n = 0;
    res.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) { req.destroy(new SafeFetchRefused('TOO_LARGE')); return; } chunks.push(c); });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])), body: Buffer.concat(chunks) }));
    res.on('error', reject);
  });
  req.on('timeout', () => req.destroy(new SafeFetchRefused('TIMEOUT')));
  req.on('error', reject);
  req.end();
});

/** Fetches a URL a person gave, or throws SafeFetchRefused with the reason. */
export async function safeFetch(input: string, o: SafeFetchOptions = {}): Promise<{ url: string; contentType: string; body: Buffer }> {
  const resolve = o.resolve ?? systemResolve, connect = o.connect ?? httpsConnect;
  const limits = { timeoutMs: o.timeoutMs ?? 5000, maxBytes: o.maxBytes ?? 512 * 1024 }, types = o.types ?? /^(text\/html|image\/(png|jpeg|webp|gif))\b/;
  let url: URL;
  try { url = new URL(input); } catch { throw new SafeFetchRefused('BAD_URL'); }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new SafeFetchRefused('BAD_URL');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let addresses: string[];
    try { addresses = isIP(host) ? [host] : await resolve(host); } catch { throw new SafeFetchRefused('NO_ADDRESS'); }
    if (!addresses.length) throw new SafeFetchRefused('NO_ADDRESS');
    if (!addresses.every(isPublicAddress)) throw new SafeFetchRefused('PRIVATE_ADDRESS');
    let res;
    try { res = await connect(url, addresses[0]!, limits); }
    catch (e) { throw e instanceof SafeFetchRefused ? e : new SafeFetchRefused('FAILED'); }
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      if (hop >= (o.maxRedirects ?? 3)) throw new SafeFetchRefused('TOO_MANY_REDIRECTS');
      try { url = new URL(res.headers.location, url); } catch { throw new SafeFetchRefused('BAD_URL'); }
      continue;
    }
    if (res.status !== 200) throw new SafeFetchRefused('FAILED');
    const contentType = res.headers['content-type'] ?? '';
    if (!types.test(contentType)) throw new SafeFetchRefused('BAD_TYPE');
    if (res.body.length > limits.maxBytes) throw new SafeFetchRefused('TOO_LARGE');
    return { url: url.href, contentType, body: res.body };
  }
}
