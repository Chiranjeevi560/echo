/* The client a limit or a count is kept for, when no one is signed in (re-review of slice 5, N-M1).

   An IPv4 address is one client. An IPv6 address is not: RFC 6177 hands an end site a /48 to a /64, and one Linux host
   answers on a whole /64 with a single route, so keying on the full address gives one actor 2^64 clients. Google Cloud
   Armor, reCAPTCHA and Cloudflare's rate limiting treat a /64 as one client; so does Echo. An IPv4-mapped IPv6 address
   (::ffff:a.b.c.d, what a dual-stack socket reports for an IPv4 peer) is that IPv4 address. A string that is not an
   address is kept whole, so it can never merge two clients. The rate limiter and the security log's aggregation use
   this one key; the sealed address in the log stays the full address. */

const HEXTET = /^[0-9a-f]{1,4}$/;
const DOTTED = /(?:^|:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. */
function groups(a: string): number[] | null {
  let s = a;
  const v4 = DOTTED.exec(s);
  if (v4) {
    const p = v4.slice(1, 5).map(Number);
    if (p.some((x) => x > 255)) return null;
    s = `${s.slice(0, v4.index + (v4[0].startsWith(':') ? 1 : 0))}${((p[0]! << 8) | p[1]!).toString(16)}:${((p[2]! << 8) | p[3]!).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < (halves.length === 2 ? 1 : 0)) return null;
  const all = [...head, ...Array<string>(fill).fill('0'), ...tail];
  if (all.length !== 8 || !all.every((g) => HEXTET.test(g))) return null;
  return all.map((g) => parseInt(g, 16));
}

/** The client key of an address: IPv4 as is, IPv6 as its /64, IPv4-mapped IPv6 as the IPv4 address. */
export function clientKey(ip: string): string {
  const a = ip.trim().toLowerCase().replace(/%.*$/, '');
  if (!a.includes(':')) return a;
  const g = groups(a);
  if (!g) return a;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`;
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}
