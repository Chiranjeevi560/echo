import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { startPg, untilBlocked } from '../../../db/test/pg.ts';
import { buildServer, LOG_SERIALIZERS } from '../src/infrastructure/http/server.ts';

const ORIGIN = 'https://echo.test';
const NINE = new Date('2026-12-02T15:30:00Z'), EARLY = new Date('2026-12-02T10:00:00Z');
const BIG: [number, number] = [100_000, 60];
let clock = NINE, db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, app: ReturnType<typeof buildServer>, n = 0;
let idp: FastifyInstance;
const idpState = { claims: {} as Record<string, unknown>, challenge: '', key: 'good' as 'good' | 'bad', aud: 'client' };
type Res = { status: number; headers: Record<string, unknown>; body: any; cookies: Record<string, string> }; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeAll(async () => {
  const good = await generateKeyPair('RS256'), bad = await generateKeyPair('RS256');
  idp = Fastify();
  idp.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, s, d) => d(null, Object.fromEntries(new URLSearchParams(s as string))));
  idp.get('/jwks', async () => ({ keys: [{ ...(await exportJWK(good.publicKey)), kid: 'k', alg: 'RS256' }] }));
  idp.post<{ Body: Record<string, string> }>('/token', async (req, rep) => {
    if (createHash('sha256').update(req.body.code_verifier ?? '').digest('base64url') !== idpState.challenge) return rep.code(400).send({ error: 'invalid_grant' });
    const id_token = await new SignJWT({ nonce: 'x', ...idpState.claims }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(`http://localhost:${port}`).setAudience(idpState.aud)
      .setIssuedAt().setExpirationTime('5m').sign(idpState.key === 'good' ? good.privateKey : bad.privateKey);
    return { id_token };
  });
  await idp.listen({ port: 0, host: 'localhost' });
  const port = (idp.server.address() as { port: number }).port;
  db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner');
  const base = `http://localhost:${port}`;
  app = buildServer({ pool, origin: ORIGIN, now: () => clock, devAuth: true, trustProxy: true, limits: { auth: BIG, capture: BIG, write: BIG, read: BIG, account: BIG, message: BIG, report: BIG, social: BIG, privacy: BIG, publish: BIG },
    oauth: { issuer: base, clientId: 'client', authorizationEndpoint: `${base}/authorize`, tokenEndpoint: `${base}/token`, jwksUri: `${base}/jwks` } });
}, 60_000);
afterAll(async () => { await app?.close(); await idp?.close(); await pool?.end(); await owner?.end(); db?.stop(); });

