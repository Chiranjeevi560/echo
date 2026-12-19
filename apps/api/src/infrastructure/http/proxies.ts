/* Whose forwarding headers are believed (Claude Security candidate 2). The client's address, the scheme it used and its
   country come from headers any client can also send, so they count only when the connection itself comes from a proxy
   the operator listed: by address, as Google's and Cloudflare's own guides ask ("restoring original visitor IPs"),
   never "whoever connects". ECHO_TRUST_PROXY lists them; the old value 1 (trust any peer) stops the server. */
import { BlockList, isIP } from 'node:net';

export class ProxySettingError extends Error {}
const BAD = (v: string) => new ProxySettingError(`ECHO_TRUST_PROXY must list the proxies' addresses or CIDR ranges, separated by commas (got "${v}"); see .env.example`);
/** The listed proxies, checked: empty for none (unset or 0). A range wider than a /8 (IPv4) or a /16 (IPv6) is refused:
 *  no proxy service is that large, and 0.0.0.0/0 is "anyone" again. */
export function proxyDecision(env: Record<string, string | undefined>): string[] {
  const raw = (env.ECHO_TRUST_PROXY ?? '').trim();
  if (raw === '' || raw === '0') return [];
  const list = raw.split(',').map((x) => x.trim());
  fromProxy(list);
  return list;
}
const plain = (addr: string) => addr.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
/** Whether an address is one of the listed proxies. Throws on an entry that is no address or range. */
export function fromProxy(list: readonly string[]): (addr: string | undefined) => boolean {
  const known = new BlockList();
  for (const entry of list) {
    const [addr, bits, more] = entry.split('/'), v = isIP(addr!);
    if (!v || more !== undefined) throw BAD(entry);
    const type = v === 6 ? 'ipv6' : 'ipv4', all = v === 6 ? 128 : 32, n = bits === undefined ? all : /^\d{1,3}$/.test(bits) ? Number(bits) : NaN;
    if (!(n >= (v === 6 ? 16 : 8) && n <= all)) throw BAD(entry);
    known.addSubnet(addr!, n, type);
  }
  return (addr) => { const a = plain(addr ?? ''), v = isIP(a); return v !== 0 && known.check(a, v === 6 ? 'ipv6' : 'ipv4'); };
}
