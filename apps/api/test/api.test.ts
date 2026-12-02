import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type pg from 'pg';
import { startPg, untilBlocked } from '../../../db/test/pg.ts';
import { buildServer } from '../src/server.ts';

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
  app = buildServer({ pool, origin: ORIGIN, now: () => clock, devAuth: true, trustProxy: true, limits: { auth: BIG, capture: BIG, write: BIG, read: BIG, account: BIG },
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
  const handle = `t_${++n}`, r = await call('POST', '/v1/dev/session', {}, { handle, country: 'IN', adult: true });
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
    expect(e.captures).toHaveLength(13); expect(e.events).toHaveLength(1);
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
    const r = await call('POST', '/v1/dev/session', {}, { handle: `t_${++n}`, country: 'IN', adult: true });
    expect(String(r.headers['set-cookie'])).toMatch(/^__Host-echo=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    expect((await owner.query("SELECT 1 FROM app.sessions WHERE encode(token_hash,'escape') = $1", [r.cookies[S]])).rowCount).toBe(0);
  });
  it('rejects cross-site writes', async () => {
    const a = await user();
    for (const origin of ['https://evil.test', 'null', '']) expect((await call('PUT', '/v1/privacy', a.ck, { ads: true }, { origin })).body.error).toBe('BAD_ORIGIN');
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
    const r = await call('POST', '/v1/dev/session', {}, { handle: `m_${++n}`, country: 'IN', adult: true, client: 'mobile' });
    expect(r.cookies[S]).toBeUndefined();
    const h = { authorization: `Bearer ${r.body.token}`, origin: '' };
    expect((await call('PUT', '/v1/privacy', {}, { taste: true }, h)).status).toBe(200);
    for (const u of ['/v1/me', '/v1/drafts', '/v1/feed', '/v1/log', '/v1/export']) expect((await call('GET', u, {}, undefined, h)).status).toBe(200);
    expect((await call('GET', '/v1/me', { [S]: r.body.token })).status).toBe(401);
    expect((await owner.query('SELECT kind FROM app.sessions WHERE user_id=$1', [r.body.userId])).rows).toEqual([{ kind: 'MOBILE' }]);
  });
  it('a new session replaces nothing it should not: every private route needs sign-in', async () => {
    for (const u of ['/v1/me', '/v1/log', '/v1/drafts', '/v1/feed', '/v1/circle', '/v1/export', '/v1/threads/1']) expect((await call('GET', u)).status).toBe(401);
    for (const u of ['/v1/capture', '/v1/events', '/v1/extension/token', '/v1/auth/stepup/passkey', '/v1/drafts/1/publish']) expect((await call('POST', u, {}, {})).status).toBe(401);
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
  const signUp = async (sub: string) => {
    const s = await start(); reset({ sub, nonce: s.p.get('nonce') });
    const r = await back(s.flow, s.p.get('state')!);
    expect(r.headers.location).toBe('/#finish');
    const done = await call('POST', '/v1/auth/oauth/finish', { [F]: r.cookies[F]! }, { handle: `o_${++n}`, country: 'IN', adult: true });
    expect(done.status).toBe(200);
    return { [S]: done.cookies[S]! };
  };
  it('signs up, then signs back in to the same account', async () => {
    const ck = await signUp('s1');
    const s = await start(); expect(s.p.get('code_challenge_method')).toBe('S256');
    reset({ sub: 's1', nonce: s.p.get('nonce') });
    const r = await back(s.flow, s.p.get('state')!);
    expect(r.headers.location).toBe('/');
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
    const go = async (claims: object) => { await old(); const s = await start(ck, '?stepup=1'); expect(s.p.get('max_age')).toBe('0'); reset({ ...claims, nonce: s.p.get('nonce') }); return (await back(s.flow, s.p.get('state')!, ck)).status; };
    const t = Math.floor(Date.now() / 1000);
    expect(await go({ sub: 's4', auth_time: t })).toBe(403);
    expect(await go({ sub: 's3', auth_time: t - 4000 })).toBe(403);
    expect(await go({ sub: 's3' })).toBe(403);
    expect((await call('GET', '/v1/export', ck)).body.error).toBe('STEP_UP');
    expect(await go({ sub: 's3', auth_time: t })).toBe(303);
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
    const tight = buildServer({ pool, origin: ORIGIN, devAuth: true, limits: { auth: BIG, read: [3, 3600], write: [3, 3600], capture: [3, 3600], events: [3, 3600], account: [3, 3600] } });
    const a = await user(), b = await user();
    const hit = async (u: U, method: 'GET' | 'POST' | 'PUT', url: string) => (await tight.inject({ method, url, headers: { origin: ORIGIN, cookie: `${S}=${u.ck[S]}` }, ...(method === 'GET' ? {} : { payload: {} }) })).statusCode;
    // The shared counters already hold this user's set-up write, so count from a clean slate.
    await owner.query('DELETE FROM app.rate_windows');
    for (const [m, u] of [['GET', '/v1/me'], ['PUT', '/v1/privacy'], ['POST', '/v1/capture'], ['POST', '/v1/events'], ['GET', '/v1/export']] as const) {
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
  it('refuses minors, extra fields, bad ids and unknown people', async () => {
    const a = await user();
    expect((await call('POST', '/v1/dev/session', {}, { handle: 'kid1', country: 'IN', adult: false })).status).toBe(400);
    expect((await call('POST', '/v1/auth/passkey/register/options', {}, { handle: 'kid1', country: 'IN' })).status).toBe(400);
    expect((await call('POST', '/v1/capture', a.ck, { url: 'https://x', title: 'a', category: 'MUSIC' })).status).toBe(400);
    expect((await call('DELETE', '/v1/drafts/1%20OR%201=1', a.ck)).status).toBe(400);
    expect((await call('POST', '/v1/circle', a.ck, { handle: 'nobody_here' })).body.error).toBe('NO_SUCH_PERSON');
    expect((await call('POST', '/v1/circle', a.ck, { handle: a.handle })).status).toBe(404);
  });
  it('forged passkey responses fail', async () => {
    const o = await call('POST', '/v1/auth/passkey/login/options');
    expect((await call('POST', '/v1/auth/passkey/login/verify', { [F]: o.cookies[F]! }, { id: 'x', rawId: 'x', type: 'public-key', response: {}, clientExtensionResults: {} })).status).toBe(401);
    const r = await call('POST', '/v1/auth/passkey/register/options', {}, { handle: `p_${++n}`, country: 'IN', adult: true });
    expect((await call('POST', '/v1/auth/passkey/register/verify', { [F]: r.cookies[F]! }, { id: 'x' })).status).toBe(400);
  });
  it('has no dev sign-in unless enabled', async () => {
    const prod = buildServer({ pool, origin: ORIGIN });
    expect((await prod.inject({ method: 'POST', url: '/v1/dev/session', headers: { origin: ORIGIN }, payload: { handle: 'abc', country: 'IN', adult: true } })).statusCode).not.toBe(200);
    await prod.close();
  });
});