const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, ck: Record<string, string> = {}, payload?: object, headers: Record<string, string> = {}): Promise<Res> => {
  const r = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: { origin: ORIGIN, cookie: Object.entries(ck).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
  return { status: r.statusCode, headers: r.headers, body: r.headers['content-type']?.toString().includes('json') ? r.json() : r.body,
    cookies: Object.fromEntries(r.cookies.map((c) => [c.name, c.value])) };
};
const S = '__Host-echo', F = '__Host-echo-flow';
const user = async (privacy: object | null = { taste: true }) => {
  const handle = `t_${++n}`, r = await call('POST', '/v1/dev/session', {}, { handle, country: 'IN', adult: true, terms: 1 });
  const u = { handle, id: r.body.userId as number, ck: { [S]: r.cookies[S]! } };
  if (privacy) await call('PUT', '/v1/privacy', u.ck, privacy);
  return u;
};
type U = Awaited<ReturnType<typeof user>>;
const cap = (u: U, track = 'husn', title = 'Husn') => call('POST', '/v1/capture', u.ck, { url: `https://open.spotify.com/track/${track}`, title });
const obsess = async (u: U) => { for (let i = 0; i < 6; i++) await cap(u, `warm${i}`, `Warm ${i}`); for (let i = 0; i < 7; i++) await cap(u); };
const drafts = async (u: U) => (await call('GET', '/v1/drafts', u.ck)).body;
const publish = async (u: U) => { await obsess(u); const d = (await drafts(u)).drafts[0]; return call('POST', `/v1/drafts/${d.id}/publish`, u.ck, { theme: 'rings', take: 'x' }); };
const ev = (over: object = {}) => ({ event_id: randomUUID(), type: 'TAP', surface: 'feed', occurred_at: new Date().toISOString(), ...over });
const stored = async (u: U) => (await owner.query('SELECT * FROM app.user_behavior_events WHERE user_id=$1', [u.id])).rows;

describe('daily loop', () => {
  it('capture, draft, publish, collision and thread', async () => {
    const a = await user(), b = await user();
    expect((await publish(a)).status).toBe(200); expect((await publish(b)).status).toBe(200);
    expect((await call('GET', '/v1/feed', a.ck)).body.items[0].kind).toBe('SINGLE_CARD');
    await call('POST', '/v1/circle', a.ck, { handle: b.handle }); await call('POST', '/v1/circle', b.ck, { handle: a.handle });
    const f = (await call('GET', '/v1/feed', a.ck)).body.items;
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('COLLISION_STACK');
    expect(f[0].cards.map((c: { who: string }) => c.who).sort()).toEqual(['You', b.handle].sort());
    expect((await call('POST', `/v1/threads/${f[0].entityId}`, b.ck, { body: 'hello' })).status).toBe(200);
    expect((await call('GET', `/v1/threads/${f[0].entityId}`, a.ck)).body.messages).toMatchObject([{ who: b.handle, body: 'hello' }]);
    const c = await user();
    expect((await call('POST', `/v1/threads/${f[0].entityId}`, c.ck, { body: 'x' })).status).toBe(403);
    expect((await call('GET', `/v1/threads/${f[0].entityId}`, c.ck)).body.messages).toEqual([]);
    expect((await drafts(a)).posted).toBe(true);
  });
  it('routine sharing makes no draft', async () => {
    const a = await user();
    for (let i = 0; i < 15; i++) await cap(a, `r${i}`, `R ${i}`);
    expect((await drafts(a)).drafts).toEqual([]);
    expect((await call('GET', '/v1/log', a.ck)).body.items).toHaveLength(15);
  });
  it('drafts stay closed before 9 PM local', async () => {
    const a = await user(); await obsess(a);
    const d = (await drafts(a)).drafts[0];
    clock = EARLY;
    expect(await drafts(a)).toMatchObject({ open: false, drafts: [] });
    expect((await call('POST', `/v1/drafts/${d.id}/publish`, a.ck, { theme: 'rings' })).body.error).toBe('OPENS_AT_9PM');
    clock = NINE;
  });
  it('concurrent captures keep the baseline consistent', async () => {
    const a = await user();
    const r = await Promise.all(Array.from({ length: 12 }, (_, i) => cap(a, `z${i}`, `Z ${i}`)));
    expect(new Set(r.map((x) => x.status))).toEqual(new Set([200]));
    expect((await owner.query('SELECT sample_count s FROM app.user_anomaly_baselines WHERE user_id=$1', [a.id])).rows[0].s).toBe(12);
  });
  it('a waiting draft keeps counting, and one hand share makes it hand-logged', async () => {
    const a = await user(); await obsess(a);
    expect((await drafts(a)).drafts[0]).toMatchObject({ proof: 'LOGGED', explanation: { count: 7, unit: 'shares' } });
    const b = await user(), token = (await call('POST', '/v1/extension/token', b.ck)).body.token;
    const auto = (i: string) => call('POST', '/v1/capture', {}, { url: `https://open.spotify.com/track/${i}`, title: i }, { authorization: `Bearer ${token}` });
    for (let i = 0; i < 6; i++) await auto(`w${i}`);
    for (let i = 0; i < 5; i++) await auto('x');
    expect((await drafts(b)).drafts[0]).toMatchObject({ proof: 'VERIFIED', explanation: { count: 5, unit: 'plays' } });
    await cap(b, 'x', 'x');
    expect((await drafts(b)).drafts[0]).toMatchObject({ proof: 'LOGGED', explanation: { count: 6, unit: 'shares' } });
  });
  it('a capture waits for a baseline change in progress instead of overwriting it', async () => {
    const a = await user(); await cap(a);
    const c = await owner.connect();
    await c.query('BEGIN');
    // Lock first and change later: an uncommitted change would already stop the capture at its INSERT.
    await c.query('SELECT 1 FROM app.user_anomaly_baselines WHERE user_id=$1 FOR UPDATE', [a.id]);
    const late = cap(a, 'later');
    await untilBlocked(owner);
    await c.query('UPDATE app.user_anomaly_baselines SET sample_count = 100 WHERE user_id=$1', [a.id]);
    await c.query('COMMIT'); c.release();
    expect((await late).status).toBe(200);
    expect((await owner.query('SELECT sample_count s FROM app.user_anomaly_baselines WHERE user_id=$1', [a.id])).rows[0].s).toBe(101);
  });
  it('nobody else chooses the title on my card', async () => {
    const x = await user(), a = await user();
    await cap(x, 'shared1', 'Rude title');
    for (let i = 0; i < 6; i++) await cap(a, `wt${i}`, `W ${i}`);
    for (let i = 0; i < 7; i++) await cap(a, 'shared1', 'Real title');
    expect((await drafts(a)).drafts[0].title).toBe('Real title');
  });
});
describe('privacy', () => {
  it('blocked captures leave no row anywhere, even with every consent', async () => {
    const a = await user({ taste: true, ads: true, partner: true, sensitive: true });
    const count = async () => (await owner.query('SELECT (SELECT count(*) FROM app.captures)+(SELECT count(*) FROM app.cultural_entities) n')).rows[0].n;
    const before = await count();
    for (const [url, title] of [['https://mybank.com/x', 'Statement'], ['https://mychart.org/a', 'X'], ['https://x.com/login', 'X'], ['https://youtu.be/abcdef1', 'Your OTP is 482913']])
      expect((await call('POST', '/v1/capture', a.ck, { url, title })).status).toBe(422);
    expect(await count()).toBe(before);
  });
  it('sensitive items need their own consent and never become drafts', async () => {
    const a = await user();
    const go = () => call('POST', '/v1/capture', a.ck, { url: 'https://youtu.be/abcdef1', title: 'My therapy' });
    expect((await go()).body.error).toBe('SENSITIVE_CONSENT_NEEDED');
    await call('PUT', '/v1/privacy', a.ck, { sensitive: true });
    for (let i = 0; i < 6; i++) await cap(a, `s${i}`, `S ${i}`);
    for (let i = 0; i < 9; i++) expect((await go()).status).toBe(200);
    expect((await drafts(a)).drafts).toEqual([]);
  });
  it('needs consent and respects Ghost Mode', async () => {
    const a = await user(null);
    expect((await call('GET', '/v1/me', a.ck)).body.needsChoice).toBe(true);
    expect((await cap(a)).body.error).toBe('CONSENT_NEEDED');
    await call('PUT', '/v1/privacy', a.ck, { taste: true, ghost: true });
    expect((await call('GET', '/v1/me', a.ck)).body.needsChoice).toBe(false);
    expect((await cap(a)).body.error).toBe('GHOST_MODE');
  });
  it('GPC blocks partner sharing and ends an earlier opt-in', async () => {
    const a = await user({ taste: true, partner: true });
    const me = await call('GET', '/v1/me', a.ck, undefined, { 'sec-gpc': '1' });
    expect(me.body.privacy.partner).toBe(false); expect(me.headers['x-gpc-honored']).toBe('1');
    expect((await call('PUT', '/v1/privacy', a.ck, { partner: true }, { 'sec-gpc': '1' })).body.partner).toBe(false);
  });
  it('another user cannot touch a draft or capture', async () => {
    const a = await user(), b = await user(); await obsess(a);
    const d = (await drafts(a)).drafts[0].id, c = (await call('GET', '/v1/log', a.ck)).body.items[0].id;
    expect((await call('DELETE', `/v1/drafts/${d}`, b.ck)).status).toBe(404);
    expect((await call('POST', `/v1/drafts/${d}/publish`, b.ck, { theme: 'rings' })).status).toBe(404);
    expect((await call('DELETE', `/v1/captures/${c}`, b.ck)).status).toBe(404);
    expect((await drafts(a)).drafts).toHaveLength(1);
  });
  it('export holds only my rows; deletion ends the session', async () => {
    const a = await user(), b = await user(); await obsess(a); await cap(b, 'bsecret', 'B only'); await call('POST', '/v1/events', a.ck, { events: [ev()] });
    const e = (await call('GET', '/v1/export', a.ck)).body;
    expect(e.captures).toHaveLength(13); expect(e.user_behavior_events).toHaveLength(1);
    expect(JSON.stringify(e)).not.toContain('B only');
    expect((await call('DELETE', '/v1/me', a.ck)).status).toBe(200);
    expect((await call('GET', '/v1/me', a.ck)).status).toBe(401);
  });
});
describe('telemetry', () => {
  it('stores signals, device and coarse region, with ads only by consent', async () => {
    const a = await user({ taste: true, ads: true }), id = randomUUID();
    const r = await call('POST', '/v1/events', a.ck, { events: [ev({ type: 'DWELL', dwell_ms: 4200, scroll_pct: 80, card_id: 1 }), ev({ type: 'SEARCH', query: 'running shoes' })] },
      { 'x-echo-device': id, 'cf-ipcountry': 'IN', 'cf-region': 'Karnataka', 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mozilla Chrome/1 Mobile' });
    expect(r.body.stored).toBe(2);
    const rows = await stored(a);
    expect(rows.every((x) => x.ads_eligible && x.device_id === id && x.region === 'IN/Karnataka')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('203.0.113');
    expect((await owner.query('SELECT family FROM app.devices WHERE user_id=$1', [a.id])).rows).toEqual([{ family: 'Chrome mobile' }]);
  });
  it('removes secrets from searches and keeps sensitive searches out', async () => {
    const a = await user({ taste: true, ads: true });
    await call('POST', '/v1/events', a.ck, { events: [ev({ type: 'SEARCH', query: 'my otp is 482913' }), ev({ type: 'SEARCH', query: 'depression help' })] });
    const rows = await stored(a);
    expect(rows).toHaveLength(1); expect(rows[0].query).toBeNull();
  });
  it('rejects malformed batches', async () => {
    const a = await user();
    for (const events of [[], [ev({ type: 'NOPE' })], [ev({ ads_eligible: true })], [ev({ user_id: 1 })], [ev({ dwell_ms: -1 })], [ev({ occurred_at: 'x' })], [ev({ occurred_at: '2026-99-99T00:00:00Z' })], Array.from({ length: 51 }, () => ev())])
      expect((await call('POST', '/v1/events', a.ck, { events })).status).toBe(400);
  });
});
describe('sessions', () => {
  it('cookies are host-only, HttpOnly, Secure and Lax', async () => {
    const r = await call('POST', '/v1/dev/session', {}, { handle: `t_${++n}`, country: 'IN', adult: true, terms: 1 });
    expect(String(r.headers['set-cookie'])).toMatch(/^__Host-echo=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    expect((await owner.query("SELECT 1 FROM app.sessions WHERE encode(token_hash,'escape') = $1", [r.cookies[S]])).rowCount).toBe(0);
  });
  it('rejects cross-site writes', async () => {
    const a = await user();
    for (const origin of ['https://evil.test', 'null', '']) expect((await call('PUT', '/v1/privacy', a.ck, { ads: true }, { origin })).body.error).toBe('BAD_ORIGIN');
  });
  it('a native app, which sends no Origin, can sign up and recover; a cookie without Origin is still refused', async () => {
    const native = (url: string, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url, payload, headers });
    const r = await native('/v1/dev/session', { handle: `o_${++n}`, country: 'IN', adult: true, terms: 1, client: 'mobile' });
    expect(r.statusCode).toBe(200);
    expect((await native('/v1/auth/recovery/use', { handle: `o_${n}`, code: 'AAAA-AAAA-AAAA-AAAA', client: 'mobile' })).json().error).not.toBe('BAD_ORIGIN');
    const a = await user();
    expect((await app.inject({ method: 'PUT', url: '/v1/privacy', payload: { ads: true }, headers: { cookie: `${S}=${a.ck[S]}` } })).json().error).toBe('BAD_ORIGIN');
    expect((await native('/v1/dev/session', { handle: `o_${++n}`, country: 'IN', adult: true, terms: 1 }, { origin: 'https://evil.test' })).json().error).toBe('BAD_ORIGIN');
  });
  it('step-up guards export, deletion and extension tokens', async () => {
    const a = await user();
    await owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [a.id]);
    for (const [m, u] of [['GET', '/v1/export'], ['DELETE', '/v1/me'], ['POST', '/v1/extension/token']] as const) expect((await call(m, u, a.ck)).body.error).toBe('STEP_UP');
    expect((await call('GET', '/v1/me', a.ck)).body.fresh).toBe(false);
  });
  it('logout ends the session; expired sessions fail', async () => {
    const a = await user(), b = await user();
    await call('POST', '/v1/auth/logout', a.ck);
    expect((await call('GET', '/v1/me', a.ck)).status).toBe(401);
    await owner.query("UPDATE app.sessions SET expires_at = now() WHERE user_id=$1", [b.id]);
    expect((await call('GET', '/v1/me', b.ck)).status).toBe(401);
  });
  it('an extension token can only capture and send events, and never feeds ads', async () => {
    const a = await user({ taste: true, ads: true });
    const token = (await call('POST', '/v1/extension/token', a.ck)).body.token, h = { authorization: `Bearer ${token}`, origin: 'chrome-extension://abc' };
    expect((await call('POST', '/v1/capture', {}, { url: 'https://youtu.be/abcdef1', title: 'V' }, h)).status).toBe(200);
    expect((await call('POST', '/v1/events', {}, { events: [ev({ type: 'REPLAY' })] }, h)).status).toBe(200);
    expect((await stored(a)).map((x) => [x.source, x.ads_eligible])).toEqual([['EXTENSION', false]]);
    expect((await call('GET', '/v1/log', a.ck)).body.items[0].proof).toBe('VERIFIED');
    for (const u of ['/v1/me', '/v1/export', '/v1/drafts', '/v1/feed', '/v1/log']) expect((await call('GET', u, {}, undefined, h)).status).toBe(403);
    expect((await call('GET', '/v1/me', { [S]: token })).status).toBe(401);
    expect((await call('GET', '/v1/me', {}, undefined, { authorization: `Bearer ${a.ck[S]}` })).status).toBe(401);
  });
  it('a phone session uses a bearer token and can do everything a web session can', async () => {
    const r = await call('POST', '/v1/dev/session', {}, { handle: `m_${++n}`, country: 'IN', adult: true, terms: 1, client: 'mobile' });
    expect(r.cookies[S]).toBeUndefined();
    const h = { authorization: `Bearer ${r.body.token}`, origin: '' };
    expect((await call('PUT', '/v1/privacy', {}, { taste: true }, h)).status).toBe(200);
    for (const u of ['/v1/me', '/v1/drafts', '/v1/feed', '/v1/log', '/v1/export']) expect((await call('GET', u, {}, undefined, h)).status).toBe(200);
    expect((await call('GET', '/v1/me', { [S]: r.body.token })).status).toBe(401);
    expect((await owner.query('SELECT kind FROM app.sessions WHERE user_id=$1', [r.body.userId])).rows).toEqual([{ kind: 'MOBILE' }]);
  });
  it('a phone whose account was deleted elsewhere is told so; an expired or signed-out token is not (final review of Wave 2B, finding 8)', async () => {
    const mk = async () => (await call('POST', '/v1/dev/session', {}, { handle: `d_${++n}`, country: 'IN', adult: true, terms: 1, client: 'mobile' })).body as { token: string; userId: number };
    const [del, out] = [await mk(), await mk()];
    const me = (t: string) => call('GET', '/v1/me', {}, undefined, { authorization: `Bearer ${t}`, origin: '' });
    expect((await call('POST', '/v1/auth/logout', {}, {}, { authorization: `Bearer ${out.token}`, origin: '' })).status).toBe(200);
    await owner.query('DELETE FROM app.users WHERE user_id = $1', [del.userId]);
    const r = await me(del.token);
    expect([r.status, r.body.error, r.body.reason]).toEqual([401, 'SIGN_IN', 'ACCOUNT_DELETED']);
    for (const t of [out.token, 'x'.repeat(43)]) { const x = await me(t); expect([x.status, x.body.reason]).toEqual([401, undefined]); }
  });
  it('a new session replaces nothing it should not: every private route needs sign-in', async () => {
    for (const u of ['/v1/me', '/v1/log', '/v1/drafts', '/v1/feed', '/v1/circle', '/v1/export', '/v1/threads/1']) expect((await call('GET', u)).status).toBe(401);
    for (const u of ['/v1/capture', '/v1/events', '/v1/extension/token', '/v1/auth/stepup/passkey', '/v1/drafts/1/publish']) expect((await call('POST', u, {}, {})).status).toBe(401);
  });
});
// ID-01 and ID-02 (NIST SP 800-63B-4 §4.2 and 4.6, OWASP ASVS 5.0 7.4 and 7.5.2): see where you are signed in, end any
// one of those sessions or all but this one after a fresh sign-in, and a recovery code ends every other session.
describe('ID-01 and ID-02: session controls', () => {
  const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0';
  const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const bearer = (t: string) => ({ authorization: `Bearer ${t}`, origin: '' });
  const stale = (u: U) => owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [u.id]);
  /** A second sign-in of `u`: a phone, as the database's own sign-in function starts one, so the test knows its token. */
  const phone = async (u: U) => {
    const t = randomBytes(32).toString('base64url');
    await owner.query("SELECT app.create_session($1,$2,'MOBILE','Echo app on Android')", [u.id, createHash('sha256').update(t).digest()]);
    return t;
  };
  const list = async (ck: Record<string, string>, h: Record<string, string> = {}) => (await call('GET', '/v1/auth/sessions', ck, undefined, h)).body.sessions as
    { id: number; kind: string; label: string | null; current: boolean; createdAt: string; lastUsedAt: string; expiresAt: string }[];
  const web = async () => {
    const handle = `w_${++n}`, r = await call('POST', '/v1/dev/session', {}, { handle, country: 'IN', adult: true, terms: 1 }, { 'user-agent': FIREFOX_MAC });
    return { handle, id: r.body.userId as number, ck: { [S]: r.cookies[S]! } };
  };

  it('lists where you are signed in, this device first, with a coarse label and never the User-Agent or address', async () => {
    const a = await web(), other = await web();
    const ext = (await call('POST', '/v1/extension/token', a.ck, undefined, { 'user-agent': CHROME_WIN })).body.token as string;
    const tel = await phone(a);
    const s = await list(a.ck);
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ kind: 'WEB', label: 'Firefox on macOS', current: true });
    expect(s.slice(1).map((x) => [x.kind, x.label, x.current]).sort()).toEqual([['EXTENSION', 'Echo extension in Chrome', false], ['MOBILE', 'Echo app on Android', false]]);
    for (const x of s) expect(Date.parse(x.expiresAt)).toBeGreaterThan(Date.parse(x.createdAt));
    expect((await list(other.ck)).map((x) => x.label)).toEqual(['Firefox on macOS']); // only your own
    const exported = (await call('GET', '/v1/export', a.ck)).body.sessions as { device: string | null; last_used_at: string }[];
    expect(exported.map((x) => x.device).sort()).toEqual(['Echo app on Android', 'Echo extension in Chrome', 'Firefox on macOS']);
    const cols = (await owner.query('SELECT to_jsonb(s)::text j FROM app.sessions s WHERE user_id = $1', [a.id])).rows.map((r) => r.j as string).join(' ');
    expect(cols).not.toMatch(/Mozilla|Gecko|AppleWebKit|133\.0|131\.0|127\.0\.0\.1/);
    // The phone sees the same list with itself first; the extension cannot read it at all.
    expect((await list({}, bearer(tel)))[0]).toMatchObject({ kind: 'MOBILE', current: true });
    expect((await call('GET', '/v1/auth/sessions', {}, undefined, { authorization: `Bearer ${ext}`, origin: 'chrome-extension://abc' })).status).toBe(403);
    expect((await call('GET', '/v1/auth/sessions')).status).toBe(401);
  });
  it('ends one session after a fresh sign-in; another person\'s session id is "not found" and stays signed in', async () => {
    const a = await web(), b = await web(), tel = await phone(a), theirs = await phone(b);
    const telId = (await list(a.ck)).find((x) => !x.current)!.id, theirId = (await list({}, bearer(theirs)))[0]!.id, mine = (await list(a.ck))[0]!.id;
    await stale(a);
    expect((await call('DELETE', `/v1/auth/sessions/${telId}`, a.ck)).body.error).toBe('STEP_UP');
    await owner.query('UPDATE app.sessions SET auth_at = now() WHERE user_id=$1', [a.id]);
    expect((await call('DELETE', `/v1/auth/sessions/${theirId}`, a.ck)).body.error).toBe('NOT_FOUND');
    expect((await call('GET', '/v1/me', {}, undefined, bearer(theirs))).status).toBe(200);
    expect((await call('DELETE', `/v1/auth/sessions/${mine}`, a.ck)).body.error).toBe('CURRENT_SESSION');
    expect((await call('DELETE', `/v1/auth/sessions/${telId}`, a.ck)).status).toBe(200);
    expect((await call('GET', '/v1/me', {}, undefined, bearer(tel))).status).toBe(401);
    expect((await call('DELETE', `/v1/auth/sessions/${telId}`, a.ck)).body.error).toBe('NOT_FOUND');
    expect((await call('DELETE', '/v1/auth/sessions/x', a.ck)).status).toBe(400);
    expect((await list(a.ck)).map((x) => x.current)).toEqual([true]);
    expect((await owner.query("SELECT payload FROM app.audit_chain WHERE action = 'SESSION_REVOKED' AND actor_id = $1", [a.id])).rows).toEqual([{ payload: { session: telId, kind: 'MOBILE' } }]);
  });
  it('"sign out everywhere else" ends every other session, its pushes with it, and keeps this one', async () => {
    const a = await web(), b = await web(), tel = await phone(a), keep = await phone(b);
    await call('POST', '/v1/extension/token', a.ck);
    expect((await call('POST', '/v1/push/tokens', {}, { token: `ExponentPushToken[${randomBytes(12).toString('hex')}]`, platform: 'ios' }, bearer(tel))).status).toBe(200);
    await stale(a);
    expect((await call('POST', '/v1/auth/sessions/revoke-others', a.ck)).body.error).toBe('STEP_UP');
    await owner.query('UPDATE app.sessions SET auth_at = now() WHERE user_id=$1', [a.id]);
    expect((await call('POST', '/v1/auth/sessions/revoke-others', a.ck)).body).toEqual({ ended: 2 });
    expect((await call('GET', '/v1/me', {}, undefined, bearer(tel))).status).toBe(401);
    expect((await call('GET', '/v1/me', a.ck)).status).toBe(200);
    expect((await list(a.ck)).map((x) => x.current)).toEqual([true]);
    expect((await owner.query('SELECT count(*)::int n FROM app.push_tokens WHERE user_id=$1', [a.id])).rows[0].n).toBe(0);
    expect((await call('GET', '/v1/me', {}, undefined, bearer(keep))).status).toBe(200); // nobody else is signed out
    expect((await call('POST', '/v1/auth/sessions/revoke-others', a.ck)).body).toEqual({ ended: 0 });
  });
  it('a recovery code signs out every other session, phones and extensions included, and gives ten new codes', async () => {
    const a = await web(), tel = await phone(a);
    const ext = (await call('POST', '/v1/extension/token', a.ck)).body.token as string;
    const codes = (await call('POST', '/v1/auth/recovery', a.ck, {})).body.codes as string[];
    const r = await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: codes[2] }, { 'user-agent': CHROME_WIN });
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toMatch(/no-store/);
    for (const [ck, h] of [[a.ck, {}], [{}, bearer(tel)]] as const) expect((await call('GET', '/v1/me', ck, undefined, h)).status).toBe(401);
    expect((await call('POST', '/v1/capture', {}, { url: 'https://youtu.be/abcdef1', title: 'V' }, { authorization: `Bearer ${ext}`, origin: 'chrome-extension://abc' })).status).toBe(401);
    const now = { [S]: r.cookies[S]! };
    expect((await list(now)).map((x) => [x.label, x.current])).toEqual([['Chrome on Windows', true]]);
    // A new code works once, and in turn ends the session the first recovery started.
    const again = await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: r.body.codes[0], client: 'mobile' });
    expect(again.status).toBe(200);
    expect((await call('GET', '/v1/me', now)).status).toBe(401);
  });
  it('records when a session was last used, at most once in five minutes', async () => {
    const a = await web();
    const used = async () => new Date((await owner.query('SELECT last_used_at FROM app.sessions WHERE user_id=$1', [a.id])).rows[0].last_used_at).getTime();
    await owner.query("UPDATE app.sessions SET last_used_at = now() - interval '1 hour' WHERE user_id=$1", [a.id]);
    await call('GET', '/v1/me', a.ck);
    expect(Date.now() - (await used())).toBeLessThan(60_000);
    await owner.query("UPDATE app.sessions SET last_used_at = now() - interval '4 minutes' WHERE user_id=$1", [a.id]);
    const before = await used();
    await call('GET', '/v1/me', a.ck);
    expect(await used()).toBe(before);
  });
});
describe('OAuth PKCE', () => {
  const start = async (ck = {}, q = '') => {
    const r = await call('GET', `/v1/auth/oauth/start${q}`, ck), u = new URL(String(r.headers.location));
    idpState.challenge = u.searchParams.get('code_challenge')!;
    return { flow: { [F]: r.cookies[F]! }, p: u.searchParams };
  };
  const back = (flow: object, state: string, ck = {}) => call('GET', `/v1/auth/oauth/callback?code=c&state=${state}`, { ...ck, ...flow });
  const reset = (claims: object) => { Object.assign(idpState, { claims, key: 'good', aud: 'client' }); };
  // The security event a response was logged as (review of slice 2, L1), or null when it was none.
  const logged = async (r: Res) => { await app.securityLog.idle(); return ((await owner.query('SELECT event_type FROM app.security_events WHERE request_id = $1', [r.headers['x-request-id']])).rows[0]?.event_type ?? null) as string | null; };
  const signUp = async (sub: string) => {
    const s = await start(); reset({ sub, nonce: s.p.get('nonce') });
    const r = await back(s.flow, s.p.get('state')!);
    expect(r.headers.location).toBe('/#finish');
    expect(await logged(r)).toBeNull(); // no one is signed in yet; the sign-up is logged by finish
    const done = await call('POST', '/v1/auth/oauth/finish', { [F]: r.cookies[F]! }, { handle: `o_${++n}`, country: 'IN', adult: true, terms: 1 });
    expect(done.status).toBe(200);
    expect(await logged(done)).toBe('SIGN_UP');
    return { [S]: done.cookies[S]! };
  };
  it('signs up, then signs back in to the same account', async () => {
    const ck = await signUp('s1');
    const s = await start(); expect(s.p.get('code_challenge_method')).toBe('S256');
    reset({ sub: 's1', nonce: s.p.get('nonce') });
    const r = await back(s.flow, s.p.get('state')!);
    expect(r.headers.location).toBe('/');
    expect(await logged(r)).toBe('SIGN_IN');
    expect((await call('GET', '/v1/me', { [S]: r.cookies[S]! })).body.userId).toBe((await call('GET', '/v1/me', ck)).body.userId);
  });
  it.each([
    ['wrong state', {}, 'bad'], ['wrong nonce', { claims: { sub: 'a', nonce: 'zz' } }, ''], ['wrong key', { key: 'bad' }, ''], ['wrong audience', { aud: 'other' }, ''],
    ['wrong verifier', { challenge: 'zz' }, ''], ['no subject', { claims: {} }, ''],
  ])('refuses %s', async (_n, over, state) => {
    const s = await start(); reset({ sub: 'a', nonce: s.p.get('nonce') }); Object.assign(idpState, over);
    const r = await back(s.flow, state || s.p.get('state')!);
    expect([r.status, r.cookies[S]]).toEqual([400, undefined]);
  });
  it('a callback works once and only in the browser that started it', async () => {
    await signUp('s2');
    const s = await start(); reset({ sub: 's2', nonce: s.p.get('nonce') });
    expect((await back({}, s.p.get('state')!)).body.error).toBe('FLOW_EXPIRED');
    expect((await back(s.flow, s.p.get('state')!)).status).toBe(303);
    expect((await back(s.flow, s.p.get('state')!)).body.error).toBe('FLOW_EXPIRED');
  });
  it('step-up needs the same account and a recent sign-in', async () => {
    const ck = await signUp('s3'); await signUp('s4');
    const old = () => owner.query("UPDATE app.sessions SET auth_at = now() - interval '1 hour'");
    // Each answer with the event it was logged as: a step-up is never a sign-in, and its failures are STEP_UP_FAILED,
    // which the per-person STEP_UP_FAILURES rule counts (review of slice 2, L1).
    const go = async (claims: object, state?: string) => { await old(); const s = await start(ck, '?stepup=1'); expect(s.p.get('max_age')).toBe('0'); reset({ ...claims, nonce: s.p.get('nonce') });
      const r = await back(s.flow, state ?? s.p.get('state')!, ck); return [r.status, await logged(r)]; };
    const t = Math.floor(Date.now() / 1000);
    expect(await go({ sub: 's4', auth_time: t })).toEqual([403, 'STEP_UP_FAILED']);
    expect(await go({ sub: 's3', auth_time: t - 4000 })).toEqual([403, 'STEP_UP_FAILED']);
    expect(await go({ sub: 's3' })).toEqual([403, 'STEP_UP_FAILED']);
    expect(await go({ sub: 's3', auth_time: t }, 'wrong')).toEqual([400, 'STEP_UP_FAILED']);
    expect((await call('GET', '/v1/export', ck)).body.error).toBe('STEP_UP');
    expect(await go({ sub: 's3', auth_time: t })).toEqual([303, 'STEP_UP']);
    expect((await call('GET', '/v1/export', ck)).status).toBe(200);
  });
});
describe('block, mute and report over HTTP', () => {
  const pair = async () => { const a = await user(), b = await user(); await call('POST', '/v1/circle', a.ck, { handle: b.handle }); await call('POST', '/v1/circle', b.ck, { handle: a.handle }); return [a, b] as const; };
  it('mute hides a person from my feed and threads only', async () => {
    const [a, b] = await pair(); await publish(a);
    const feed = async (u: U) => (await call('GET', '/v1/feed', u.ck)).body.items as { entityId: number; cards: { userId: number }[] }[];
    const item = (await feed(b))[0]!;
    expect(item.cards[0]!.userId).toBe(a.id);
    await call('POST', `/v1/threads/${item.entityId}`, a.ck, { body: 'mine' });
    expect((await call('POST', '/v1/mutes', b.ck, { userId: a.id })).status).toBe(200);
    expect(await feed(b)).toEqual([]);
    expect((await call('GET', `/v1/threads/${item.entityId}`, b.ck)).body.messages).toEqual([]);
    expect((await feed(a)).length).toBe(1);
    expect((await call('GET', '/v1/safety', b.ck)).body).toEqual({ blocked: [], muted: [{ id: a.id, handle: a.handle }] });
    await call('DELETE', `/v1/mutes/${a.id}`, b.ck);
    expect((await feed(b)).length).toBe(1);
  });
  it('block disconnects, and the blocked person cannot add back', async () => {
    const [a, b] = await pair();
    expect((await call('POST', '/v1/blocks', a.ck, { userId: b.id })).status).toBe(200);
    expect((await call('GET', '/v1/circle', a.ck)).body.people).toEqual([]);
    expect((await call('POST', '/v1/circle', b.ck, { handle: a.handle })).body.error).toBe('NO_SUCH_PERSON');
    expect((await call('GET', '/v1/safety', a.ck)).body.blocked).toEqual([{ id: b.id, handle: b.handle }]);
    expect((await call('POST', '/v1/blocks', (await user()).ck, { userId: a.id })).body.error).toBe('NO_SUCH_PERSON');
  });
  it('reports go in, and bad ones are refused', async () => {
    const [a, b] = await pair(); await publish(a);
    const card = (await call('GET', '/v1/feed', b.ck)).body.items[0].cards[0].cardId;
    expect((await call('POST', '/v1/reports', b.ck, { kind: 'CARD', id: card, reason: 'SPAM', note: 'ads' })).status).toBe(200);
    expect((await call('POST', '/v1/reports', b.ck, { kind: 'CARD', id: card, reason: 'NOPE' })).status).toBe(400);
    expect((await call('POST', '/v1/reports', (await user()).ck, { kind: 'CARD', id: card, reason: 'SPAM' })).body.error).toBe('NOT_FOUND');
    expect((await owner.query('SELECT reason, note FROM app.reports WHERE reporter_id=$1', [b.id])).rows).toEqual([{ reason: 'SPAM', note: 'ads' }]);
  });
});
describe('limits and edges', () => {
  it('limits every class, per person', async () => {
    const T: [number, number] = [3, 3600];
    const tight = buildServer({ pool, origin: ORIGIN, devAuth: true, limits: { auth: BIG, read: T, write: T, capture: T, events: T, account: T, message: T, report: T, social: T, privacy: T, publish: T } });
    const a = await user(), b = await user();
    const hit = async (u: U, method: 'GET' | 'POST' | 'PUT', url: string) => (await tight.inject({ method, url, headers: { origin: ORIGIN, cookie: `${S}=${u.ck[S]}` }, ...(method === 'GET' ? {} : { payload: {} }) })).statusCode;
    // The shared counters already hold this user's set-up write, so count from a clean slate.
    await owner.query('DELETE FROM app.rate_windows');
    for (const [m, u] of [['GET', '/v1/me'], ['PUT', '/v1/privacy'], ['POST', '/v1/capture'], ['POST', '/v1/events'], ['GET', '/v1/export'], ['POST', '/v1/threads/1'], ['POST', '/v1/reports'],
      ['POST', '/v1/blocks'], ['POST', '/v1/drafts/1/publish']] as const) {
      const r: number[] = [];
      for (let i = 0; i < 4; i++) r.push(await hit(a, m, u));
      expect(r.slice(0, 3)).not.toContain(429); expect(r[3]).toBe(429);
      expect(await hit(b, m, u)).not.toBe(429);
    }
    await tight.close();
  });
  it('limits sign-in by address', async () => {
    await owner.query('DELETE FROM app.rate_windows');
    const tight = buildServer({ pool, origin: ORIGIN, limits: { auth: [2, 3600] } });
    const r: number[] = [];
    for (let i = 0; i < 3; i++) r.push((await tight.inject({ method: 'POST', url: '/v1/auth/passkey/login/options', headers: { origin: ORIGIN } })).statusCode);
    expect(r).toEqual([200, 200, 429]);
    await tight.close();
  });
  it('limits every sign-in route: each one answers 429 past the auth limit (CodeQL js/missing-rate-limiting)', async () => {
    // Every route of the identity module that a person can reach before or while signing in. If one loses its
    // rate:'auth' it falls back to the write class, which is unlimited here, so it stops answering 429.
    const AUTH = ['GET /v1/auth/oauth/callback', 'GET /v1/auth/oauth/start', 'POST /v1/auth/oauth/finish', 'POST /v1/auth/passkey/add/options',
      'POST /v1/auth/passkey/add/verify', 'POST /v1/auth/passkey/login/options', 'POST /v1/auth/passkey/login/verify', 'POST /v1/auth/passkey/register/options',
      'POST /v1/auth/passkey/register/verify', 'POST /v1/auth/recovery/use', 'POST /v1/auth/stepup/passkey', 'POST /v1/dev/session', 'POST /v1/dev/stepup'];
    const base = `http://localhost:${(idp.server.address() as { port: number }).port}`;
    const others = Object.fromEntries(['read', 'write', 'capture', 'events', 'account', 'message', 'report', 'social', 'privacy', 'publish'].map((k) => [k, BIG]));
    const tight = buildServer({ pool, origin: ORIGIN, devAuth: true, limits: { ...others, auth: [2, 3600] },
      oauth: { issuer: base, clientId: 'client', authorizationEndpoint: `${base}/authorize`, tokenEndpoint: `${base}/token`, jwksUri: `${base}/jwks` } });
    await tight.ready();
    const rated = tight.routeTable.filter((r) => r.config?.rate === 'auth').map((r) => `${r.method} ${r.url}`).sort();
    expect(rated).toEqual(AUTH);
    for (const route of AUTH) {
      const [method, url] = route.split(' ') as ['GET' | 'POST', string];
      await owner.query('DELETE FROM app.rate_windows');
      const r: number[] = [];
      for (let i = 0; i < 3; i++) r.push((await tight.inject({ method, url, headers: { origin: ORIGIN }, ...(method === 'POST' ? { payload: {} } : {}) })).statusCode);
      expect([route, r[0] === 429 || r[1] === 429, r[2]]).toEqual([route, false, 429]);
    }
    await tight.close();
  });
  it('refuses minors, extra fields, bad ids and unknown people', async () => {
    const a = await user();
    expect((await call('POST', '/v1/dev/session', {}, { handle: 'kid1', country: 'IN', adult: false, terms: 1 })).status).toBe(400);
    expect((await call('POST', '/v1/auth/passkey/register/options', {}, { handle: 'kid1', country: 'IN' })).status).toBe(400);
    expect((await call('POST', '/v1/capture', a.ck, { url: 'https://x', title: 'a', category: 'MUSIC' })).status).toBe(400);
    expect((await call('DELETE', '/v1/drafts/1%20OR%201=1', a.ck)).status).toBe(400);
    expect((await call('POST', '/v1/circle', a.ck, { handle: 'nobody_here' })).body.error).toBe('NO_SUCH_PERSON');
    expect((await call('POST', '/v1/circle', a.ck, { handle: a.handle })).status).toBe(404);
  });
  it('forged passkey responses fail', async () => {
    const o = await call('POST', '/v1/auth/passkey/login/options');
    expect((await call('POST', '/v1/auth/passkey/login/verify', { [F]: o.cookies[F]! }, { id: 'x', rawId: 'x', type: 'public-key', response: {}, clientExtensionResults: {} })).status).toBe(401);
    const r = await call('POST', '/v1/auth/passkey/register/options', {}, { handle: `p_${++n}`, country: 'IN', adult: true, terms: 1 });
    expect((await call('POST', '/v1/auth/passkey/register/verify', { [F]: r.cookies[F]! }, { id: 'x' })).status).toBe(400);
  });
  it('has no dev sign-in unless enabled', async () => {
    const prod = buildServer({ pool, origin: ORIGIN });
    expect((await prod.inject({ method: 'POST', url: '/v1/dev/session', headers: { origin: ORIGIN }, payload: { handle: 'abc', country: 'IN', adult: true, terms: 1 } })).statusCode).not.toBe(200);
    const a = await user();
    expect((await prod.inject({ method: 'POST', url: '/v1/dev/stepup', headers: { origin: ORIGIN, cookie: `${S}=${a.ck[S]}` }, payload: {} })).statusCode).toBe(404);
    await owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [a.id]);
    expect((await call('GET', '/v1/me', a.ck)).body.fresh).toBe(false);
    expect((await call('POST', '/v1/dev/stepup', a.ck, {})).status).toBe(200);
    expect((await call('GET', '/v1/me', a.ck)).body.fresh).toBe(true);
    await prod.close();
  });
});

