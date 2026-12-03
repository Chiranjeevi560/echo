/* SSRF defence (D08-13): every private, local, metadata and embedded-IPv4 form is refused; DNS answers are checked
   in full and the connection is pinned to the checked address; redirects are checked again; limits hold. */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { isPublicAddress, safeFetch, SafeFetchRefused, type Connect } from '../src/infrastructure/adapters/http/safeFetch.ts';

const PRIVATE = ['127.0.0.1', '127.255.255.254', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
  '192.0.2.1', '198.18.0.1', '::1', '::', '::ffff:127.0.0.1', '::ffff:169.254.169.254', '64:ff9b::a9fe:a9fe', '2002:7f00:1::', '2001::1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'ff02::1', 'not-an-ip', ''];
const PUBLIC = ['93.184.216.34', '8.8.8.8', '1.1.1.1', '172.15.255.255', '172.32.0.0', '2606:4700:4700::1111', '2a00:1450:4001:80b::200e'];
const ok: Connect = async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from('<title>x</title>') });
const refused = async (p: Promise<unknown>, reason: string) => { await expect(p).rejects.toBeInstanceOf(SafeFetchRefused); await expect(p).rejects.toThrow(reason); };

describe('address classification', () => {
  it.each(PRIVATE)('%s is not public', (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(PUBLIC)('%s is public', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it('property: every address in 10/8, 127/8, 169.254/16 and 192.168/16, plain or IPv4-mapped, is refused', () => {
    fc.assert(fc.property(fc.constantFrom(10, 127, 169, 192), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.boolean(), (a, b, c, d, mapped) => {
      const ip = a === 169 ? `169.254.${c}.${d}` : a === 192 ? `192.168.${c}.${d}` : `${a}.${b}.${c}.${d}`;
      expect(isPublicAddress(mapped ? `::ffff:${ip}` : ip)).toBe(false);
    }), { numRuns: 500 });
  });
});

describe('safeFetch', () => {
  it('fetches a public https page, connecting to the checked address', async () => {
    const used: string[] = [];
    const r = await safeFetch('https://example.com/a', { resolve: async () => ['93.184.216.34'], connect: async (u, a, l) => { used.push(a); return ok(u, a, l); } });
    expect(r.contentType).toBe('text/html'); expect(used).toEqual(['93.184.216.34']);
  });
  it.each(['http://example.com/', 'https://example.com:8443/', 'https://user:pw@example.com/', 'ftp://example.com/', 'file:///etc/passwd', 'not a url'])('refuses %s', async (u) => {
    await refused(safeFetch(u, { resolve: async () => ['93.184.216.34'], connect: ok }), 'BAD_URL');
  });
  it.each(['https://127.0.0.1/', 'https://0x7f.1/', 'https://2130706433/', 'https://[::1]/', 'https://[::ffff:a9fe:a9fe]/', 'https://169.254.169.254/latest/meta-data/'])('refuses the literal %s', async (u) => {
    await refused(safeFetch(u, { resolve: async () => { throw new Error('never resolved'); }, connect: ok }), 'PRIVATE_ADDRESS');
  });
  it('refuses a name that resolves to a private address, or to any private address among public ones', async () => {
    await refused(safeFetch('https://internal.example/', { resolve: async () => ['10.0.0.5'], connect: ok }), 'PRIVATE_ADDRESS');
    await refused(safeFetch('https://mixed.example/', { resolve: async () => ['93.184.216.34', '127.0.0.1'], connect: ok }), 'PRIVATE_ADDRESS');
    await refused(safeFetch('https://none.example/', { resolve: async () => [], connect: ok }), 'NO_ADDRESS');
  });
  it('DNS rebinding: a later answer cannot change where the connection goes', async () => {
    let n = 0; const used: string[] = [];
    await safeFetch('https://rebind.example/', { resolve: async () => (n++ === 0 ? ['93.184.216.34'] : ['127.0.0.1']), connect: async (u, a, l) => { used.push(a); return ok(u, a, l); } });
    expect(used).toEqual(['93.184.216.34']); expect(n).toBe(1);
  });
  it('a redirect to a private or metadata address is refused; redirects are capped', async () => {
    const hop = (to: string): Connect => async (u, a, l) => (u.hostname === 'start.example' ? { status: 302, headers: { location: to }, body: Buffer.alloc(0) } : ok(u, a, l));
    const resolve = async (h: string) => (h === 'evil.example' ? ['192.168.0.10'] : ['93.184.216.34']);
    await refused(safeFetch('https://start.example/', { resolve, connect: hop('https://169.254.169.254/latest/') }), 'PRIVATE_ADDRESS');
    await refused(safeFetch('https://start.example/', { resolve, connect: hop('https://evil.example/') }), 'PRIVATE_ADDRESS');
    await refused(safeFetch('https://start.example/', { resolve, connect: hop('http://example.com/') }), 'BAD_URL');
    await expect(safeFetch('https://start.example/', { resolve, connect: hop('https://ok.example/') })).resolves.toMatchObject({ url: 'https://ok.example/' });
    const loop: Connect = async () => ({ status: 301, headers: { location: '/again' }, body: Buffer.alloc(0) });
    await refused(safeFetch('https://start.example/', { resolve, connect: loop }), 'TOO_MANY_REDIRECTS');
  });
  it('refuses other content types, oversized bodies and non-200 answers', async () => {
    const resolve = async () => ['93.184.216.34'];
    await refused(safeFetch('https://a.example/', { resolve, connect: async () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{}') }) }), 'BAD_TYPE');
    await refused(safeFetch('https://a.example/', { resolve, maxBytes: 10, connect: async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.alloc(11) }) }), 'TOO_LARGE');
    await refused(safeFetch('https://a.example/', { resolve, connect: async () => ({ status: 500, headers: {}, body: Buffer.alloc(0) }) }), 'FAILED');
  });
  it('the real transport refuses a local server without connecting (timeout and size limits wired)', async () => {
    await refused(safeFetch('https://localhost/'), 'PRIVATE_ADDRESS');
  });
});
