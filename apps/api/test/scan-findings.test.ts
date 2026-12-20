/* The confirmed candidates of the Claude Security scan of 2026-12-13 that live in the API. Each test was seen to fail on
   the code before the fix; the verdicts are in docs/reviews/claude-security-triage.md. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { request, ServerResponse } from 'node:http';
import { connect } from 'node:net';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import type pg from 'pg';
import { startPg, untilBlocked } from '../../../db/test/pg.ts';
import { evaluate } from '../src/domain/detection.ts';
import { turns } from '../src/domain/turns.ts';
import { securityEvent } from '../src/domain/securityEvents.ts';
import { kmsDecision, localKms } from '../src/infrastructure/adapters/kms/localKms.ts';
import { pgDatabase } from '../src/infrastructure/adapters/postgres/database.ts';
import { mostlyRefused, REFUSED_WINDOW_MS, refusedPushes } from '../src/domain/refusedPushes.ts';
import { startWorker } from '../src/infrastructure/adapters/postgres/worker.ts';
import { expoPush } from '../src/infrastructure/adapters/push/expoPush.ts';
import { hash, type Options } from '../src/infrastructure/http/context.ts';
import { fromProxy, proxyDecision } from '../src/infrastructure/http/proxies.ts';
import { buildServer } from '../src/infrastructure/http/server.ts';

const ORIGIN = 'https://echo.test', BIG: [number, number] = [100_000, 60], S = '__Host-echo';
const ROOMY = { auth: BIG, capture: BIG, write: BIG, read: BIG, account: BIG, message: BIG, report: BIG, social: BIG, privacy: BIG, publish: BIG, events: BIG };
const kms = localKms();
let db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, app: ReturnType<typeof buildServer>, n = 0;
const server = (o: Partial<Options> = {}) => buildServer({ pool, origin: ORIGIN, devAuth: true, trustProxy: ['127.0.0.1'], limits: ROOMY, kms, ...o });
beforeAll(async () => { db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner'); app = server(); }, 60_000);
afterAll(async () => { await app?.close(); await pool?.end(); await owner?.end(); db?.stop(); });

type App = ReturnType<typeof buildServer>;
const call = async (a: App, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, o: { ck?: string; bearer?: string; body?: object; headers?: Record<string, string> } = {}) => {
  const r = await a.inject({ method, url, ...(o.body ? { payload: o.body } : {}), headers: { origin: ORIGIN, ...(o.ck ? { cookie: `${S}=${o.ck}` } : {}), ...(o.bearer ? { authorization: `Bearer ${o.bearer}` } : {}), ...o.headers } });
  await a.securityLog.idle();
  return r;
};
const user = async () => {
  const handle = `sc_${++n}`, r = await call(app, 'POST', '/v1/dev/session', { body: { handle, country: 'IN', adult: true, terms: 1 } });
  const u = { handle, id: r.json().userId as number, ck: r.cookies.find((c) => c.name === S)!.value };
  await call(app, 'PUT', '/v1/privacy', { ck: u.ck, body: { taste: true } });
  return u;
};
type U = Awaited<ReturnType<typeof user>>;
const extension = async (u: U) => (await call(app, 'POST', '/v1/extension/token', { ck: u.ck })).json().token as string;
const friends = async (a: U, b: U) => { for (const [p, q] of [[a, b], [b, a]] as const) await call(app, 'POST', '/v1/circle', { ck: p.ck, body: { handle: q.handle } }); };
const rows = async (requestId: unknown) => (await owner.query('SELECT event_type, status, subject IS NOT NULL named FROM app.security_events WHERE request_id = $1', [requestId])).rows;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean | Promise<boolean>) => { for (let i = 0; i < 250; i++) { if (await f()) return true; await pause(20); } return false; };

describe('2: forwarding headers count only from a listed proxy', () => {
  it('the list is checked at start: addresses and ranges no wider than a proxy service has; 1, as before, is refused', () => {
    for (const none of [undefined, '', '0', ' ']) expect(proxyDecision({ ECHO_TRUST_PROXY: none })).toEqual([]);
    expect(proxyDecision({ ECHO_TRUST_PROXY: '173.245.48.0/20, 2400:cb00::/32,127.0.0.1,::1' })).toEqual(['173.245.48.0/20', '2400:cb00::/32', '127.0.0.1', '::1']);
    for (const bad of ['1', 'true', 'loopback', '0.0.0.0/0', '10.0.0.0/7', '::/0', '2000::/15', '10.0.0.0/33', '10.0.0.0/8/8', '10.0.0.0/', '10.0.0.0/x', '10.0.0.1,', 'example.com']) expect([bad, (() => { try { return proxyDecision({ ECHO_TRUST_PROXY: bad }); } catch (e) { return (e as Error).constructor.name; } })()]).toEqual([bad, 'ProxySettingError']);
  });
  it('an address counts by its value: inside a range or not, an IPv4 address written as IPv6 included', () => {
    const is = fromProxy(['10.1.0.0/16', '2400:cb00::/32', '127.0.0.1']);
    expect(['10.1.255.255', '::ffff:10.1.0.1', '2400:cb00:ffff::1', '127.0.0.1'].map(is)).toEqual([true, true, true, true]);
    expect(['10.2.0.0', '2400:cb01::1', '127.0.0.2', '::ffff:10.2.0.1', '', 'x', undefined].map(is)).toEqual([false, false, false, false, false, false, false]);
  });
  it('a client that is no proxy cannot choose its address, its scheme or its country', async () => {
    const s = server({ trustProxy: ['10.0.0.1'], limits: { ...ROOMY, read: [1, 3600] } });
    const get = (ip: string, h = {}) => call(s, 'GET', '/v1/auth/methods', { headers: { 'x-forwarded-for': ip, ...h } });
    expect([(await get('198.51.100.1')).statusCode, (await get('198.51.100.2')).statusCode]).toEqual([200, 429]);
    expect((await get('198.51.100.3', { 'x-forwarded-proto': 'http' })).statusCode).toBe(429); // not redirected
    const u = await user();
    const ev = (h: object) => call(s, 'POST', '/v1/events', { ck: u.ck, headers: { 'cf-ipcountry': 'FR', ...h }, body: { events: [{ event_id: randomUUID(), type: 'TAP', surface: 'feed', occurred_at: new Date().toISOString() }] } });
    expect((await ev({})).statusCode).toBe(200);
    expect((await owner.query('SELECT region FROM app.user_behavior_events WHERE user_id = $1', [u.id])).rows).toEqual([{ region: null }]);
    await s.close();
  });
  it('behind two listed proxies the client is the first address that is not one of them, whatever it claims', async () => {
    const s = server({ trustProxy: ['127.0.0.1', '10.1.0.0/16'], limits: { ...ROOMY, read: [1, 3600] } });
    const get = (xff: string) => call(s, 'GET', '/v1/auth/methods', { headers: { 'x-forwarded-for': xff } });
    expect((await get('1.1.1.1, 203.0.113.50, 10.1.2.3')).statusCode).toBe(200);
    expect((await get('2.2.2.2, 203.0.113.50, 10.1.2.3')).statusCode).toBe(429);
    // Another client behind the same proxies has its own allowance: the second proxy is believed, not counted as the client.
    expect((await get('203.0.113.51, 10.1.2.3')).statusCode).toBe(200);
    await s.close();
  });
});

describe('3 and 26: whose allowance a request uses', () => {
  it('signing in is limited by address, however many accounts the requests carry', async () => {
    const a = await user(), b = await user(), s = server({ limits: { ...ROOMY, auth: [2, 3600] } });
    const guess = (ck?: string) => call(s, 'POST', '/v1/auth/recovery/use', { ...(ck ? { ck } : {}), headers: { 'x-forwarded-for': '203.0.113.60' }, body: { handle: 'some_one', code: 'AAAA-AAAA-AAAA-AAAA' } });
    expect([(await guess(a.ck)).statusCode, (await guess(b.ck)).statusCode, (await guess()).statusCode, (await guess(a.ck)).statusCode]).toEqual([401, 401, 429, 429]);
    await s.close();
  });
  it('an extension that uses up its allowance leaves its person theirs', async () => {
    const u = await user(), t = await extension(u), s = server({ limits: { ...ROOMY, read: [1, 3600] } });
    expect([(await call(s, 'GET', '/v1/me', { bearer: t })).statusCode, (await call(s, 'GET', '/v1/me', { bearer: t })).statusCode]).toEqual([403, 429]);
    expect((await call(s, 'GET', '/v1/me', { ck: u.ck })).statusCode).toBe(200);
    await s.close();
  });
});

describe('5: many accounts at once is one incident', () => {
  it('pages the five worst subjects, then once for the rest', () => {
    const f = evaluate(Array.from({ length: 40 }, (_, i) => ({ type: 'STEP_UP_FAILED', subject: `s${String(i).padStart(2, '0')}`, n: 5 + i })));
    expect(f.map((x) => [x.subject, x.count, x.others])).toEqual([['s39', 44, undefined], ['s38', 43, undefined], ['s37', 42, undefined], ['s36', 41, undefined], ['s35', 40, undefined],
      [null, Array.from({ length: 35 }, (_, i) => 5 + i).reduce((a, b) => a + b, 0), 35]]);
  });
});

describe('6, 7, 10, 28 and 33: what the security log says happened', () => {
  it('6: unlinking a device is not a revoked session', () => { expect(securityEvent('DELETE', '/v1/devices/:id', 200)).toBe('DEVICE_UNLINKED'); });
  it('7: a HEAD request is logged as the GET it runs, and cannot run the sign-in callback', async () => {
    expect(securityEvent('HEAD', '/v1/export', 200)).toBe('EXPORT');
    const s = server({ oauth: { issuer: 'http://localhost:1', clientId: 'c', authorizationEndpoint: 'http://localhost:1/a', tokenEndpoint: 'http://localhost:1/t', jwksUri: 'http://localhost:1/j' } });
    expect((await s.inject({ method: 'HEAD', url: '/v1/auth/oauth/callback' })).statusCode).toBe(404); // start signs no one in
    expect((await s.inject({ method: 'GET', url: '/v1/auth/oauth/start' })).statusCode).toBe(303);
    await s.close();
  });
  it('10: a client that hangs up before the answer is logged all the same, once', async () => {
    const s = server();
    await s.listen({ port: 0, host: '127.0.0.1' });
    const port = (s.server.address() as { port: number }).port, hold = await owner.connect(), id = `abort-${randomUUID()}`;
    try {
      await hold.query('BEGIN'); await hold.query('LOCK TABLE app.recovery_codes IN ACCESS EXCLUSIVE MODE');
      const u = await user(), body = JSON.stringify({ handle: u.handle, code: 'AAAA-AAAA-AAAA-AAAA' });
      const req = request({ port, host: '127.0.0.1', method: 'POST', path: '/v1/auth/recovery/use', headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-request-id': id } });
      req.on('error', () => undefined);
      req.end(body);
      await untilBlocked(owner);
      req.destroy();
      await pause(100);
      await hold.query('ROLLBACK');
      expect(await until(async () => (await rows(id)).length > 0)).toBe(true);
      await pause(100);
      expect(await rows(id)).toEqual([{ event_type: 'SIGN_IN_FAILED', status: 401, named: false }]);
    } finally { await hold.query('ROLLBACK'); hold.release(); await s.close(); }
  });
  it('10: a client that hangs up while its answer is being sent is logged then, once', async () => {
    const s = server(), id = `late-${randomUUID()}`;
    let reached: () => void = () => undefined, go: () => void = () => undefined;
    const decided = new Promise<void>((r) => { reached = r; }), held = new Promise<void>((r) => { go = r; });
    s.addHook('onSend', async () => { reached(); await held; }); // after the log's own hook: the status is known by now
    await s.listen({ port: 0, host: '127.0.0.1' });
    const body = JSON.stringify({ handle: 'no_one_here', code: 'AAAA-AAAA-AAAA-AAAA' });
    const req = request({ port: (s.server.address() as { port: number }).port, host: '127.0.0.1', method: 'POST', path: '/v1/auth/recovery/use', headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-request-id': id } });
    req.on('error', () => undefined); req.end(body);
    try { await decided; req.destroy(); expect(await until(async () => (await rows(id)).length > 0)).toBe(true); } finally { go(); }
    await pause(100);
    expect(await rows(id)).toEqual([{ event_type: 'SIGN_IN_FAILED', status: 401, named: false }]);
    await s.close();
  });
  it('28: a replayed answer is not a second event', async () => {
    const u = await user(), key = { 'idempotency-key': `replay-${randomUUID()}` };
    const first = await call(app, 'POST', '/v1/auth/logout', { ck: u.ck, headers: key });
    expect((await rows(first.headers['x-request-id'])).map((r) => r.event_type)).toEqual(['SIGN_OUT']);
    const v = await user(), device = randomUUID();
    await call(app, 'POST', '/v1/events', { ck: v.ck, headers: { 'x-echo-device': device }, body: { events: [{ event_id: randomUUID(), type: 'TAP', surface: 'feed', occurred_at: new Date().toISOString() }] } });
    const gone = [await call(app, 'DELETE', `/v1/devices/${device}`, { ck: v.ck, headers: key }), await call(app, 'DELETE', `/v1/devices/${device}`, { ck: v.ck, headers: key })];
    expect(gone.map((r) => [r.statusCode, r.headers['idempotent-replayed']])).toEqual([[200, undefined], [200, 'true']]);
    expect([(await rows(gone[0]!.headers['x-request-id'])).length, (await rows(gone[1]!.headers['x-request-id'])).length]).toEqual([1, 0]);
  });
  it('33: the way back from the provider, when another site sends it until its limit, is refused and not logged as the person', async () => {
    const base = 'http://localhost:9', u = await user(), s = server({ limits: { ...ROOMY, auth: [1, 3600] }, oauth: { issuer: base, clientId: 'client', authorizationEndpoint: base, tokenEndpoint: base, jwksUri: base } });
    const back = () => call(s, 'GET', '/v1/auth/oauth/callback?code=x&state=y', { ck: u.ck, headers: { 'sec-fetch-site': 'cross-site', 'x-forwarded-for': '203.0.113.75' } });
    await back(); const r = await back();
    expect(r.statusCode).toBe(429);
    await s.securityLog.idle();
    expect(await rows(r.headers['x-request-id'])).toEqual([{ event_type: 'RATE_LIMITED', status: 429, named: false }]);
    await s.close();
  });
  it('33: what another site makes a browser do is refused, and is neither logged nor counted as the person', async () => {
    const u = await user(), s = server({ limits: { ...ROOMY, read: [2, 3600], write: [2, 3600] } });
    const cross = { 'sec-fetch-site': 'cross-site', 'x-forwarded-for': '203.0.113.70' };
    const nav = await call(s, 'GET', '/v1/ops/reports', { ck: u.ck, headers: cross });
    expect([nav.statusCode, nav.json().error]).toEqual([403, 'BAD_ORIGIN']);
    expect(await rows(nav.headers['x-request-id'])).toEqual([{ event_type: 'BAD_ORIGIN', status: 403, named: false }]);
    const post = await call(s, 'PUT', '/v1/privacy', { ck: u.ck, body: { ghost: true }, headers: { origin: 'https://evil.example', 'x-forwarded-for': '203.0.113.71' } });
    expect(post.statusCode).toBe(403);
    expect((await owner.query("SELECT count(*)::int n FROM app.security_events WHERE event_type = 'BAD_ORIGIN' AND subject IS NOT NULL")).rows[0].n).toBe(0);
    await call(s, 'GET', '/v1/me', { ck: u.ck, headers: cross }); await call(s, 'GET', '/v1/me', { ck: u.ck, headers: cross });
    for (const site of ['same-origin', 'none']) expect((await call(s, 'GET', '/v1/me', { ck: u.ck, headers: { 'sec-fetch-site': site } })).statusCode).toBe(200);
    expect((await call(s, 'GET', '/v1/auth/methods', { ck: u.ck, headers: { 'sec-fetch-site': 'cross-site', 'x-forwarded-for': '203.0.113.72' } })).statusCode).toBe(200);  // public, and needs no session
    await s.close();
  });
});

describe('9, 12, 20 and 31: live threads', () => {
  it('9: work takes turns: never more than n at once, all of it done, in order, a failure included', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 5 }), fc.array(fc.record({ ms: fc.integer({ min: 0, max: 2 }), bad: fc.boolean() }), { maxLength: 25 }), async (n, jobs) => {
      const turn = turns(n), began: number[] = []; let now = 0, most = 0;
      const all = await Promise.allSettled(jobs.map((j, i) => turn(async () => { began.push(i); most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, j.ms)); now--; if (j.bad) throw new Error('x'); return i; })));
      expect(most).toBe(Math.min(n, jobs.length)); expect(began).toEqual(jobs.map((_, i) => i));
      expect(all.map((r) => r.status)).toEqual(jobs.map((j) => (j.bad ? 'rejected' : 'fulfilled')));
    }), { numRuns: 60 });
  });
  it('9: a turn given to the one who waited is not also given to one who comes later', async () => {
    const turn = turns(1); let now = 0, most = 0;
    const work = () => turn(async () => { most = Math.max(most, ++now); await pause(10); now--; });
    const first = work(), second = work();
    await first;
    await Promise.all([second, work(), work()]);
    expect(most).toBe(1);
  });
  const thread = async () => {
    const a = await user(), b = await user();
    await friends(a, b);
    const e = (await owner.query("INSERT INTO app.cultural_entities (domain, slug, canonical_url) VALUES ('MUSIC', $1, 'https://x.example/t') RETURNING entity_id", [`live/${a.id}`])).rows[0].entity_id as string;
    for (const u of [a, b]) await owner.query('INSERT INTO app.publish_days (user_id, publish_day) VALUES ($1, current_date)', [u.id]);
    for (const u of [a, b]) await owner.query("INSERT INTO app.published_cards (user_id, entity_id, publish_day, title, proof, anomaly_type, anomaly_score, explanation, theme) SELECT $1, $2, current_date, 't', 'LOGGED', 'OBSESSION_STREAK', 3, '{}', 'rings'", [u.id, e]);
    return { a, b, id: Number(e) };
  };
  const open = (port: number, u: U, id: number) => new Promise<{ status: number; text: () => string; ended: () => boolean; close: () => void }>((resolve, reject) => {
    const req = request({ port, host: '127.0.0.1', path: `/v1/threads/${id}/stream`, headers: { cookie: `${S}=${u.ck}`, origin: ORIGIN } }, (res) => {
      let text = '', ended = false;
      res.on('data', (d: Buffer) => { text += d.toString(); }); res.on('end', () => { ended = true; }); res.on('error', () => { ended = true; });
      resolve({ status: res.statusCode ?? 0, text: () => text, ended: () => ended, close: () => req.destroy() });
    });
    req.on('error', reject); req.end();
  });
  const live = async (o: Partial<Options>) => { const s = server(o); await s.listen({ port: 0, host: '127.0.0.1' }); return { s, port: (s.server.address() as { port: number }).port }; };
  it('9: one server holds a bounded number of streams, and their reads never take every connection', async () => {
    const t = await thread(), small = db.pool('echo_api', 8), { s, port } = await live({ pool: small, maxStreams: 6 });
    const all = [...await Promise.all(Array.from({ length: 3 }, () => open(port, t.a, t.id))), ...await Promise.all(Array.from({ length: 3 }, () => open(port, t.b, t.id)))];
    expect(all.map((x) => x.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect((await open(port, t.b, t.id)).status).toBe(429);
    await pause(200);
    const hold = await owner.connect();
    try {
      await hold.query('BEGIN'); await hold.query('LOCK TABLE app.mutes IN ACCESS EXCLUSIVE MODE');
      await owner.query("SELECT pg_notify('thread_messages', $1)", [JSON.stringify({ entity_id: t.id, message_id: 1 })]);
      await untilBlocked(owner); await pause(200);
      const waiting = (await owner.query("SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type = 'Lock'")).rows[0].n as number;
      expect(waiting).toBeLessThanOrEqual(4);
      expect((await small.query('SELECT 1 ok')).rows[0].ok).toBe(1);
    } finally { await hold.query('ROLLBACK'); hold.release(); }
    for (const x of all) x.close();
    await s.close(); await small.end();
  });
  it('9: a stream that ended gives its place to the next', async () => {
    const t = await thread(), { s, port } = await live({ maxStreams: 1 });
    const x = await open(port, t.a, t.id);
    expect([x.status, (await open(port, t.b, t.id)).status]).toEqual([200, 429]);
    x.close();
    let next = await open(port, t.b, t.id);
    for (let i = 0; i < 100 && next.status === 429; i++) { await pause(20); next = await open(port, t.b, t.id); }
    expect(next.status).toBe(200);
    next.close(); await s.close();
  });
  it('20: a stream whose socket fails ends, and the server goes on; one that will not close is cut off', async () => {
    const t = await thread(), { s, port } = await live({ streamBeatMs: 50, streamCutMs: 100 }), answers: ServerResponse[] = [];
    s.server.on('request', (_q, r: ServerResponse) => { answers.push(r); });
    const x = await open(port, t.a, t.id);
    answers[0]!.emit('error', new Error('EPIPE')); // with no one listening for it, this would end the process
    expect(await until(() => x.ended())).toBe(true);
    const y = await open(port, t.b, t.id), stuck = answers[1]!;
    stuck.end = () => stuck; // a client that takes nothing more: the end never goes out
    await owner.query('DELETE FROM app.sessions WHERE token_hash = $1', [hash(t.b.ck)]);
    expect(await until(() => stuck.destroyed)).toBe(true);
    expect(await until(() => y.ended())).toBe(true);
    expect((await call(s, 'GET', '/v1/me', { ck: t.a.ck })).statusCode).toBe(200);
    await s.close();
  });
  it('12: each message reaches a listener once, however often the shared connection was used before', async () => {
    const one = db.pool('echo_api', 1), d = pgDatabase(one), got: string[] = [];
    for (let i = 0; i < 4; i++) { const stop = new AbortController(), done = d.listen('thread_messages', () => undefined, stop.signal); await pause(50); stop.abort(); await done; }
    const stop = new AbortController(), done = d.listen('thread_messages', (p) => { got.push(p); }, stop.signal);
    await pause(50); await owner.query("SELECT pg_notify('thread_messages', 'once')"); await until(() => got.length > 0); await pause(100);
    expect(got).toEqual(['once']);
    stop.abort(); await done;
    const c = await one.connect(); // the same connection, as it went back to the pool: no visit left a listener on it
    expect(c.listenerCount('notification')).toBe(0);
    c.release(); await one.end();
  });
  it('12: a lost connection ends the wait with its error, and the next listener gets a new one', async () => {
    const one = db.pool('echo_api', 2), d = pgDatabase(one), stop = new AbortController(), got: string[] = [];
    const ended = d.listen('thread_messages', () => undefined, stop.signal).then(() => 'ended', () => 'failed');
    await pause(100);
    await owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND usename = 'echo_api'");
    expect(await Promise.race([ended, pause(3000).then(() => 'still waiting')])).toBe('failed');
    const again = d.listen('thread_messages', (p) => { got.push(p); }, stop.signal);
    await pause(100); await owner.query("SELECT pg_notify('thread_messages', 'back')");
    expect(await until(() => got.length > 0)).toBe(true);
    stop.abort(); await again; await one.end();
  });
  it('12: one that comes in the moment the connection is lost gets a new one, not the dead one', async () => {
    const two = db.pool('echo_api', 2), d = pgDatabase(two), stop = new AbortController(), got: string[] = [];
    let late: Promise<string> | undefined;
    // Asked before any listener has heard of the loss: nextTick runs ahead of their promises.
    two.on('connect', (c) => c.on('error', () => { process.nextTick(() => { late ??= d.listen('thread_messages', (p) => { got.push(p); }, stop.signal).then(() => 'ended', () => 'failed'); }); }));
    const first = d.listen('thread_messages', () => undefined, stop.signal).then(() => 'ended', () => 'failed');
    await pause(100);
    await owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND usename = 'echo_api'");
    expect(await first).toBe('failed');
    for (let i = 0; i < 50 && !got.length; i++) { await owner.query("SELECT pg_notify('thread_messages', 'new')"); await pause(20); }
    expect(got[0]).toBe('new');
    stop.abort(); expect(await late).toBe('ended'); await two.end();
  });
  it('20: nothing is written to a stream after it ended, though its read was still running', async () => {
    const t = await thread(), { s, port } = await live({});
    const x = await open(port, t.a, t.id), hold = await owner.connect(), late: string[] = [], write = ServerResponse.prototype.write;
    // Node only raises an error, which ends the process, when the other side never read what came before; the write itself is the fault.
    const spy = vi.spyOn(ServerResponse.prototype, 'write').mockImplementation(function (this: ServerResponse, ...a: unknown[]) { if (this.writableEnded) late.push(String(a[0])); return Reflect.apply(write, this, a) as boolean; });
    await pause(150);
    try {
      await call(app, 'POST', `/v1/threads/${t.id}`, { ck: t.b.ck, body: { body: 'hello' } });
      await until(() => x.text().includes('hello'));
      await hold.query('BEGIN'); await hold.query('LOCK TABLE app.mutes IN ACCESS EXCLUSIVE MODE');
      await owner.query("INSERT INTO app.thread_messages (entity_id, user_id, body) VALUES ($1, $2, 'too late')", [t.id, t.b.id]); // its trigger tells the stream
      await untilBlocked(owner);
      x.close(); await pause(100);
    } finally { await hold.query('ROLLBACK'); hold.release(); }
    await pause(200);
    spy.mockRestore();
    expect(late).toEqual([]);
    expect((await call(s, 'GET', '/v1/me', { ck: t.a.ck })).statusCode).toBe(200);
    await s.close();
  });
  it('20: a client that never reads is cut off, and cannot make the server hold an unbounded backlog for it', async () => {
    const t = await thread(), { s, port } = await live({});
    await owner.query("INSERT INTO app.thread_messages (entity_id, user_id, body) SELECT $1, $2, repeat(chr(1), 300) FROM generate_series(1, 12000)", [t.id, t.b.id]);
    // 22 MB (a control character is six bytes of JSON), sent until the cut: the system's own socket buffers hold some of it first, over 5 MB on Linux (CI run 50520826621).
    let closed = false;
    s.server.on('connection', (c) => c.on('close', () => { closed = true; }));
    const slow = connect(port, '127.0.0.1', () => { slow.write(`GET /v1/threads/${t.id}/stream HTTP/1.1\r\nhost: x\r\ncookie: ${S}=${t.a.ck}\r\nlast-event-id: 0\r\n\r\n`); });
    slow.pause(); slow.on('error', () => undefined);
    for (const end = Date.now() + 15_000; Date.now() < end && !closed;) { await owner.query("SELECT pg_notify('thread_messages', $1) FROM generate_series(1, 5)", [JSON.stringify({ entity_id: t.id, message_id: 1 })]); await pause(20); }
    expect(closed).toBe(true);
    slow.destroy(); await s.close();
  }, 20_000);
  it('31: ending a session ends its streams: at the next message, or the next heartbeat', async () => {
    const t = await thread(), { s, port } = await live({ streamBeatMs: 150 }), quiet = await live({});
    const beat = await open(port, t.a, t.id), read = await open(quiet.port, t.a, t.id);
    await pause(200);
    await owner.query('DELETE FROM app.sessions WHERE token_hash = $1', [hash(t.a.ck)]);
    expect(await until(() => beat.ended())).toBe(true);
    expect(read.ended()).toBe(false);
    await call(app, 'POST', `/v1/threads/${t.id}`, { ck: t.b.ck, body: { body: 'after the end' } });
    expect(await until(() => read.ended())).toBe(true);
    expect(read.text()).not.toContain('after the end');
    await s.close(); await quiet.s.close();
  });
});

describe('11 and 15: the worker\'s stages do not wait for one another', () => {
  const phone = async (b: U, name: string) => {
    const sid = (await owner.query("INSERT INTO app.sessions (token_hash, user_id, expires_at, kind) VALUES (sha256($2::bytea), $1, now() + interval '1 day', 'MOBILE') RETURNING session_id", [b.id, Buffer.from(name)])).rows[0].session_id;
    await owner.query("INSERT INTO app.push_tokens (token, user_id, platform, session_id) VALUES ($3, $1, 'ios', $2)", [b.id, sid, `ExponentPushToken[${name}]`]);
  };
  const card = (a: U, n = 1) => owner.query("INSERT INTO app.outbox_events (topic, user_id, payload) SELECT 'CARD_PUBLISHED', $1, '{\"entity_id\": 1}' FROM generate_series(1, $2::int)", [a.id, n]);
  const quiet = async () => { await owner.query('UPDATE app.outbox_events SET delivered_at = now() WHERE delivered_at IS NULL'); await owner.query("UPDATE app.jobs SET next_run = now() + interval '1 day'"); };
  const ROTA = { start: '2026-11-30', handoverHourIst: 10, people: [{ id: 'asha', role: 'x' }] };
  it('a stage that fails stops neither the next one nor the next tick', async () => {
    await quiet();
    const order: string[] = [], errors: string[] = [];
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '40 minutes'");
    const a = await user(), b = await user(); await friends(a, b); await phone(b, 'workerxxxxxx'); await card(a);
    const w = startWorker(pool, { info: () => undefined, error: (o) => { errors.push(String((o as { stage?: string }).stage)); } }, 40,
      { send: async (ms) => { order.push('push'); return ms.map(() => ({ ok: true as const })); } },
      { pager: { page: async (p) => { order.push(p.rule); throw new Error('pager down'); } }, rota: ROTA });
    expect(await until(() => order.includes('push'))).toBe(true); // the failing pager did not stop it
    await w.stop();
    expect(order[0]).toBe('DETECTION_LAG');
    expect(errors).toContain('detection');
  });
  it('a tick that is still running when the next is due is left to finish: ticks never overlap', async () => {
    await quiet();
    const a = await user(), b = await user(); await friends(a, b); await phone(b, 'slowpushxxxx'); await card(a);
    let sends = 0, free: () => void = () => undefined;
    const held = new Promise<void>((r) => { free = r; });
    const w = startWorker(pool, undefined, 20, { send: async (ms) => { sends++; await held; return ms.map(() => ({ ok: true as const })); } });
    try {
      expect(await until(() => sends === 1)).toBe(true);
      await pause(200); // the pass's other lanes have found nothing and ended
      await card(a); await pause(400); // twenty ticks' time: an overlapping one would send this now
      expect(sends).toBe(1);
    } finally { free(); }
    expect(await until(() => sends === 2)).toBe(true);
    await w.stop();
  });
  it('when most pushes are refused the person on call is paged, once, and one refusal alone is not an outage (S7-L3)', async () => {
    await quiet();
    const pages: { rule: string; count: number; summary: string; runbook: string }[] = [], a = await user(), b = await user(); await friends(a, b); await phone(b, 'refusedxxxxx');
    let sent = 0;
    let down = true; // the pager fails once: the page is sent again at the next pass
    const w = startWorker(pool, undefined, 30, { send: async (ms) => { sent += ms.length; return ms.map(() => ({ ok: false as const, reason: 'REFUSED' as const })); } }, { pager: { page: async (p) => { if (p.rule === 'PUSH_REFUSED' && down) { down = false; throw new Error('pager down'); } pages.push(p); } }, rota: ROTA });
    const push = () => pages.filter((p) => p.rule === 'PUSH_REFUSED');
    await card(a); expect(await until(() => sent === 1)).toBe(true); await pause(100);
    expect(push()).toEqual([]);
    const c = await owner.connect(); // all six in one pass
    try { await c.query('BEGIN'); await c.query("INSERT INTO app.outbox_events (topic, user_id, payload) SELECT 'CARD_PUBLISHED', $1, '{\"entity_id\": 1}' FROM generate_series(1, 6)", [a.id]); await c.query('COMMIT'); } finally { c.release(); }
    expect(await until(() => push().length > 0)).toBe(true);
    await card(a, 6); expect(await until(() => sent === 13)).toBe(true); await pause(100);
    expect(push().map((p) => [p.count, p.summary, p.runbook])).toEqual([[7, 'the push service refused 7 of 7 notifications; they are not tried again', 'docs/runbooks/push-refused.md']]); // the second try says all that was refused by then
    expect(existsSync(push()[0]!.runbook)).toBe(true);
    await w.stop();
    expect([{ answered: 10, refused: 5 }, { answered: 11, refused: 5 }, { answered: 4, refused: 4 }].map(mostlyRefused)).toEqual([true, false, false]);
  });
  it('refusals a few at a time are an outage too; it is paged once a window, again if the page failed, and old successes do not hide it (S7-L3)', () => {
    const from = new Date(0), later = new Date(60_000), one = { answered: 1, refused: 1 }, none = { answered: 0, refused: 0 }, all = { answered: 6, refused: 6 };
    const slow = refusedPushes();
    expect([0, 1, 2, 3].map((i) => slow.add(one, i ? later : from, i * 60_000))).toEqual([null, null, null, null]);
    expect(slow.add(one, later, 240_000)).toEqual({ answered: 5, refused: 5, from });
    expect(slow.add(none, later, 300_000)).toEqual({ answered: 5, refused: 5, from }); // the page failed: it is still owed
    slow.paged(300_000);
    expect(slow.add(all, later, 360_000)).toBeNull(); // the same outage
    expect(slow.add(none, later, 300_000 + REFUSED_WINDOW_MS - 1)).toBeNull();
    expect(slow.add(none, later, 300_000 + REFUSED_WINDOW_MS)).toEqual({ ...all, from: later }); // what was refused since the last page
    const busy = refusedPushes();
    expect(busy.add({ answered: 1000, refused: 0 }, from, 0)).toBeNull();
    expect(busy.add(all, later, 60_000)).toEqual({ ...all, from: later }); // one bad pass is enough, whatever went before
    expect(busy.add({ answered: 100, refused: 0 }, later, 120_000)).toEqual({ ...all, from: later }); // and still owed after a page that failed
    const after = refusedPushes();
    after.add({ answered: 1000, refused: 0 }, from, 0);
    for (let i = 0; i < 4; i++) expect(after.add(one, later, REFUSED_WINDOW_MS + i)).toBeNull();
    expect(after.add(one, later, REFUSED_WINDOW_MS + 4)).toEqual({ answered: 5, refused: 5, from: later });
  });
});

describe('25, 29, 32: what a person types is never a server error', () => {
  const WIDE = '\uFDFA'; // one character that becomes eighteen when normalized
  it('text that grows past its limit when cleaned, and a date no calendar has, are refused with 400', async () => {
    const u = await user();
    const ev = (over: object) => call(app, 'POST', '/v1/events', { ck: u.ck, body: { events: [{ event_id: randomUUID(), type: 'SEARCH', surface: 'feed', occurred_at: new Date().toISOString(), ...over }] } });
    expect((await ev({ query: WIDE.repeat(120) })).statusCode).toBe(400);
    for (const at of ['2026-02-30T00:00:00Z', '2026-13-01T00:00:00Z', '2026-01-01T24:00:01Z']) expect([at, (await ev({ occurred_at: at })).statusCode]).toEqual([at, 400]);
    expect((await ev({ occurred_at: '2028-02-29T00:00:00Z' })).statusCode).toBe(200);
    const v = await user(); await friends(u, v);
    expect((await call(app, 'POST', '/v1/threads/1', { ck: u.ck, body: { body: WIDE.repeat(300) } })).statusCode).toBe(400);
    expect((await call(app, 'POST', '/v1/reports', { ck: u.ck, body: { kind: 'USER', id: v.id, reason: 'SPAM', note: WIDE.repeat(300) } })).statusCode).toBe(400);
  });
});

describe('24, 27, 30, 34, 45 and 46', () => {
  it('24: only a play where the extension watches is marked as captured automatically', async () => {
    const u = await user(), t = await extension(u);
    const save = async (url: string) => { expect((await call(app, 'POST', '/v1/capture', { bearer: t, body: { url, title: 'A title' } })).statusCode).toBe(200); };
    for (const url of ['https://open.spotify.com/track/v1', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://example.com/anything', 'https://spotify.com/x']) await save(url);
    const got = (await owner.query('SELECT e.canonical_url url, c.proof, c.source FROM app.captures c JOIN app.cultural_entities e USING (entity_id) WHERE c.user_id = $1 ORDER BY c.capture_id', [u.id])).rows;
    expect(got.map((r) => [new URL(r.url).hostname, r.proof, r.source])).toEqual([['open.spotify.com', 'VERIFIED', 'EXTENSION'], ['youtube.com', 'VERIFIED', 'EXTENSION'], ['example.com', 'LOGGED', 'EXTENSION'], ['spotify.com', 'LOGGED', 'EXTENSION']]);
  });
  it('27: an extension can sign itself out', async () => {
    const u = await user(), t = await extension(u);
    expect((await call(app, 'POST', '/v1/auth/logout', { bearer: t })).statusCode).toBe(200);
    expect((await call(app, 'POST', '/v1/auth/logout', { bearer: t })).statusCode).toBe(401);
    expect((await call(app, 'GET', '/v1/me', { ck: u.ck })).statusCode).toBe(200);
  });
  it('30 and 45: one person stores at most 500 captures and 20,000 events a day', async () => {
    const u = await user(), w = "floor(extract(epoch FROM now()) / 86400)";
    const spend = (k: string, used: number) => owner.query(`INSERT INTO app.rate_windows VALUES ($1, ${w}, $2, 86400)`, [`day:${k}:u${u.id}`, used]);
    await spend('captures', 499); await spend('events', 19_997);
    const cap = () => call(app, 'POST', '/v1/capture', { ck: u.ck, body: { url: 'https://open.spotify.com/track/day1', title: 'Day' } });
    expect([(await cap()).statusCode, (await cap()).statusCode]).toEqual([200, 429]);
    const ev = (k: number) => call(app, 'POST', '/v1/events', { ck: u.ck, body: { events: Array.from({ length: k }, () => ({ event_id: randomUUID(), type: 'TAP', surface: 'feed', occurred_at: new Date().toISOString() })) } });
    expect([(await ev(3)).statusCode, (await ev(1)).statusCode]).toEqual([200, 429]);
  });
  it('30 and 45: only what is stored counts towards the day, so a phone that keeps trying does not use up its tomorrow', async () => {
    const u = await user(), used = async () => (await owner.query("SELECT key, n FROM app.rate_windows WHERE key LIKE 'day:%:u' || $1 ORDER BY key", [u.id])).rows.map((r) => r.n);
    const cap = async () => (await call(app, 'POST', '/v1/capture', { ck: u.ck, body: { url: 'https://open.spotify.com/track/day2', title: 'Day' } })).statusCode;
    expect([await cap(), await used()]).toEqual([200, [1]]);
    await owner.query("UPDATE app.rate_windows SET n = 500 WHERE key = 'day:captures:u' || $1", [u.id]);
    expect([await cap(), await cap(), await used()]).toEqual([429, 429, [500]]);
    await owner.query("UPDATE app.rate_windows SET n = 1 WHERE key = 'day:captures:u' || $1", [u.id]);
    await owner.query('UPDATE app.users SET ghost_mode = true WHERE user_id = $1', [u.id]);
    expect([await cap(), await used()]).toEqual([409, [1]]);
  });
  it('34: only development and tests may run on a key that is lost at the next restart', () => {
    for (const NODE_ENV of [undefined, '', 'production', 'Production', 'staging']) expect(() => kmsDecision({ NODE_ENV })).toThrow(/ECHO_KMS_LOCAL_KEY/);
    for (const NODE_ENV of ['development', 'test']) expect(() => kmsDecision({ NODE_ENV })).not.toThrow();
  });
  it('46: one message the push service refuses does not hold back the other 99', async () => {
    const stub = Fastify(), asked: number[] = [];
    stub.post('/push', async (req, rep) => {
      const ms = req.body as { to: string }[]; asked.push(ms.length);
      if (ms.some((m) => m.to.includes('big'))) return { data: ms.map(() => ({ status: 'error', details: { error: 'MessageTooBig' } })) };
      if (ms.some((m) => m.to.includes('poison'))) return rep.code(400).send({ errors: [{ code: 'VALIDATION_ERROR' }] });
      return { data: ms.map(() => ({ status: 'ok' })) };
    });
    await stub.listen({ port: 0, host: '127.0.0.1' });
    const push = expoPush({ url: `http://127.0.0.1:${(stub.server.address() as { port: number }).port}/push` });
    const send = (bad: (i: number) => boolean) => push.send(Array.from({ length: 100 }, (_, i) => ({ token: `ExponentPushToken[${bad(i) ? 'poison' : 'good'}${i}xxxxxx]`, title: 'x', body: 'y' })));
    const r = await send((i) => i === 37);
    expect(r.map((x, i) => (x.ok ? null : [i, x.reason])).filter(Boolean)).toEqual([[37, 'REFUSED']]);
    asked.length = 0;
    const all = await send(() => true); // every message refused: the cost stays bounded, the rest wait for the next try
    expect(asked.length).toBeLessThanOrEqual(30);
    expect(new Set(all.map((x) => (x.ok ? 'ok' : x.reason)))).toEqual(new Set(['REFUSED', 'FAILED']));
    expect(await push.send([{ token: 'ExponentPushToken[bigxxxxxxxxx]', title: 'x', body: 'y' }])).toEqual([{ ok: false, reason: 'REFUSED' }]); // the same message would be too big again
    await stub.close();
  });
});

describe('slice 6 recheck 2: what had no test or planted bug (nit 3), and the tag\'s key (S6R2-L1)', () => {
  it('a KMS that fails once does not stop signed-out requests for good', async () => {
    let fails = 1;
    const flaky = { ...kms, mac: async (a: string, b: string) => { if (a === 'rate-bucket' && fails-- > 0) throw new Error('kms down'); return kms.mac(a, b); } };
    const s = server({ kms: flaky }), get = async () => (await s.inject({ method: 'GET', url: '/v1/auth/methods' })).statusCode;
    expect([await get(), await get()]).toEqual([500, 200]);
    await s.close();
  });
  it('the /48 refusals are summed up once a minute that is over, never within it', async () => {
    let t = Date.parse('2026-12-07T10:50:05Z'); const lines: string[] = [];
    const s = server({ now: () => new Date(t), wideFactor: 2, limits: { ...ROOMY, read: [1, 3600] }, log: { write: (l: string) => { lines.push(l); } } });
    for (let i = 1; i <= 4; i++) await s.inject({ method: 'GET', url: '/v1/auth/methods', headers: { 'x-forwarded-for': `2001:db8:77:${i}::1` } });
    const sums = () => lines.map((l) => JSON.parse(l) as { msg: string; wideRefusals?: number }).filter((l) => l.msg.startsWith('rate limit: /48 refusals')).map((l) => l.wideRefusals);
    s.reportRate(); expect(sums()).toEqual([]);
    t += 60_000; s.reportRate(); s.reportRate(); expect(sums()).toEqual([2]);
    await s.close();
  });
  it('once a day\'s key is destroyed, no one can work out that day\'s tags again, the KMS holder included', async () => {
    const { key } = await app.securityLog.dayKey(), day = new Date().toISOString().slice(0, 10);
    const wrapped = (await owner.query('SELECT wrapped_key w FROM app.security_log_keys WHERE day = $1', [day])).rows[0].w as Buffer;
    expect((await kms.unwrap(wrapped)).equals(key)).toBe(true); // it is the stored day key, so it dies with it
    for (const p of [`rate-log.${day}`, 'rate-log', 'rate-bucket']) expect((await kms.mac(p, 'v1')).equals(key)).toBe(false);
    const c = await owner.connect();
    try {
      await c.query('BEGIN'); await c.query("SELECT app.shred_security_keys(now() + interval '200 days', 10000)");
      expect((await c.query('SELECT wrapped_key w FROM app.security_log_keys WHERE day = $1', [day])).rows[0].w).toBeNull();
    } finally { await c.query('ROLLBACK'); c.release(); }
  });
});