describe('sprint 1: terms', () => {
  it('sign-up needs the current terms version', async () => {
    for (const terms of [undefined, 0, 2]) expect((await call('POST', '/v1/dev/session', {}, { handle: `x_${++n}`, country: 'IN', adult: true, ...(terms === undefined ? {} : { terms }) })).status).toBe(400);
    const a = await user();
    expect((await call('GET', '/v1/me', a.ck)).body.needsTerms).toBe(false);
    expect((await owner.query('SELECT terms_version FROM app.users WHERE user_id=$1', [a.id])).rows[0].terms_version).toBe(1);
  });
  it('people who accepted older terms are asked again, and accepting is recorded', async () => {
    const a = await user();
    await owner.query('UPDATE app.users SET terms_version = 0 WHERE user_id=$1', [a.id]);
    expect((await call('GET', '/v1/me', a.ck)).body.needsTerms).toBe(true);
    expect((await call('POST', '/v1/terms', a.ck, { version: 0 })).status).toBe(400);
    expect((await call('POST', '/v1/terms', a.ck, { version: 1 })).status).toBe(200);
    expect((await call('GET', '/v1/me', a.ck)).body.needsTerms).toBe(false);
    expect((await owner.query("SELECT 1 FROM app.audit_chain WHERE actor_id=$1 AND action='TERMS'", [a.id])).rowCount).toBe(1);
  });
});
describe('sprint 1: recovery codes', () => {
  it('ten codes, shown once, stored hashed, each works once', async () => {
    const a = await user();
    const { codes } = (await call('POST', '/v1/auth/recovery', a.ck, {})).body as { codes: string[] };
    expect(codes).toHaveLength(10); expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    const stored = (await owner.query('SELECT code_hash FROM app.recovery_codes WHERE user_id=$1', [a.id])).rows.map((r) => (r.code_hash as Buffer).toString('hex'));
    expect(stored.sort()).toEqual(codes.map((c) => createHash('sha256').update(c).digest('hex')).sort());
    expect((await call('POST', '/v1/auth/recovery/use', {}, { handle: (await user()).handle, code: codes[0] })).body.error).toBe('RECOVERY_REJECTED');
    const typed = codes[0]!.toLowerCase().replace(/-/g, ' ');
    const r = await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: typed });
    expect(r.status).toBe(200);
    const me = (await call('GET', '/v1/me', { [S]: r.cookies[S]! })).body;
    expect(me.userId).toBe(a.id); expect(me.fresh).toBe(true);
    expect((await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: codes[0] })).body.error).toBe('RECOVERY_REJECTED');
    // ID-02: ten new codes replace all the old ones, so the rest of the old sheet no longer works.
    expect(r.body.codes).toHaveLength(10); expect(r.body.codes.filter((c: string) => codes.includes(c))).toEqual([]);
    expect((await call('GET', '/v1/auth/recovery', { [S]: r.cookies[S]! })).body.unused).toBe(10);
    expect((await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: codes[1] })).body.error).toBe('RECOVERY_REJECTED');
    expect((await owner.query("SELECT count(*)::int n FROM app.audit_chain WHERE action='RECOVERY_CODE_USED' AND payload->>'user' = $1", [String(a.id)])).rows[0].n).toBe(1);
  });
  it('new codes need step-up and replace the old ones; phones get a token', async () => {
    const a = await user();
    const old = (await call('POST', '/v1/auth/recovery', a.ck, {})).body.codes as string[];
    const fresh = (await call('POST', '/v1/auth/recovery', a.ck, {})).body.codes as string[];
    expect((await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: old[1] })).body.error).toBe('RECOVERY_REJECTED');
    await owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [a.id]);
    expect((await call('POST', '/v1/auth/recovery', a.ck, {})).body.error).toBe('STEP_UP');
    expect((await call('POST', '/v1/auth/passkey/add/options', a.ck, {})).body.error).toBe('STEP_UP');
    const m = await call('POST', '/v1/auth/recovery/use', {}, { handle: a.handle, code: fresh[1], client: 'mobile' }, { 'user-agent': 'Echo/1 CFNetwork/1568 Darwin/24.0.0' });
    expect(m.body.token).toMatch(/^[\w-]{43}$/); expect(m.body.codes).toHaveLength(10);
    expect((await call('GET', '/v1/me', {}, undefined, { authorization: `Bearer ${m.body.token}` })).body.userId).toBe(a.id);
    expect((await owner.query('SELECT kind, label FROM app.sessions WHERE user_id=$1', [a.id])).rows).toEqual([{ kind: 'MOBILE', label: 'Echo app on iPhone' }]);
  });
});
describe('sprint 1: moderation queue', () => {
  const pair = async () => { const a = await user(), b = await user(); await call('POST', '/v1/circle', a.ck, { handle: b.handle }); await call('POST', '/v1/circle', b.ck, { handle: a.handle }); return [a, b] as const; };
  it('only moderators read and decide reports; acting removes the card and is audited', async () => {
    const [a, b] = await pair(), mod = await user(); await publish(a);
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [mod.id]);
    const card = (await call('GET', '/v1/feed', b.ck)).body.items[0].cards[0].cardId;
    await call('POST', '/v1/reports', b.ck, { kind: 'CARD', id: card, reason: 'HATE' });
    expect((await call('GET', '/v1/ops/reports', b.ck)).status).toBe(403);
    expect((await call('GET', '/v1/me', mod.ck)).body.moderator).toBe(true);
    const q = (await call('GET', '/v1/ops/reports', mod.ck)).body.reports as { id: number; target: string; reason: string }[];
    const mine = q.find((x) => x.target === a.handle)!;
    expect(mine.reason).toBe('HATE');
    expect((await call('POST', `/v1/ops/reports/${mine.id}`, b.ck, { action: 'ACT' })).status).toBe(403);
    await owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [mod.id]);
    expect((await call('POST', `/v1/ops/reports/${mine.id}`, mod.ck, { action: 'ACT' })).body.error).toBe('STEP_UP');
    await owner.query('UPDATE app.sessions SET auth_at = now() WHERE user_id=$1', [mod.id]);
    expect((await call('POST', `/v1/ops/reports/${mine.id}`, mod.ck, { action: 'ACT', note: 'hate' })).status).toBe(200);
    expect((await owner.query('SELECT 1 FROM app.published_cards WHERE card_id=$1', [card])).rowCount).toBe(0);
    expect((await owner.query('SELECT status, resolved_by FROM app.reports WHERE report_id=$1', [mine.id])).rows[0]).toEqual({ status: 'ACTIONED', resolved_by: String(mod.id) });
    expect(((await call('GET', '/v1/ops/reports', mod.ck)).body.reports as { id: number }[]).some((x) => x.id === mine.id)).toBe(false);
    expect((await call('POST', `/v1/ops/reports/${mine.id}`, mod.ck, { action: 'DISMISS' })).status).toBe(404);
    expect((await owner.query("SELECT app.audit_verify('MODERATION') ok")).rows[0].ok).toBe(true);
  });
  it('a moderator never sees or decides a report about themselves', async () => {
    const [a, b] = await pair();
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [a.id]);
    await call('POST', '/v1/reports', b.ck, { kind: 'USER', id: a.id, reason: 'SPAM' });
    const id = Number((await owner.query('SELECT report_id FROM app.reports WHERE reporter_id=$1', [b.id])).rows[0].report_id);
    expect(((await call('GET', '/v1/ops/reports', a.ck)).body.reports as { id: number }[]).some((x) => x.id === id)).toBe(false);
    expect((await call('POST', `/v1/ops/reports/${id}`, a.ck, { action: 'DISMISS' })).status).toBe(403);
  });
});
describe('sprint 1: complete export', () => {
  it('has a section for every table that holds a person\'s data, and leaks no secrets', async () => {
    const a = await user(), b = await user();
    await call('POST', '/v1/circle', a.ck, { handle: b.handle }); await call('POST', '/v1/circle', b.ck, { handle: a.handle });
    await publish(a); await call('POST', '/v1/events', a.ck, { events: [ev()] }); await call('POST', '/v1/auth/recovery', a.ck, {});
    await call('POST', '/v1/reports', a.ck, { kind: 'USER', id: b.id, reason: 'SPAM' }); await call('POST', '/v1/mutes', a.ck, { userId: b.id });
    const tables = (await owner.query(`SELECT c.relname t FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND (
      EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid = 'app.users'::regclass)
      OR EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.oid AND x.attname = 'user_id' AND NOT x.attisdropped))`)).rows.map((r) => r.t as string);
    expect(tables.length).toBeGreaterThan(15);
    const e = (await call('GET', '/v1/export', a.ck)).body;
    for (const t of tables) expect(Object.keys(e), t).toContain(t);
    expect(e.users.handle).toBe(a.handle);
    expect(e.inner_circle).toEqual(expect.arrayContaining([{ handle: b.handle, sees_my_cards: true }, { handle: b.handle, sees_my_cards: false }])); expect(e.published_cards).toHaveLength(1);
    expect(e.reports).toHaveLength(1); expect(e.mutes).toEqual([expect.objectContaining({ handle: b.handle })]);
    expect(e.recovery_codes).toEqual({ unused: 10 }); expect(e.sessions.length).toBeGreaterThan(0); expect(e.audit_chain.length).toBeGreaterThan(0);
    expect(JSON.stringify(e)).not.toMatch(/token_hash|code_hash|public_key/);
  });
});
describe('sprint 1: operations', () => {
  it('liveness does not touch the database; readiness does', async () => {
    const dead = new pg.Pool({ host: join(tmpdir(), 'no-such-socket'), connectionTimeoutMillis: 500 });
    const s = buildServer({ pool: dead, origin: ORIGIN });
    expect((await s.inject({ url: '/healthz' })).statusCode).toBe(200);
    expect((await s.inject({ url: '/readyz' })).statusCode).toBe(503);
    expect((await app.inject({ url: '/readyz' })).statusCode).toBe(200);
    await s.close(); await dead.end();
  });
  it('every response has a request id; a sensible incoming one is kept', async () => {
    const r1 = await app.inject({ url: '/healthz' }), r2 = await app.inject({ url: '/healthz', headers: { 'x-request-id': 'abc-123-def' } });
    const r3 = await app.inject({ url: '/healthz', headers: { 'x-request-id': 'bad id <x>' } });
    expect(String(r1.headers['x-request-id'])).toMatch(/^[0-9a-f-]{36}$/); expect(r2.headers['x-request-id']).toBe('abc-123-def');
    expect(String(r3.headers['x-request-id'])).toMatch(/^[0-9a-f-]{36}$/);
  });
  it('logs record path, status and id, never secrets, addresses or query strings', async () => {
    const lines: string[] = [];
    const s = buildServer({ pool, origin: ORIGIN, devAuth: true, limits: { auth: BIG, read: BIG }, log: { write: (l) => { lines.push(l); } } });
    const a = await user();
    await s.inject({ url: '/v1/me?code=SECRETCODE123&state=abc', headers: { cookie: `${S}=${a.ck[S]}`, 'x-forwarded-for': '203.0.113.9', 'x-request-id': 'trace-me-123' } });
    await s.inject({ url: '/v1/me', headers: { authorization: `Bearer ${'A'.repeat(43)}` } });
    const out = lines.join('');
    expect(out).toContain('"path":"/v1/me"'); expect(out).toContain('trace-me-123'); expect(out).toContain('"status":200');
    for (const bad of ['SECRETCODE123', a.ck[S]!, 'Bearer', 'AAAAAAAAAA', '203.0.113.9', '127.0.0.1', 'state=abc']) expect(out).not.toContain(bad);
    const err = Object.assign(new Error('duplicate key'), { code: '23505', detail: 'Key (handle)=(alice) already exists.' });
    expect(JSON.stringify(LOG_SERIALIZERS.err(err))).not.toContain('alice');
    await s.close();
  });
  it('sends HSTS preload, and security.txt (RFC 9116) with a contact and a policy on every server (PG-01)', async () => {
    expect(String((await app.inject({ url: '/healthz' })).headers['strict-transport-security'])).toBe('max-age=63072000; includeSubDomains; preload');
    // Unconfigured: GitHub's private vulnerability reporting, and the policy this server serves.
    const d = await app.inject({ url: '/.well-known/security.txt' });
    expect(d.statusCode).toBe(200);
    const fields = Object.fromEntries(d.body.trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 2)]));
    expect(fields).toMatchObject({ Contact: 'https://github.com/Chiranjeevi560/echo/security/advisories/new', Policy: `${ORIGIN}/security-policy`,
      'Preferred-Languages': 'en', Canonical: `${ORIGIN}/.well-known/security.txt` });
    const days = (Date.parse(fields.Expires!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(179); expect(days).toBeLessThan(366); // RFC 9116: less than a year ahead
    const s = buildServer({ pool, origin: ORIGIN, securityContact: 'mailto:security@echo.test', securityPolicy: 'https://echo.test/policy' });
    const r = await s.inject({ url: '/.well-known/security.txt' });
    expect(r.headers['content-type']).toMatch(/^text\/plain/);
    expect(r.body).toMatch(/^Contact: mailto:security@echo\.test\nExpires: \d{4}-.*\nPolicy: https:\/\/echo\.test\/policy\n/);
    await s.close();
    expect(() => buildServer({ pool, origin: ORIGIN, securityContact: 'http://insecure' })).toThrow(/mailto: or https:/);
    expect(() => buildServer({ pool, origin: ORIGIN, securityContact: 'mailto:' })).toThrow(/mailto: or https:/);
    expect(() => buildServer({ pool, origin: ORIGIN, securityPolicy: 'http://echo.test/policy' })).toThrow(/https:/);
  });
  it('serves the disclosure policy with safe harbour and its promises, from SECURITY.md (PG-01, PG-02)', async () => {
    const r = await app.inject({ url: '/security-policy' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/markdown/);
    expect(r.body).toBe(readFileSync('SECURITY.md', 'utf8'));
    for (const promise of ['## Safe harbour', 'we consider your research authorised', 'within **3 business days**', 'within **30 days** for critical and high', 'than **90 days**, you may publish', 'security/advisories/new'])
      expect(r.body).toContain(promise);
  });
  it('serves public pages without their extension', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'echoweb-'));
    writeFileSync(join(dir, 'index.html'), 'app'); writeFileSync(join(dir, 'terms.html'), 'terms');
    const s = buildServer({ pool, origin: ORIGIN, webRoot: dir });
    expect((await s.inject({ url: '/terms' })).body).toBe('terms'); expect((await s.inject({ url: '/' })).body).toBe('app');
    await s.close();
  });
  it('the real server runs jobs, finishes a request in flight on SIGTERM, then exits cleanly', async () => {
    // Production needs a kept security-log key and an Indian region for the log (ADR 0019); without them it refuses to start.
    const env = { PATH: process.env.PATH, NODE_ENV: 'production', ECHO_ORIGIN: ORIGIN, PORT: '0', DATABASE_URL: `postgresql://echo_api@${encodeURIComponent(db.dir)}/postgres`,
      ECHO_KMS_LOCAL_KEY: randomBytes(32).toString('base64url'), SECURITY_LOG_REGION: 'blr1' };
    await owner.query('DELETE FROM app.rate_windows'); // earlier tests in this file share the sign-in limit
    const child = spawn(process.execPath, ['apps/api/src/main.ts'], { env });
    let out = '';
    child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { out += d.toString(); });
    const exited = new Promise<number | null>((r) => child.on('exit', (code) => r(code)));
    const until = async (re: RegExp) => { for (let i = 0; i < 200 && !re.test(out); i++) await new Promise((r) => setTimeout(r, 50)); return re.exec(out); };
    const port = Number((await until(/listening at http:\/\/[^:]+:(\d+)/))?.[1]);
    expect(port, out).toBeGreaterThan(0);
    expect(await until(/"job ran"/), out).not.toBeNull();
    // Start a request, send only half its body, then ask the server to stop.
    const res = new Promise<number>((resolve, reject) => {
      const req = request({ port, host: '127.0.0.1', method: 'POST', path: '/v1/auth/passkey/login/options', headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': 2 } },
        (r) => { r.resume(); resolve(r.statusCode ?? 0); });
      req.on('error', reject);
      req.write('{');
      setTimeout(() => { child.kill('SIGTERM'); setTimeout(() => req.end('}'), 300); }, 300);
    });
    expect(await res).toBe(200);
    expect(await exited).toBe(0);
    expect(out).toContain('"shutting down"'); expect(out).toContain('"stopped"');
  }, 30_000);
});

