/* The client a limit or a count is kept for, when no one is signed in (re-review of slice 5, N-M1).

   An IPv4 address is one client. An IPv6 address is not: RFC 6177 hands an end site a /48 to a /64, and one Linux host
   answers on a whole /64 with a single route, so keying on the full address gives one actor 2^64 clients. Google Cloud
   Armor, reCAPTCHA and Cloudflare's rate limiting treat a /64 as one client; so does Echo. An IPv4-mapped IPv6 address
   (::ffff:a.b.c.d, what a dual-stack socket reports for an IPv4 peer) is that IPv4 address. A string that is not an
   address is kept whole, so it can never merge two clients. The rate limiter and the security log's aggregation use
   this one key; the sealed address in the log stays the full address.

   Re-review round 2, N2-L1: an IPv4 address carried inside IPv6 by a translator is that IPv4 address too: NAT64's
   well-known prefix 64:ff9b::/96 (RFC 6052), SIIT's ::ffff:0:0/96 (RFC 2765) and the old IPv4-compatible ::/96
   (RFC 4291; ::1 and :: stay IPv6), so the people behind a translating front end are not one client. And because
   RFC 6177 lets one end site hold a /48, i.e. 65,536 /64s, a signed-out client is also limited per /48 (wideKey) at
   WIDE_FACTOR times its own limit: Google's SRE book bounds a request class at a coarser level as well as per client. */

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

/** The IPv4 address an IPv6 address carries (mapped, translated, NAT64 or compatible), else null. */
function embedded(g: number[]): string | null {
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  const v4 = () => `${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`;
  if (zero(0, 5) && g[5] === 0xffff) return v4(); // ::ffff:a.b.c.d, IPv4-mapped (RFC 4291)
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4(); // ::ffff:0:a.b.c.d, IPv4-translated (RFC 2765)
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4(); // 64:ff9b::a.b.c.d, NAT64 (RFC 6052)
  if (zero(0, 6) && g[6] !== 0) return v4(); // ::a.b.c.d, IPv4-compatible (RFC 4291); ::1 and :: are not
  return null;
}
const prefix = (g: number[], n: number) => `${g.slice(0, n / 16).map((x) => x.toString(16)).join(':')}::/${n}`;
/** The client key of an address: IPv4 as is, IPv6 as its /64, an IPv4 address inside IPv6 as that IPv4 address. */
export function clientKey(ip: string): string {
  const a = ip.trim().toLowerCase().replace(/%.*$/, '');
  if (!a.includes(':')) return a;
  const g = groups(a);
  if (!g) return a;
  return embedded(g) ?? prefix(g, 64);
}
/** A signed-out client's /48 limit is this many times its /64 limit (N2-L1), unless ECHO_WIDE_FACTOR says otherwise. */
export const WIDE_FACTOR = 16;
/** Slice 6 review, S6-L3: the factor is not yet measured against how India's carriers share a /48 (a launch gate in
    docs/BACKLOG.md), so it is a typed setting: a whole number from WIDE_MIN to WIDE_MAX, else the server does not start. */
export const WIDE_MIN = 2, WIDE_MAX = 1_024;
export function wideFactorDecision(env: Record<string, string | undefined>): number {
  const raw = env.ECHO_WIDE_FACTOR;
  if (raw === undefined || raw === '') return WIDE_FACTOR;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || n < WIDE_MIN || n > WIDE_MAX) throw new Error(`ECHO_WIDE_FACTOR must be a whole number from ${WIDE_MIN} to ${WIDE_MAX}`);
  return n;
}
/** The wider bucket of an address: its /48 for native IPv6, else null (IPv4, an IPv4 inside IPv6, or not an address). */
export function wideKey(ip: string): string | null {
  const a = ip.trim().toLowerCase().replace(/%.*$/, '');
  if (!a.includes(':')) return null;
  const g = groups(a);
  return g && !embedded(g) ? prefix(g, 48) : null;
}
