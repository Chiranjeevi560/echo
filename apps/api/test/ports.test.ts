import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdExchangePort, AiInferencePort, DatabasePort, OAuthProviderPort, ObjectStoragePort, PushNotificationPort } from '../src/application/ports.ts';
import { openRtbExchange } from '../src/infrastructure/adapters/ads/openRtb.ts';
import { httpEmbeddings } from '../src/infrastructure/adapters/ai/httpEmbeddings.ts';
import { hashingEmbeddings, memoryExchange, memoryOAuth, memoryPush, memoryStorage } from '../src/infrastructure/adapters/memory/index.ts';
import { pgliteDatabase } from '../src/infrastructure/adapters/memory/pglite.ts';
import { oidcProvider } from '../src/infrastructure/adapters/oauth/oidc.ts';
import { pgDatabase } from '../src/infrastructure/adapters/postgres/database.ts';
import { expoPush } from '../src/infrastructure/adapters/push/expoPush.ts';
import { fsStorage } from '../src/infrastructure/adapters/storage/fsStorage.ts';
import { startPg } from '../../../db/test/pg.ts';

// Contract tests (D01-05): every port has a real adapter and an in-memory one, and both must pass the same suite.
// Real adapters for outside services run against local servers that speak the provider's protocol.

let stub: FastifyInstance, base = '';
const keys = await generateKeyPair('RS256');
const pending = new Map<string, { verifier: string; nonce: string; sub: string }>();
beforeAll(async () => {
  stub = Fastify({ forceCloseConnections: true });
  stub.post('/push', async (req) => ({ data: (req.body as { to: string }[]).map((m) => (m.to.includes('dead') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: randomUUID() })) }));
  const embed = hashingEmbeddings(32);
  stub.post('/embeddings', async (req) => ({ data: (await embed.embed((req.body as { input: string[] }).input)).map((v, index) => ({ index, embedding: [...v].map((x) => x * 3) })) }));
  stub.post('/rtb', async (req, rep) => {
    const b = req.body as { imp: { id: string; bidfloor: number }[] };
    if (b.imp[0]!.id === 'slow') { await new Promise((r) => setTimeout(r, 300)); return {}; }
    return rep.send({ seatbid: [{ bid: [{ impid: b.imp[0]!.id, price: 1.5, crid: 'cr-1' }, { impid: b.imp[0]!.id, price: 0.1, crid: 'cr-low' }, { impid: 'other', price: 9, crid: 'cr-x' }] }] });
  });
  stub.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, s, done) => done(null, Object.fromEntries(new URLSearchParams(s as string))));
  stub.get('/jwks', async () => ({ keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }] }));
  stub.post('/token', async (req, rep) => {
    const b = req.body as Record<string, string>, g = pending.get(b.code!);
    pending.delete(b.code!);
    if (!g || g.verifier !== b.code_verifier) return rep.code(400).send({ error: 'invalid_grant' });
    const id = await new SignJWT({ nonce: g.nonce, auth_time: Math.floor(Date.now() / 1000) }).setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setIssuer(base).setAudience('echo').setSubject(g.sub).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
    return { id_token: id, token_type: 'Bearer' };
  });
  await stub.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(stub.server.address() as { port: number }).port}`;
});
afterAll(async () => { await stub?.close(); });

describe.each([
  ['Expo push', () => expoPush({ url: `${base}/push` })],
  ['memory push', () => memoryPush(new Set(['ExponentPushToken[deadxxxxxxxx]']))],
] as [string, () => PushNotificationPort][])('PushNotificationPort: %s', (_n, make) => {
  it('answers each message in order, and reports unregistered tokens so they can be dropped', async () => {
    const ms = Array.from({ length: 150 }, (_, i) => ({ token: i === 120 ? 'ExponentPushToken[deadxxxxxxxx]' : `ExponentPushToken[t${i}xxxxxxxxxx]`, title: 'Echo', body: 'hi' }));
    const r = await make().send(ms);
    expect(r).toHaveLength(150);
    expect(r.filter((x) => !x.ok)).toEqual([{ ok: false, reason: 'INVALID_TOKEN' }]);
    expect(r[120]).toEqual({ ok: false, reason: 'INVALID_TOKEN' });
  });
});
it('Expo push marks a whole chunk failed (for retry) when the service is down', async () => {
  const r = await expoPush({ url: 'http://127.0.0.1:1/push' }).send([{ token: 'ExponentPushToken[aaaaaaaaaaaa]', title: 'x', body: 'y' }]);
  expect(r).toEqual([{ ok: false, reason: 'FAILED' }]);
});

describe.each([
  ['file system', () => fsStorage(mkdtempSync(join(tmpdir(), 'echostore-')))],
  ['memory', () => memoryStorage()],
] as [string, () => ObjectStoragePort][])('ObjectStoragePort: %s', (_n, make) => {
  it('stores, overwrites, lists by prefix and deletes', async () => {
    const s = make(), bytes = new Uint8Array([1, 2, 3]);
    await s.put('cards/7/og.png', bytes, 'image/png'); await s.put('cards/8/og.png', new Uint8Array([9]), 'image/png'); await s.put('other/x.json', new Uint8Array([0]), 'application/json');
    expect(await s.get('cards/7/og.png')).toEqual({ bytes, contentType: 'image/png' });
    await s.put('cards/7/og.png', new Uint8Array([4]), 'image/webp');
    expect(await s.get('cards/7/og.png')).toEqual({ bytes: new Uint8Array([4]), contentType: 'image/webp' });
    expect(await s.list('cards/')).toEqual(['cards/7/og.png', 'cards/8/og.png']);
    await s.delete('cards/7/og.png');
    expect(await s.get('cards/7/og.png')).toBeNull();
  });
  it('refuses keys that could escape or hide', async () => {
    const s = make();
    for (const k of ['../etc/passwd', '/abs', 'a/../../b', '.hidden', 'Upper/Case', 'a//b', '', 'a/b/c/d/e/f']) await expect(s.put(k, new Uint8Array([1]), 'text/plain')).rejects.toThrow(/storage key/);
  });
});

describe.each([
  ['HTTP embeddings', () => httpEmbeddings({ url: `${base}/embeddings`, model: 'm', dimensions: 32 })],
  ['hashing embeddings', () => hashingEmbeddings(32)],
] as [string, () => AiInferencePort][])('AiInferencePort: %s', (_n, make) => {
  it('returns one unit-length vector of the right size per text, the same every time, closer for similar texts', async () => {
    const ai = make();
    const [a, b, c] = await ai.embed(['taylor swift folklore', 'taylor swift evermore', 'tax return deadline']);
    for (const v of [a!, b!, c!]) { expect(v).toHaveLength(32); expect(Math.hypot(...v)).toBeCloseTo(1, 5); }
    const dot = (x: Float32Array, y: Float32Array) => x.reduce((s, v, i) => s + v * y[i]!, 0);
    expect(dot(a!, b!)).toBeGreaterThan(dot(a!, c!));
    expect(await ai.embed(['taylor swift folklore'])).toEqual([a]);
    expect(await ai.embed([])).toEqual([]);
  });
});
it('HTTP embeddings refuse a response with the wrong shape', async () => {
  await expect(httpEmbeddings({ url: `${base}/embeddings`, model: 'm', dimensions: 16 }).embed(['x'])).rejects.toThrow(/shape/);
});

const oauthCases: [string, () => OAuthProviderPort & { grant(code: string, verifier: string, nonce: string): void }][] = [
  ['OpenID Connect', () => Object.assign(oidcProvider({ issuer: base, clientId: 'echo', authorizationEndpoint: `${base}/authorize`, tokenEndpoint: `${base}/token`, jwksUri: `${base}/jwks` }),
    { grant: (code: string, verifier: string, nonce: string) => { pending.set(code, { verifier, nonce, sub: 'person-1' }); } })],
  ['memory', () => { const m = memoryOAuth(), give = m.grant.bind(m); return Object.assign(m, { grant: (code: string, verifier: string, nonce: string) => give(code, verifier, { subject: 'person-1', nonce, authTime: Math.floor(Date.now() / 1000) }) }); }],
];
describe.each(oauthCases)('OAuthProviderPort: %s', (_n, make) => {
  it('builds a PKCE authorization URL and exchanges a code once, only with the right verifier', async () => {
    const p = make(), verifier = randomUUID() + randomUUID(), nonce = randomUUID();
    const u = new URL(p.authorizationUrl({ state: 's1', nonce, codeChallenge: createHash('sha256').update(verifier).digest('base64url'), redirectUri: 'https://echo.app/cb', forceLogin: true }));
    expect([u.searchParams.get('state'), u.searchParams.get('nonce'), u.searchParams.get('code_challenge_method'), u.searchParams.get('prompt')]).toEqual(['s1', nonce, 'S256', 'login']);
    p.grant('code-1', verifier, nonce);
    expect(await p.exchange('code-1', 'wrong-verifier', 'https://echo.app/cb')).toBeNull();
    p.grant('code-2', verifier, nonce);
    expect(await p.exchange('code-2', verifier, 'https://echo.app/cb')).toMatchObject({ subject: 'person-1', nonce });
    expect(await p.exchange('code-2', verifier, 'https://echo.app/cb')).toBeNull(); // single use
  });
});

describe.each([
  ['OpenRTB over HTTP', () => openRtbExchange({ url: `${base}/rtb`, bidder: 'dsp' })],
  ['memory', () => memoryExchange([{ bidder: 'dsp', priceMinor: 150, creativeId: 'cr-1' }, { bidder: 'dsp', priceMinor: 10, creativeId: 'cr-low' }])],
] as [string, () => AdExchangePort][])('AdExchangePort: %s', (_n, make) => {
  it('returns only bids at or above the floor for the slot asked', async () => {
    const bids = await make().bid({ id: 'r1', slot: 'feed-1', floorMinor: 100, segments: ['s1'], region: 'IN' }, 200);
    expect(bids).toEqual([{ bidder: 'dsp', priceMinor: 150, creativeId: 'cr-1' }]);
  });
});
it('OpenRTB returns no bids, instead of waiting, when the bidder is slower than the timeout', async () => {
  const t = Date.now();
  expect(await openRtbExchange({ url: `${base}/rtb`, bidder: 'dsp' }).bid({ id: 'r2', slot: 'slow', floorMinor: 0, segments: [], region: null }, 60)).toEqual([]);
  expect(Date.now() - t).toBeLessThan(250);
});

// DatabasePort: Postgres 17 server and PGlite (Postgres in WebAssembly), same migrations, same contract.
const pgServer = startPg();
const dbCases: [string, () => Promise<{ port: DatabasePort; close(): Promise<void> }>][] = [
  ['Postgres server', async () => { await pgServer.migrate(); const pool = pgServer.pool('echo_api'); return { port: pgDatabase(pool), close: async () => { await pool.end(); pgServer.stop(); } }; }],
  ['PGlite in memory', async () => { const d = await pgliteDatabase(new URL('../../../db/migrations/', import.meta.url)); return { port: d, close: () => d.close() }; }],
];
describe.each(dbCases)('DatabasePort: %s', (_n, make) => {
  let d: { port: DatabasePort; close(): Promise<void> }, a = 0, b = 0;
  beforeAll(async () => {
    d = await make();
    const mk = async (h: string) => Number((await d.port.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [h])).rows[0].id);
    a = await mk(`c_${randomUUID().slice(0, 8)}`); b = await mk(`c_${randomUUID().slice(0, 8)}`);
    for (const u of [a, b]) await d.port.asUser(u, new Date(), (c) => c.query('SELECT app.set_privacy($1,false)', [JSON.stringify({ taste: true })]));
  }, 120_000);
  afterAll(async () => { await d?.close(); });
  it('runs as one person: row-level security scopes every read', async () => {
    const e = JSON.stringify([{ event_id: randomUUID(), type: 'TAP', surface: 'feed', sensitive: false, occurred_at: new Date() }]);
    await d.port.asUser(a, new Date(), (c) => c.query("SELECT app.ingest_events($1,1,'APP',NULL,'Mac','IN')", [e]));
    expect((await d.port.asUser(a, new Date(), (c) => c.query('SELECT count(*)::int n FROM app.user_behavior_events'))).rows[0].n).toBe(1);
    expect((await d.port.asUser(b, new Date(), (c) => c.query('SELECT count(*)::int n FROM app.user_behavior_events'))).rows[0].n).toBe(0);
    await expect(d.port.asUser(0, new Date(), (c) => c.query('SELECT 1'))).rejects.toThrow(/bad user id/);
  });
  it('sets the database clock to the request time', async () => {
    const at = new Date('2026-12-02T18:29:00Z');
    expect(new Date((await d.port.asUser(a, at, (c) => c.query('SELECT app.clock() t'))).rows[0].t).toISOString()).toBe(at.toISOString());
  });
  it('rolls back everything when the work fails, and refuses writes when read-only', async () => {
    await expect(d.port.transaction(async (c) => { await c.query("SELECT app.create_user('rolled_back','IN','Asia/Kolkata',true,1)"); throw new Error('boom'); })).rejects.toThrow('boom');
    expect((await d.port.query("SELECT app.handle_taken('rolled_back') t")).rows[0].t).toBe(false);
    await expect(d.port.query('SELECT * FROM app.users')).rejects.toThrow(/permission denied/); // plain queries run as the API role, not as an owner
    await expect(d.port.asUser(a, new Date(), (c) => c.query('SELECT app.accept_terms(1)'), { readOnly: true })).rejects.toThrow(/read-only/);
  });
  it('delivers notifications to listeners until they stop', async () => {
    const got: string[] = [], stop = new AbortController();
    const done = d.port.listen('thread_messages', (p) => got.push(p), stop.signal);
    for (let i = 0; i < 50 && got.length === 0; i++) { await d.port.query("SELECT pg_notify('thread_messages', 'ping')"); await new Promise((r) => setTimeout(r, 20)); }
    expect(got[0]).toBe('ping');
    stop.abort(); await done;
  });
});