describe('wave 1.5: audit fixes', () => {
  const friends = async () => { const a = await user(), b = await user(); await call('POST', '/v1/circle', a.ck, { handle: b.handle }); await call('POST', '/v1/circle', b.ck, { handle: a.handle }); return [a, b] as const; };
  const postOn = async (u: U, track: string) => {
    for (let i = 0; i < 6; i++) await cap(u, `${track}w${i}`, `Warm ${i}`);
    for (let i = 0; i < 7; i++) await cap(u, track, `Track ${track}`);
    const d = (await drafts(u)).drafts.find((x: { title: string }) => x.title === `Track ${track}`);
    return call('POST', `/v1/drafts/${d.id}/publish`, u.ck, { theme: 'rings' });
  };
  it('server and database agree on the day across midnight (23:59 to 00:01 in Kolkata)', async () => {
    const a = await user();
    try {
      clock = new Date('2026-12-02T18:29:00Z'); // 23:59 on 2 December in Kolkata
      expect((await postOn(a, 'late')).status).toBe(200);
      expect((await owner.query('SELECT publish_day::text d, created_at FROM app.published_cards WHERE user_id=$1', [a.id])).rows[0])
        .toEqual({ d: '2026-12-02', created_at: new Date('2026-12-02T18:29:00Z') });
      expect((await owner.query('SELECT DISTINCT (captured_at AT TIME ZONE \'Asia/Kolkata\')::date::text d FROM app.captures WHERE user_id=$1', [a.id])).rows).toEqual([{ d: '2026-12-02' }]);
      expect((await drafts(a)).posted).toBe(true);
      clock = new Date('2026-12-02T18:31:00Z'); // 00:01 on 3 December
      expect(await drafts(a)).toEqual({ open: false, posted: false, drafts: [] });
      expect((await call('GET', '/v1/feed', a.ck)).body.items).toHaveLength(1); // yesterday's card is still within 72 hours
      clock = new Date('2026-12-03T15:30:00Z'); // 21:00 on 3 December: a new day, so a new card is allowed
      expect((await drafts(a)).posted).toBe(false);
      expect((await postOn(a, 'next')).status).toBe(200);
      expect((await owner.query('SELECT publish_day::text d FROM app.published_cards WHERE user_id=$1 ORDER BY card_id', [a.id])).rows.map((r) => r.d)).toEqual(['2026-12-02', '2026-12-03']);
    } finally { clock = NINE; }
  });
  it('the feed is paged with a stable cursor, 50 by default and never more than 100', async () => {
    const [a, b] = await friends();
    try {
      clock = new Date('2026-12-04T15:30:00Z');
      expect((await postOn(a, 'pa')).status).toBe(200); expect((await postOn(b, 'pb')).status).toBe(200);
      const all = (await call('GET', '/v1/feed', a.ck)).body;
      expect(all.items).toHaveLength(2); expect(all.nextCursor).toBeNull();
      const p1 = (await call('GET', '/v1/feed?limit=1', a.ck)).body;
      expect(p1.items).toHaveLength(1); expect(typeof p1.nextCursor).toBe('string');
      clock = new Date('2026-12-04T17:00:00Z'); // the next page is read later; the order must not change
      const p2 = (await call('GET', `/v1/feed?limit=1&cursor=${p1.nextCursor}`, a.ck)).body;
      expect([...p1.items, ...p2.items].map((i: { entityId: number }) => i.entityId)).toEqual(all.items.map((i: { entityId: number }) => i.entityId));
      expect(p2.nextCursor).toBeNull();
      for (const q of ['limit=0', 'limit=101', 'cursor=abc', 'cursor=1_1_1']) expect((await call('GET', `/v1/feed?${q}`, a.ck)).status).toBe(400);
    } finally { clock = NINE; }
  });
  it('the moderation queue is paged by report id', async () => {
    const mod = await user();
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [mod.id]);
    for (let i = 0; i < 3; i++) { const [a, b] = await friends(); await call('POST', '/v1/reports', b.ck, { kind: 'USER', id: a.id, reason: 'SPAM' }); }
    const full = (await call('GET', '/v1/ops/reports?limit=100', mod.ck)).body.reports.map((r: { id: number }) => r.id);
    expect(full.length).toBeGreaterThanOrEqual(3);
    const seen: number[] = []; let cursor: string | null = null;
    do {
      const r: { reports: { id: number }[]; nextCursor: string | null } = (await call('GET', `/v1/ops/reports?limit=2${cursor ? `&cursor=${cursor}` : ''}`, mod.ck)).body;
      expect(r.reports.length).toBeLessThanOrEqual(2);
      seen.push(...r.reports.map((x) => x.id)); cursor = r.nextCursor;
    } while (cursor);
    expect(seen).toEqual(full); expect([...seen].sort((x, y) => x - y)).toEqual(seen);
    expect((await call('GET', '/v1/ops/reports?limit=101', mod.ck)).status).toBe(400);
  });
  it('static pages never touch the database, and every sensitive write has its own rate class', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'echoweb-'));
    for (const f of ['index.html', 'terms.html', 'app.js']) writeFileSync(join(dir, f), 'x');
    const s = buildServer({ pool, origin: ORIGIN, webRoot: dir, securityContact: 'mailto:security@echo.test' });
    await owner.query('DELETE FROM app.rate_windows');
    for (const url of ['/', '/terms', '/app.js', '/.well-known/security.txt']) expect((await s.inject({ url })).statusCode).toBe(200);
    expect((await owner.query('SELECT count(*)::int n FROM app.rate_windows')).rows[0].n).toBe(0);
    await s.inject({ url: '/v1/me' });
    expect((await owner.query('SELECT count(*)::int n FROM app.rate_windows')).rows[0].n).toBe(1); // and the API still counts
    await s.close();
  });
  it('every UPDATE and DELETE in the routes names its owner, on top of row-level security', () => {
    const src = ['identity/http', 'identity/auth', 'privacy/http', 'ingestion/http', 'feed/http', 'safety/http', 'taste-graph/http'].map((m) => readFileSync(new URL(`../src/modules/${m}.ts`, import.meta.url), 'utf8')).join('\n');
    const writes = [...src.matchAll(/'((?:UPDATE|DELETE FROM) app\.[^']+)'/g)].map((m) => m[1]!);
    expect(writes.length).toBeGreaterThanOrEqual(7);
    for (const w of writes) expect([w, /app\.uid\(\)/.test(w)]).toEqual([w, true]);
  });
});

describe('wave 2A: API platform', () => {
  const idem = (u: U, method: 'POST' | 'PUT' | 'DELETE', url: string, key: string, payload?: object) => call(method, url, u.ck, payload, { 'idempotency-key': key });
  it('every error from every route is { error, message } with a code from the shared list', async () => {
    const { ERRORS } = await import('../../../packages/shared/src/contracts/errors.ts');
    const routes = app.routeTable.filter((r) => r.url.startsWith('/v1/') && !r.url.includes('/stream'));
    expect(routes.length).toBeGreaterThan(40);
    const signedIn = await user();
    for (const r of routes) {
      const url = r.url.replace(/:id/g, '999999999').replace(/:name/g, 'FF_NOPE');
      for (const [ck, headers] of [[{}, { origin: 'https://evil.test' }], [signedIn.ck, {}]] as const) {
        const res = await call(r.method as 'GET', url, ck, r.method === 'GET' ? undefined : { junk: true }, headers);
        if (res.status < 400) continue;
        expect([r.method, r.url, typeof res.body.error, res.body.message]).toEqual([r.method, r.url, 'string', ERRORS[res.body.error as keyof typeof ERRORS]]);
      }
    }
  });
  it('a database timeout becomes 503 UNAVAILABLE, not an internal error', async () => {
    const s = buildServer({ pool, origin: ORIGIN, limits: { read: BIG } });
    s.get('/v1/slow-probe', { config: { public: true } }, async () => { await pool.query("SELECT set_config('statement_timeout', '50ms', false); SELECT pg_sleep(1)"); return {}; });
    const r = await s.inject({ url: '/v1/slow-probe' });
    expect([r.statusCode, r.json()]).toEqual([503, { error: 'UNAVAILABLE', message: 'Echo is busy. Try again shortly.' }]);
    await s.close();
  });
  it('deprecation headers follow RFC 9745, 8594 and 8288, and bad notices are refused', async () => {
    const { addDeprecationHeaders } = await import('../src/infrastructure/http/deprecation.ts');
    const f = Fastify();
    f.get('/old', async (_q, rep) => { addDeprecationHeaders(rep, { deprecatedAt: new Date('2027-01-01T00:00:00Z'), sunsetAt: new Date('2027-07-01T00:00:00Z'), link: 'https://echo.app/changes/v2' }); return {}; });
    const r = await f.inject({ url: '/old' });
    expect([r.headers.deprecation, r.headers.sunset, r.headers.link]).toEqual(['@1798761600', 'Thu, 01 Jul 2027 00:00:00 GMT', '<https://echo.app/changes/v2>; rel="deprecation"; type="text/html"']);
    const bad = (n: object) => () => addDeprecationHeaders({ header: () => undefined } as never, n as never);
    expect(bad({ deprecatedAt: new Date(2), sunsetAt: new Date(1), link: 'https://x.y' })).toThrow(/after/);
    expect(bad({ deprecatedAt: new Date(1), sunsetAt: new Date(2), link: 'http://x.y' })).toThrow(/https/);
    await f.close();
  });
  it('an idempotency key replays the first response, refuses reuse for a different request, and is per person', async () => {
    const a = await user(), b = await user(), key = randomUUID();
    const first = await idem(a, 'PUT', '/v1/privacy', key, { ghost: true });
    const again = await idem(a, 'PUT', '/v1/privacy', key, { ghost: true });
    expect([again.status, again.body, again.headers['idempotent-replayed']]).toEqual([first.status, first.body, 'true']);
    expect((await idem(a, 'PUT', '/v1/privacy', key, { ghost: false })).body.error).toBe('IDEMPOTENCY_REUSED');
    const other = await idem(b, 'PUT', '/v1/privacy', key, { ghost: false }); // same key, another person: no replay of a's answer
    expect([other.status, other.body.ghost, other.headers['idempotent-replayed']]).toEqual([200, false, undefined]);
    for (const k of ['short', 'x'.repeat(65), 'bad key with spaces!!']) expect((await idem(a, 'PUT', '/v1/privacy', k, {})).body.error).toBe('BAD_REQUEST');
  });
  it('two racing requests with one key: exactly one runs', async () => {
    const [a, f] = await (async () => { const x = await user(), y = await user(); await call('POST', '/v1/circle', x.ck, { handle: y.handle }); await call('POST', '/v1/circle', y.ck, { handle: x.handle }); return [x, y] as const; })();
    await publish(f);
    const entity = (await call('GET', '/v1/feed', a.ck)).body.items[0].entityId, key = randomUUID();
    const rs = await Promise.all(Array.from({ length: 5 }, () => idem(a, 'POST', `/v1/threads/${entity}`, key, { body: 'once' })));
    expect(rs.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect((await owner.query("SELECT count(*)::int n FROM app.thread_messages WHERE user_id=$1 AND body='once'", [a.id])).rows[0].n).toBe(1);
  });
  it('responses holding secrets are never stored for replay', async () => {
    const a = await user(), key = randomUUID();
    const r1 = await idem(a, 'POST', '/v1/auth/recovery', key, {});
    expect(r1.body.codes).toHaveLength(10);
    expect((await owner.query('SELECT 1 FROM app.idempotency_keys WHERE user_id=$1', [a.id])).rowCount).toBe(0);
  });
  it('replays hold for random sequences of keys and bodies (property)', async () => {
    const fc = (await import('fast-check')).default;
    await fc.assert(fc.asyncProperty(fc.array(fc.tuple(fc.integer({ min: 0, max: 2 }), fc.boolean()), { minLength: 1, maxLength: 8 }), async (seq) => {
      const u = await user(), keys = [randomUUID(), randomUUID(), randomUUID()], firsts = new Map<number, { ghost: boolean; body: unknown }>();
      for (const [k, ghost] of seq) {
        const r = await idem(u, 'PUT', '/v1/privacy', keys[k]!, { ghost });
        const f = firsts.get(k);
        if (!f) { expect(r.status).toBe(200); firsts.set(k, { ghost, body: r.body }); }
        else if (f.ghost === ghost) expect(r.body).toEqual(f.body);
        else expect(r.body.error).toBe('IDEMPOTENCY_REUSED');
      }
    }), { numRuns: 15 });
  }, 60_000);
  it('devices are listed and unlinked by their owner only; sessions rebuild in order', async () => {
    const a = await user(), b = await user(), dev = randomUUID(), s1 = randomUUID();
    const sent = await call('POST', '/v1/events', a.ck, { events: [ev({ session_id: s1, type: 'SESSION_START', occurred_at: new Date(Date.now() - 60_000).toISOString() }), ev({ session_id: s1 })] }, { 'x-echo-device': dev });
    expect([sent.status, sent.body]).toEqual([200, { stored: 2 }]);
    expect((await call('GET', '/v1/devices', a.ck)).body.devices.map((d: { id: string }) => d.id)).toEqual([dev]);
    expect((await call('GET', '/v1/sessions', a.ck)).body.sessions).toMatchObject([{ id: s1, events: 2, types: ['SESSION_START', 'TAP'] }]);
    expect((await call('DELETE', `/v1/devices/${dev}`, b.ck)).status).toBe(404);
    expect((await call('DELETE', `/v1/devices/${dev}`, a.ck)).status).toBe(200);
    expect((await call('GET', '/v1/devices', a.ck)).body.devices).toEqual([]);
    expect((await call('DELETE', '/v1/devices/not-a-uuid', a.ck)).status).toBe(400);
  });
  it('push tokens register, move to the last person, and delete only for their owner', async () => {
    const a = await user(), b = await user(), t = 'ExponentPushToken[abcdefghijkl]';
    expect((await call('POST', '/v1/push/tokens', a.ck, { token: t, platform: 'ios' })).status).toBe(200);
    expect((await call('POST', '/v1/push/tokens', a.ck, { token: 'nope', platform: 'ios' })).status).toBe(400);
    await call('DELETE', '/v1/push/tokens', b.ck, { token: t });
    expect((await owner.query('SELECT user_id FROM app.push_tokens WHERE token=$1', [t])).rows[0].user_id).toBe(String(a.id));
    await call('DELETE', '/v1/push/tokens', a.ck, { token: t });
    expect((await owner.query('SELECT 1 FROM app.push_tokens WHERE token=$1', [t])).rowCount).toBe(0);
  });
  it('review finding 1: a push token goes with the session that registered it (sign-out from anywhere)', async () => {
    const a = await user(), t = 'ExponentPushToken[sessionbound1]';
    expect((await call('POST', '/v1/push/tokens', a.ck, { token: t, platform: 'android' })).status).toBe(200);
    expect((await call('POST', '/v1/auth/logout', a.ck, {})).status).toBe(200);
    expect((await owner.query('SELECT 1 FROM app.push_tokens WHERE token=$1', [t])).rowCount).toBe(0);
  });
  it('flags read on by default (ADR 0015); only a freshly signed-in moderator turns one off', async () => {
    const a = await user(), mod = await user();
    expect((await call('GET', '/v1/flags', a.ck)).body.flags).toEqual({ FF_ADS_SERVING: true, FF_ADS_AUDIENCES: true, FF_ADS_RETARGETING: true, FF_ADS_PARTNER_EXCHANGE: true, FF_TASTE_TWIN: true, FF_CULTURE_RADAR: true });
    expect((await call('PUT', '/v1/ops/flags/FF_CULTURE_RADAR', a.ck, { enabled: false })).status).toBe(403);
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [mod.id]);
    await owner.query("UPDATE app.sessions SET auth_at = now() - interval '301 seconds' WHERE user_id=$1", [mod.id]);
    expect((await call('PUT', '/v1/ops/flags/FF_CULTURE_RADAR', mod.ck, { enabled: false })).body.error).toBe('STEP_UP');
    await owner.query('UPDATE app.sessions SET auth_at = now() WHERE user_id=$1', [mod.id]);
    expect((await call('PUT', '/v1/ops/flags/FF_CULTURE_RADAR', mod.ck, { enabled: false })).body.flags.FF_CULTURE_RADAR).toBe(false);
    expect((await call('PUT', '/v1/ops/flags/FF_NOT_REAL', mod.ck, { enabled: false })).status).toBe(400);
    await call('PUT', '/v1/ops/flags/FF_CULTURE_RADAR', mod.ck, { enabled: true });
    // A flag with no row reads as on: only an explicit off turns a feature off.
    const row = (await owner.query("DELETE FROM app.feature_flags WHERE name = 'FF_CULTURE_RADAR' RETURNING *")).rows[0];
    try { expect((await call('GET', '/v1/flags', a.ck)).body.flags.FF_CULTURE_RADAR).toBe(true); }
    finally { await owner.query('INSERT INTO app.feature_flags (name, enabled, updated_at, updated_by) VALUES ($1, $2, $3, $4)', [row.name, row.enabled, row.updated_at, row.updated_by]); }
  });
  // ADR 0015: a flag never stands in for consent. Everything a person who has not agreed to a purpose can do is traced
  // with every flag off and again with every flag on; the two traces must be identical, and each must show consent
  // holding (ADR 0003): no capture or event before a choice, none in Ghost Mode, nothing sensitive without its own
  // consent, no ads eligibility without ads consent or from the extension, no partner sharing under Sec-GPC: 1.
  it('flags on never bypass consent: every flag on is traced exactly as every flag off', async () => {
    const setAll = (on: boolean) => owner.query('UPDATE app.feature_flags SET enabled = $1', [on]);
    const mine = async (u: U) => (await owner.query('SELECT (SELECT count(*) FROM app.captures WHERE user_id=$1)::int c, (SELECT count(*) FROM app.user_behavior_events WHERE user_id=$1)::int e', [u.id])).rows[0];
    const trace = async () => {
      const t: Record<string, unknown> = {};
      const none = await user(null); // no choice made yet
      t.noChoice = [(await cap(none)).body.error, (await call('POST', '/v1/events', none.ck, { events: [ev()] })).status, await mine(none)];
      const ghost = await user({ taste: true, ghost: true });
      t.ghost = [(await cap(ghost)).body.error, (await call('POST', '/v1/events', ghost.ck, { events: [ev()] })).body.stored ?? null, await mine(ghost)];
      const taste = await user(); // taste only: no ads, partner or sensitive consent
      t.sensitive = [(await call('POST', '/v1/capture', taste.ck, { url: 'https://youtu.be/abcdef1', title: 'My therapy' })).body.error,
        (await call('POST', '/v1/events', taste.ck, { events: [ev({ type: 'SEARCH', query: 'depression help' })] })).status, await mine(taste)];
      await call('POST', '/v1/events', taste.ck, { events: [ev({ type: 'DWELL', dwell_ms: 900, card_id: 1 })] });
      t.noAds = (await stored(taste)).map((x) => x.ads_eligible);
      const ext = await user({ taste: true, ads: true });
      const token = (await call('POST', '/v1/extension/token', ext.ck)).body.token;
      await call('POST', '/v1/events', {}, { events: [ev({ type: 'REPLAY' })] }, { authorization: `Bearer ${token}`, origin: 'chrome-extension://abc' });
      t.extension = (await stored(ext)).map((x) => [x.source, x.ads_eligible]);
      const gpc = await user({ taste: true });
      t.gpc = [(await call('PUT', '/v1/privacy', gpc.ck, { partner: true }, { 'sec-gpc': '1' })).body.partner,
        (await call('GET', '/v1/me', gpc.ck, undefined, { 'sec-gpc': '1' })).body.privacy.partner];
      return t;
    };
    try {
      await setAll(false); const off = await trace();
      await setAll(true); const on = await trace();
      expect(on).toEqual(off);
      expect(on).toEqual({
        // Events before a choice and sensitive searches are accepted and dropped (200, nothing stored); Ghost Mode stores 0.
        noChoice: ['CONSENT_NEEDED', 200, { c: 0, e: 0 }],
        ghost: ['GHOST_MODE', 0, { c: 0, e: 0 }],
        sensitive: ['SENSITIVE_CONSENT_NEEDED', 200, { c: 0, e: 0 }],
        noAds: [false], extension: [['EXTENSION', false]], gpc: [false, false],
      });
    } finally { await setAll(true); }
  });
  it('a live thread streams new messages to friends, respects mutes, resumes from Last-Event-ID, and hides unseen threads', async () => {
    const x = await user(), y = await user(), z = await user();
    // z is in y's circle, so only the mute can keep z's message out of y's stream.
    for (const [p, q] of [[x, y], [y, x], [x, z], [z, x], [y, z], [z, y]] as const) await call('POST', '/v1/circle', p.ck, { handle: q.handle });
    await publish(x); await publish(y);
    const entity = (await call('GET', '/v1/feed', y.ck)).body.items[0].entityId;
    await call('POST', '/v1/mutes', y.ck, { userId: z.id });
    const live = buildServer({ pool, origin: ORIGIN, now: () => clock, limits: { read: BIG } });
    await live.listen({ port: 0, host: '127.0.0.1' });
    const port = (live.server.address() as { port: number }).port;
    const open = (u: U, id: number, last?: string) => new Promise<{ chunks: string[]; close: () => void; status: number }>((resolve) => {
      const req = request({ port, host: '127.0.0.1', path: `/v1/threads/${id}/stream`, headers: { cookie: `${S}=${u.ck[S]}`, origin: ORIGIN, ...(last ? { 'last-event-id': last } : {}) } }, (res) => {
        const chunks: string[] = [];
        res.on('data', (d: Buffer) => chunks.push(d.toString()));
        resolve({ chunks, close: () => req.destroy(), status: res.statusCode ?? 0 });
      });
      req.end();
    });
    const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); return f(); };
    const s = await open(y, entity);
    expect(s.status).toBe(200);
    await call('POST', `/v1/threads/${entity}`, x.ck, { body: 'live hello' });
    await call('POST', `/v1/threads/${entity}`, z.ck, { body: 'from the muted one' });
    expect(await until(() => s.chunks.join('').includes('live hello'))).toBe(true);
    const firstId = /id: (\d+)/.exec(s.chunks.join(''))![1]!;
    await call('POST', `/v1/threads/${entity}`, x.ck, { body: 'second' });
    expect(await until(() => s.chunks.join('').includes('second'))).toBe(true);
    expect(s.chunks.join('')).not.toContain('from the muted one');
    s.close();
    const resumed = await open(y, entity, firstId);
    expect(await until(() => resumed.chunks.join('').includes('second'))).toBe(true);
    expect(resumed.chunks.join('')).not.toContain('live hello');
    resumed.close();
    const stranger = await user();
    expect((await open(stranger, entity)).status).toBe(404);
    // A sixth stream at once is refused; closing one frees a slot.
    const five = await Promise.all(Array.from({ length: 5 }, () => open(y, entity)));
    expect(five.map((x) => x.status)).toEqual([200, 200, 200, 200, 200]);
    expect((await open(y, entity)).status).toBe(429);
    five[0]!.close();
    await new Promise((r) => setTimeout(r, 200)); // the server notices the closed socket
    const again = await open(y, entity);
    expect(again.status).toBe(200);
    for (const x of [...five, again]) x.close();
    await live.close();
  });
});

describe('the seven doors (D11-20)', () => {
  it('door 1: /.env, /.env.local and /.git/config are never served, even when they sit in the web folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'echoweb-'));
    writeFileSync(join(dir, 'index.html'), 'app'); writeFileSync(join(dir, '.env'), 'DATABASE_URL=postgresql://x:secret@db/echo');
    writeFileSync(join(dir, '.env.local'), 'OAUTH_CLIENT_SECRET=secret'); mkdirSync(join(dir, '.git')); writeFileSync(join(dir, '.git', 'config'), '[remote "origin"]');
    const s = buildServer({ pool, origin: ORIGIN, webRoot: dir, limits: { read: BIG } });
    expect((await s.inject({ url: '/' })).body).toBe('app');
    for (const url of ['/.env', '/.env.local', '/.git/config', '/.git/', '/%2eenv', '/.ENV']) {
      const r = await s.inject({ url });
      expect([url, r.statusCode, r.body.includes('secret') || r.body.includes('remote')]).toEqual([url, 404, false]);
    }
    await s.close();
  });
  it('door 3: every route that is not public refuses a request without a session', async () => {
    const closed = app.routeTable.filter((r) => !r.config?.public && !r.config?.probe && !r.config?.static);
    expect(closed.length).toBeGreaterThan(40);
    for (const r of closed) {
      const res = await call(r.method as 'GET', r.url.replace(/:id/g, '1').replace(/:name/g, 'FF_X'), {}, r.method === 'GET' || r.method === 'DELETE' ? undefined : {});
      expect([r.method, r.url, res.status, res.body.error]).toEqual([r.method, r.url, 401, 'SIGN_IN']);
    }
  });
  it('door 4: swapping in another person\'s id never reaches their data', async () => {
    const a = await user(), friend = await user(), b = await user();
    await call('POST', '/v1/circle', a.ck, { handle: friend.handle }); await call('POST', '/v1/circle', friend.ck, { handle: a.handle });
    await obsess(a);
    const d = (await drafts(a)).drafts[0].id, c = (await call('GET', '/v1/log', a.ck)).body.items[0].id;
    await publish(friend);
    const card = (await call('GET', '/v1/feed', a.ck)).body.items[0].cards[0];
    const mine = (await owner.query('SELECT card_id, entity_id FROM app.published_cards WHERE user_id=$1', [friend.id])).rows[0];
    expect(Number(mine.card_id)).toBe(card.cardId);
    await call('POST', `/v1/threads/${mine.entity_id}`, friend.ck, { body: 'only for the circle' });
    const dev = randomUUID(); await call('POST', '/v1/events', a.ck, { events: [ev()] }, { 'x-echo-device': dev });
    const sid = Number((await owner.query('SELECT session_id FROM app.sessions WHERE user_id=$1', [a.id])).rows[0].session_id);
    // Every route that takes an id of something a person owns; relations (blocks, mutes, circle) take the other person's id.
    const OWNED: [string, string, string, object?][] = [
      ['DELETE', '/v1/drafts/:id', `/v1/drafts/${d}`], ['POST', '/v1/drafts/:id/publish', `/v1/drafts/${d}/publish`, { theme: 'rings' }],
      ['DELETE', '/v1/captures/:id', `/v1/captures/${c}`], ['DELETE', '/v1/cards/:id', `/v1/cards/${mine.card_id}`],
      ['GET', '/v1/threads/:id', `/v1/threads/${mine.entity_id}`], ['GET', '/v1/threads/:id/stream', `/v1/threads/${mine.entity_id}/stream`],
      ['POST', '/v1/threads/:id', `/v1/threads/${mine.entity_id}`, { body: 'let me in' }], ['DELETE', '/v1/devices/:id', `/v1/devices/${dev}`],
      ['DELETE', '/v1/auth/sessions/:id', `/v1/auth/sessions/${sid}`],
    ];
    const RELATIONS = ['DELETE /v1/blocks/:id', 'DELETE /v1/mutes/:id', 'DELETE /v1/circle/:id', 'POST /v1/ops/reports/:id', 'PUT /v1/ops/flags/:name'];
    expect(app.routeTable.filter((r) => /:(id|name)/.test(r.url)).map((r) => `${r.method} ${r.url}`).sort()).toEqual([...OWNED.map(([m, u]) => `${m} ${u}`), ...RELATIONS].sort());
    for (const [method, route, url, payload] of OWNED) {
      const r = await call(method as 'GET', url, b.ck, payload);
      const leaked = JSON.stringify(r.body).includes('only for the circle');
      expect([route, r.status >= 400 || (method === 'GET' && r.body.messages?.length === 0), leaked]).toEqual([route, true, false]);
    }
    expect((await drafts(a)).drafts.map((x: { id: number }) => x.id)).toEqual([d]);
    expect((await call('GET', '/v1/log', a.ck)).body.items[0].id).toBe(c);
    expect((await owner.query('SELECT count(*)::int n FROM app.published_cards WHERE card_id=$1', [mine.card_id])).rows[0].n).toBe(1);
    expect((await owner.query("SELECT count(*)::int n FROM app.thread_messages WHERE body = 'let me in'")).rows[0].n).toBe(0);
    expect((await call('GET', '/v1/devices', a.ck)).body.devices.map((x: { id: string }) => x.id)).toEqual([dev]);
    expect((await call('GET', '/v1/auth/sessions', a.ck)).body.sessions.map((x: { id: number }) => x.id)).toEqual([sid]);
  });
  it('door 5: every staff route refuses a person who is not a moderator', async () => {
    const someone = await user();
    const ops = app.routeTable.filter((r) => r.url.startsWith('/v1/ops/'));
    expect(ops.map((r) => `${r.method} ${r.url}`).sort()).toEqual(['GET /v1/ops/reports', 'POST /v1/ops/reports/:id', 'PUT /v1/ops/flags/:name']);
    for (const r of ops) {
      const { FLAGS } = await import('../src/domain/flags.ts');
      const body = r.url.includes('flags') ? { enabled: true } : r.method === 'GET' ? undefined : { action: 'DISMISS' };
      const res = await call(r.method as 'GET', r.url.replace(':id', '1').replace(':name', [...FLAGS][0]!), someone.ck, body);
      expect([r.method, r.url, res.status, res.body.error]).toEqual([r.method, r.url, 403, 'FORBIDDEN']);
    }
  });
  it('door 6: production refuses plain HTTP: no http:// origin off this machine, and a plain request behind the proxy is sent to HTTPS or refused', async () => {
    const { originDecision } = await import('../src/domain/transport.ts');
    for (const ok of ['https://echo.app', 'http://localhost:3000', 'http://127.0.0.1:8080', 'http://[::1]:3000']) expect(() => originDecision(ok)).not.toThrow();
    for (const bad of ['http://echo.app', 'http://192.168.1.4:3000', 'http://localhost.evil.test', 'ftp://echo.app']) expect(() => originDecision(bad)).toThrow(/https:\/\//);
    const r = spawnSync(process.execPath, ['apps/api/src/main.ts'], { encoding: 'utf8', timeout: 20_000, env: { PATH: process.env.PATH!, NODE_ENV: 'production', ECHO_ORIGIN: 'http://echo.app', DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none', PORT: '0' } });
    expect([r.status === 0, /ECHO_ORIGIN must be an https:\/\/ address/.test(r.stderr)]).toEqual([false, true]);
    // The pool size is read by main.ts and refused when the security log's writers would take more than half (N2-L2).
    const small = spawnSync(process.execPath, ['apps/api/src/main.ts'], { encoding: 'utf8', timeout: 20_000, env: { PATH: process.env.PATH!, NODE_ENV: 'production', ECHO_ORIGIN: ORIGIN,
      DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none', PORT: '0', ECHO_KMS_LOCAL_KEY: randomBytes(32).toString('base64url'), SECURITY_LOG_REGION: 'blr1', DATABASE_POOL_MAX: '5' } });
    expect([small.status === 0, /DATABASE_POOL_MAX must be a whole number from 8/.test(small.stderr)]).toEqual([false, true]);
    const proxied = buildServer({ pool, origin: ORIGIN, trustProxy: true, limits: { read: BIG, write: BIG, auth: BIG } });
    const get = await proxied.inject({ url: '/v1/me?x=1', headers: { 'x-forwarded-proto': 'http' } });
    expect([get.statusCode, get.headers.location]).toEqual([308, `${ORIGIN}/v1/me?x=1`]);
    const post = await proxied.inject({ method: 'POST', url: '/v1/auth/passkey/login/options', headers: { 'x-forwarded-proto': 'http', origin: ORIGIN } });
    expect([post.statusCode, post.json().error]).toEqual([403, 'FORBIDDEN']);
    expect((await proxied.inject({ method: 'POST', url: '/v1/auth/passkey/login/options', headers: { 'x-forwarded-proto': 'https', origin: ORIGIN } })).statusCode).toBe(200);
    expect((await proxied.inject({ url: '/healthz', headers: { 'x-forwarded-proto': 'http' } })).statusCode).toBe(200);
    await proxied.close();
    // Without a trusted proxy the header is anyone's to set, so it changes nothing.
    const direct = buildServer({ pool, origin: ORIGIN, limits: { auth: BIG } });
    expect((await direct.inject({ method: 'POST', url: '/v1/auth/passkey/login/options', headers: { 'x-forwarded-proto': 'http', origin: ORIGIN } })).statusCode).toBe(200);
    await direct.close();
  });
});
