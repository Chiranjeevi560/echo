/* The security log of ADR 0019 (D13-12, D13-10; LR-01 to LR-03): what the server records, how it seals it, the KMS and
   pager contracts, the detection rules, the on-call rota, residency, and the person's own view. The database's own
   rules (retention, floors, the reader, races) are in db/test/security-log.test.ts. */
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { startPg } from '../../../db/test/pg.ts';
import { buildServer } from '../src/infrastructure/http/server.ts';
import { kmsDecision, localKms } from '../src/infrastructure/adapters/kms/localKms.ts';
import { localPager, webhookPager } from '../src/infrastructure/adapters/pager/pagers.ts';
import { detectAll, detectOnce, RUNBOOK, startWorker } from '../src/infrastructure/adapters/postgres/worker.ts';
import { AGGREGATE_KEYS, CLOSE_DEADLINE_MS, countRows, FIRST_ROWS, LOSS_PAGE_EVERY_MS, type LossReport, MAX_REPEATS, QUEUE_MAX, securityLog, subjectOf, WRITERS } from '../src/infrastructure/http/securityLog.ts';
import { clientKey, WIDE_FACTOR, WIDE_MAX, WIDE_MIN, wideFactorDecision, wideKey } from '../src/domain/clientKey.ts';
import { agentOf, seal, SECURITY_EVENT_TYPES, securityEvent, unseal, utcDay } from '../src/domain/securityEvents.ts';
import { evaluate, lossPage, onCall, RULES, type Rota } from '../src/domain/detection.ts';
import { residencyDecision } from '../src/domain/residency.ts';
import { POOL_DEFAULT, POOL_LIMIT, poolDecision } from '../src/domain/pool.ts';
import type { Page } from '../src/application/ports.ts';

const ORIGIN = 'https://echo.test', BIG: [number, number] = [100_000, 60];
const ROTA: Rota = { start: '2026-11-30', handoverHourIst: 10, people: [{ id: 'asha', role: 'eng' }, { id: 'ravi', role: 'eng' }] };

describe('which requests are security events', () => {
  it('sign-in routes log their success and their failure; refusals and errors log whatever the route; reads do not', () => {
    const cases: [string, string | undefined, number, string | null, string | null][] = [
      ['POST', '/v1/auth/passkey/login/verify', 200, null, 'SIGN_IN'], ['POST', '/v1/auth/passkey/login/verify', 401, 'SIGN_IN', 'SIGN_IN_FAILED'],
      ['POST', '/v1/auth/passkey/register/verify', 200, null, 'SIGN_UP'], ['POST', '/v1/auth/recovery/use', 401, 'RECOVERY_REJECTED', 'SIGN_IN_FAILED'],
      ['POST', '/v1/auth/recovery/use', 200, null, 'RECOVERY_USED'], ['POST', '/v1/auth/stepup/passkey', 400, 'BAD_REQUEST', 'STEP_UP_FAILED'],
      ['POST', '/v1/auth/passkey/add/verify', 200, null, 'PASSKEY_ADDED'], ['POST', '/v1/auth/passkey/add/verify', 403, 'STEP_UP', 'FORBIDDEN'],
      ['DELETE', '/v1/me', 200, null, 'ACCOUNT_DELETED'], ['GET', '/v1/export', 200, null, 'EXPORT'], ['PUT', '/v1/ops/flags/:name', 200, null, 'FLAG_CHANGED'],
      ['POST', '/v1/ops/reports/:id', 200, null, 'STAFF_ACTION'], ['DELETE', '/v1/devices/:id', 200, null, 'DEVICE_UNLINKED'],
      ['GET', '/v1/feed', 429, 'SLOW_DOWN', 'RATE_LIMITED'], ['GET', '/v1/feed', 401, 'SIGN_IN', 'UNAUTHENTICATED'], ['GET', '/v1/feed', 500, 'INTERNAL', 'SERVER_ERROR'],
      ['POST', '/v1/capture', 403, 'BAD_ORIGIN', 'BAD_ORIGIN'], ['POST', '/v1/capture', 422, 'IDEMPOTENCY_REUSED', 'IDEMPOTENCY_MISMATCH'],
      ['GET', '/v1/feed', 200, null, null], ['POST', '/v1/capture', 200, null, null], ['GET', undefined, 404, 'NOT_FOUND', null], ['POST', '/v1/capture', 400, 'BAD_REQUEST', null],
      ['POST', '/v1/capture', 409, 'IDEMPOTENCY_IN_PROGRESS', null],
    ];
    for (const [m, r, s, code, want] of cases) expect([m, r, s, code, securityEvent(m, r, s, code)]).toEqual([m, r, s, code, want]);
    expect(securityEvent('POST', '/v1/capture', 403, 'FORBIDDEN', true)).toBe('PLAIN_HTTP_REFUSED');
  });
  it('the closed list matches the database CHECK in migration 0017', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync('db/migrations/0017_scan_findings.sql', 'utf8');
    const check = /security_events_event_type_check CHECK \(event_type IN \(([^)]*)\)\)/.exec(sql)![1]!;
    expect([...check.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1])).toEqual([...SECURITY_EVENT_TYPES]);
  });
  it('seals each field under the day key, bound to its field name; any wrong key, field or byte fails', () => {
    const k = localKmsKey(), s = seal(k, 'ip', '203.0.113.9');
    expect(unseal(k, 'ip', s)).toBe('203.0.113.9');
    expect(s.length).toBe(12 + 16 + 11);
    expect(seal(k, 'ip', '203.0.113.9').equals(s)).toBe(false); // a fresh nonce each time
    expect(() => unseal(k, 'agent', s)).toThrow();
    expect(() => unseal(localKmsKey(), 'ip', s)).toThrow();
    const bad = Buffer.from(s); bad[bad.length - 1] = bad[bad.length - 1]! ^ 1;
    expect(() => unseal(k, 'ip', bad)).toThrow();
    expect(utcDay(new Date('2026-12-06T23:59:59.999+05:30'))).toBe('2026-12-06');
    expect(utcDay(new Date('2026-12-07T05:29:59Z'))).toBe('2026-12-07');
    expect(agentOf(`Mozilla\u0000\n${'x'.repeat(600)}`)).toHaveLength(512);
    expect(agentOf(undefined)).toBe('');
  });
});
const localKmsKey = () => Buffer.from(Array.from({ length: 32 }, () => Math.floor(Math.random() * 256)));

describe('the KMS port: the local adapter keeps the contract a cloud KMS keeps', () => {
  it('wraps data keys only it can unwrap, and makes keyed hashes per purpose', async () => {
    const kms = localKms(), other = localKms();
    const { plain, wrapped } = await kms.newDataKey();
    expect(plain).toHaveLength(32);
    expect((await kms.unwrap(wrapped)).equals(plain)).toBe(true);
    await expect(other.unwrap(wrapped)).rejects.toThrow();
    const bad = Buffer.from(wrapped); bad[20] = bad[20]! ^ 1;
    await expect(kms.unwrap(bad)).rejects.toThrow();
    expect((await kms.mac('a', '42')).equals(await kms.mac('a', '42'))).toBe(true);
    expect((await kms.mac('a', '42')).equals(await kms.mac('b', '42'))).toBe(false);
    expect((await kms.mac('a', '42')).equals(await other.mac('a', '42'))).toBe(false);
    expect(await kms.mac('a', '42')).toHaveLength(32);
    expect(() => localKms(Buffer.alloc(16))).toThrow(/32 bytes/);
  });
  it('production refuses to start without a kept key; a kept key gives the same hashes after a restart', async () => {
    expect(() => kmsDecision({ NODE_ENV: 'production' })).toThrow(/ECHO_KMS_LOCAL_KEY is required in production/);
    expect(() => kmsDecision({ ECHO_KMS_LOCAL_KEY: 'c2hvcnQ' })).toThrow(/^ECHO_KMS_LOCAL_KEY must be 32 bytes, base64url$/);
    const key = Buffer.alloc(32, 7).toString('base64url');
    expect((await kmsDecision({ NODE_ENV: 'production', ECHO_KMS_LOCAL_KEY: key }).mac('s', '1')).equals(await kmsDecision({ ECHO_KMS_LOCAL_KEY: key }).mac('s', '1'))).toBe(true);
    expect(kmsDecision({ NODE_ENV: 'development' })).toBeTruthy();
  });
  it('production keeps the security log in India (CERT-In FAQ Q36)', () => {
    expect(() => residencyDecision({ NODE_ENV: 'production' })).toThrow(/must be a region in India/);
    expect(() => residencyDecision({ NODE_ENV: 'production', SECURITY_LOG_REGION: 'fra1' })).toThrow(/must be a region in India/);
    expect(() => residencyDecision({ NODE_ENV: 'production', SECURITY_LOG_REGION: 'us-east-1' })).toThrow();
    expect(() => residencyDecision({ NODE_ENV: 'production', SECURITY_LOG_REGION: 'toString' })).toThrow();
    for (const r of ['blr1', 'ap-south-1', 'asia-south1', 'centralindia']) expect(() => residencyDecision({ NODE_ENV: 'production', SECURITY_LOG_REGION: r })).not.toThrow();
    expect(() => residencyDecision({})).not.toThrow();
  });
});

describe('detection rules and the on-call rota (LR-03, D12-14)', () => {
  it('a rule fires at its threshold over all subjects, or per subject; events with no subject never count per subject', () => {
    const at = (type: string, n: number, subject: string | null = null) => ({ type, subject, n });
    expect(evaluate([at('SIGN_IN_FAILED', 49)]).map((f) => f.rule.id)).toEqual([]);
    expect(evaluate([at('SIGN_IN_FAILED', 30), at('SIGN_IN_FAILED', 20, 'aa')]).map((f) => [f.rule.id, f.count])).toEqual([['SIGN_IN_FAILURES', 50]]);
    expect(evaluate([at('STEP_UP_FAILED', 4, 'aa'), at('STEP_UP_FAILED', 4, 'bb'), at('STEP_UP_FAILED', 9)]).map((f) => f.rule.id)).toEqual([]);
    expect(evaluate([at('STEP_UP_FAILED', 5, 'bb'), at('STEP_UP_FAILED', 4, 'aa')]).map((f) => [f.rule.id, f.subject])).toEqual([['STEP_UP_FAILURES', 'bb']]);
    expect(evaluate([at('FORBIDDEN', 20, 'aa'), at('BAD_ORIGIN', 10, 'aa')]).map((f) => f.rule.id)).toEqual(['PROBING']);
    expect(evaluate([at('SSRF_BLOCKED', 1)]).map((f) => [f.rule.id, f.rule.severity])).toEqual([['SSRF', 'page']]);
    expect(evaluate([at('FLAG_CHANGED', 1)]).map((f) => [f.rule.id, f.rule.severity])).toEqual([['PRIVILEGED_CHANGE', 'notify']]);
    expect(evaluate([at('SIGN_IN', 10_000), at('EXPORT', 500)])).toEqual([]);
    for (const r of RULES) for (const t of r.types) expect(SECURITY_EVENT_TYPES).toContain(t);
  });
  it('people take a week each from Monday 10:00 India time; the next is secondary', () => {
    expect(onCall(ROTA, new Date('2026-11-30T04:30:00Z'))).toEqual({ primary: 'asha', secondary: 'ravi' });
    expect(onCall(ROTA, new Date('2026-12-07T04:29:59Z'))).toEqual({ primary: 'asha', secondary: 'ravi' });
    expect(onCall(ROTA, new Date('2026-12-07T04:30:00Z'))).toEqual({ primary: 'ravi', secondary: 'asha' });
    expect(onCall(ROTA, new Date('2026-12-14T05:00:00Z')).primary).toBe('asha');
    expect(() => onCall(ROTA, new Date('2026-11-29T00:00:00Z'))).toThrow(/starts after/);
    expect(() => onCall({ ...ROTA, start: '2026-12-01' }, new Date('2026-12-09T00:00:00Z'))).toThrow(/Monday/);
    // A handover before 05:30 India time falls on the previous day in UTC: the day is judged in India time.
    expect(onCall({ ...ROTA, handoverHourIst: 2 }, new Date('2026-11-29T20:30:00Z')).primary).toBe('asha');
    expect(() => onCall({ ...ROTA, start: '2026-12-01', handoverHourIst: 2 }, new Date('2026-12-09T00:00:00Z'))).toThrow(/Monday/);
    expect(() => onCall({ ...ROTA, people: [] }, new Date())).toThrow(/no one/);
  });
  it('the committed rota is valid and covers every hour of the next 90 days', async () => {
    const { readFileSync } = await import('node:fs');
    const rota = JSON.parse(readFileSync('docs/runbooks/on-call.json', 'utf8')) as Rota;
    for (let h = 0; h < 90 * 24; h++) expect(onCall(rota, new Date(Date.now() + h * 3600_000)).primary).toMatch(/^[a-z][a-z0-9_-]+$/);
  });
  it('pagers: the local one records, the webhook one posts JSON with its token and fails on a refusal', async () => {
    const p: Page = { rule: 'R', severity: 'page', summary: 's', count: 3, from: new Date(0), to: new Date(1000), onCall: 'asha', runbook: RUNBOOK };
    const local = localPager();
    await local.page(p);
    expect(local.pages).toEqual([p]);
    const got: { auth: string | undefined; body: unknown }[] = [];
    let status = 202;
    const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { got.push({ auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(status).end(); }); });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/hook`;
    await webhookPager(url, 'tok').page(p);
    expect(got).toEqual([{ auth: 'Bearer tok', body: { ...p, from: '1970-01-01T00:00:00.000Z', to: '1970-01-01T00:00:01.000Z' } }]);
    status = 500;
    await expect(webhookPager(url, 'tok').page(p)).rejects.toThrow(/500/);
    srv.close();
    expect(() => webhookPager('http://pager.example/hook', 't')).toThrow(/https/);
  });
});

describe('the server writes the log', () => {
  let db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, app: ReturnType<typeof buildServer>, n = 0;
  const kms = localKms();
  beforeAll(async () => {
    db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner');
    app = buildServer({ pool, origin: ORIGIN, devAuth: true, trustProxy: ['127.0.0.1'], kms, limits: { auth: BIG, capture: BIG, write: BIG, read: [6, 3600], account: BIG, message: BIG, report: BIG, social: BIG, privacy: BIG, publish: BIG } });
  }, 60_000);
  afterAll(async () => { await app?.close(); await pool?.end(); await owner?.end(); db?.stop(); });
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie = '', payload?: object, headers: Record<string, string> = {}) => {
    const r = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: { origin: ORIGIN, cookie, 'user-agent': 'EchoTest/1.0', 'x-forwarded-for': '203.0.113.7', ...headers } });
    await app.securityLog.idle();
    return r;
  };
  const signUp = async () => {
    const r = await call('POST', '/v1/dev/session', '', { handle: `s_${++n}`, country: 'IN', adult: true, terms: 1 });
    return { id: r.json().userId as number, ck: `__Host-echo=${r.cookies.find((c) => c.name === '__Host-echo')!.value}`, rid: r.headers['x-request-id'] as string };
  };
  const rows = async (where = 'true', params: unknown[] = []) => (await owner.query(`SELECT * FROM app.security_events WHERE ${where} ORDER BY occurred_at`, params)).rows;
  const open = async (r: { key_day: Date; sealed_ip: Buffer; sealed_agent: Buffer }) => {
    const k = (await owner.query('SELECT wrapped_key FROM app.security_log_keys WHERE day = $1', [r.key_day])).rows[0].wrapped_key as Buffer;
    const key = await kms.unwrap(k);
    return [unseal(key, 'ip', r.sealed_ip), unseal(key, 'agent', r.sealed_agent)];
  };

  it('a sign-in is logged with the person as a keyed hash and the address and agent sealed; ordinary reads are not', async () => {
    const u = await signUp();
    const [row] = await rows('request_id = $1', [u.rid]);
    expect(row).toMatchObject({ event_type: 'SIGN_IN', route: '/v1/dev/session', status: 200, subject: await subjectOf(kms, u.id) });
    expect(row.subject.equals(Buffer.from(String(u.id)))).toBe(false);
    expect(await open(row)).toEqual(['203.0.113.7', 'EchoTest/1.0']);
    // Nothing in the row says the address or the person in clear.
    expect(JSON.stringify(row)).not.toMatch(/203\.0\.113\.7|EchoTest/);
    const before = (await rows()).length;
    expect((await call('GET', '/v1/me', u.ck)).statusCode).toBe(200);
    expect((await rows()).length).toBe(before);
  });
  it('a failed sign-in, a refusal and a rate-limited request are each logged, with no subject when no one is signed in', async () => {
    const r = await call('POST', '/v1/auth/recovery/use', '', { handle: 'nobody_here', code: 'AAAA-AAAA-AAAA-AAAA' });
    expect(r.statusCode).toBe(401);
    expect(await rows('request_id = $1', [r.headers['x-request-id']])).toMatchObject([{ event_type: 'SIGN_IN_FAILED', status: 401, subject: null }]);
    const s = await call('GET', '/v1/feed');
    expect(await rows('request_id = $1', [s.headers['x-request-id']])).toMatchObject([{ event_type: 'UNAUTHENTICATED', status: 401, route: '/v1/feed' }]);
    const o = await call('POST', '/v1/capture', '__Host-echo=x', { url: 'https://x' }, { origin: 'https://evil.example' });
    expect(await rows('request_id = $1', [o.headers['x-request-id']])).toMatchObject([{ event_type: 'BAD_ORIGIN', status: 403 }]);
    const h = await call('POST', '/v1/capture', '', { url: 'https://x' }, { 'x-forwarded-proto': 'http' });
    expect(await rows('request_id = $1', [h.headers['x-request-id']])).toMatchObject([{ event_type: 'PLAIN_HTTP_REFUSED', status: 403 }]);
    // A flood of plain-HTTP writes (refused before the rate limiter) writes the first at once and the count of the rest
    // when the minute is over; every one is counted (review of slice 2, L3: at least one row, not just at most two).
    const flood = [];
    for (let i = 0; i < 5; i++) flood.push((await call('POST', '/v1/capture', '', { url: 'https://x' }, { 'x-forwarded-proto': 'http', 'x-forwarded-for': '203.0.113.99' })).headers['x-request-id']);
    const first = await rows('request_id = ANY($1)', [flood]);
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(first.length).toBeLessThanOrEqual(2); // 2 only if a minute turned
    app.securityLog.flush(true); await app.securityLog.idle();
    const all = await rows('request_id = ANY($1)', [flood]);
    expect(all.every((r) => r.event_type === 'PLAIN_HTTP_REFUSED')).toBe(true);
    expect(all.reduce((t, r) => t + r.repeats, 0)).toBe(5);
  });
  it('is recorded whatever the person\'s consent: Ghost Mode and Sec-GPC do not stop it (ADR 0019 decision 5)', async () => {
    const u = await signUp();
    expect((await call('PUT', '/v1/privacy', u.ck, { ghost: true, taste: false, ads: false }, { 'sec-gpc': '1' })).statusCode).toBe(200);
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) statuses.push((await call('GET', '/v1/log', u.ck, undefined, { 'sec-gpc': '1' })).statusCode);
    expect(statuses).toContain(429);
    const subject = await subjectOf(kms, u.id);
    app.securityLog.flush(true); await app.securityLog.idle();
    expect((await rows('subject = $1 AND event_type = $2', [subject, 'RATE_LIMITED'])).reduce((t, r) => t + r.repeats, 0)).toBe(statuses.filter((x) => x === 429).length);
  });
  it('the person sees their own security activity and nobody else\'s, and the export carries it', async () => {
    const a = await signUp(), b = await signUp();
    await call('GET', '/v1/flags', a.ck); // a read: not an event
    const mine = (await call('GET', '/v1/me/security-activity', a.ck)).json().events as { type: string; route: string }[];
    expect(mine.map((e) => e.type)).toEqual(['SIGN_IN']);
    expect(Object.keys((await call('GET', '/v1/me/security-activity', a.ck)).json().events[0]).sort()).toEqual(['at', 'route', 'type']);
    expect((await call('GET', '/v1/me/security-activity', b.ck)).json().events.map((e: { type: string }) => e.type)).toEqual(['SIGN_IN']);
    // Only this person's subject is set; a hash for someone else is never accepted from the request.
    expect((await call('GET', '/v1/me/security-activity?subject=00', a.ck)).statusCode).toBe(400);
    const exp = (await call('GET', '/v1/export', a.ck)).json();
    expect(exp.security_events.map((e: { type: string }) => e.type)).toEqual(['SIGN_IN']);
    // The export itself is logged after it is sent, so the next export shows it.
    expect((await call('GET', '/v1/export', a.ck)).json().security_events.map((e: { type: string }) => e.type)).toEqual(['SIGN_IN', 'EXPORT']);
    expect((await call('GET', '/v1/export', b.ck)).json().security_events.map((e: { type: string }) => e.type)).toEqual(['SIGN_IN']);
  });
  it('account deletion keeps the person\'s events, linked only by the keyed hash (legal duty, ADR 0019 decision 7)', async () => {
    const u = await signUp(), subject = await subjectOf(kms, u.id);
    expect((await call('DELETE', '/v1/me', u.ck)).statusCode).toBe(200);
    expect((await owner.query('SELECT 1 FROM app.users WHERE user_id = $1', [u.id])).rows).toEqual([]);
    expect((await rows('subject = $1', [subject])).map((r) => r.event_type)).toEqual(['SIGN_IN', 'ACCOUNT_DELETED']);
  });
  it('a write that fails never fails the response, and is logged', async () => {
    const lines: string[] = [];
    const broken = buildServer({ pool: { connect: pool.connect.bind(pool), query: async (t: string, p?: unknown[]) => { if (t.includes('security_record')) throw new Error('db down'); return pool.query(t, p); }, end: async () => {} } as unknown as pg.Pool,
      origin: ORIGIN, kms, log: { write: (l: string) => { lines.push(l); } } });
    const r = await broken.inject({ method: 'GET', url: '/v1/feed' });
    await broken.securityLog.idle();
    expect(r.statusCode).toBe(401);
    expect(lines.some((l) => l.includes('security log write failed') && l.includes('UNAUTHENTICATED'))).toBe(true);
    await broken.close();
  });
  it('a write that crossed midnight (UTC) seals again under the new day\'s key, once', async () => {
    let refused = 0;
    const shim = { connect: pool.connect.bind(pool), end: async () => {}, query: async (t: string, p?: unknown[]) => {
      if (t.includes('security_record') && refused++ === 0) throw Object.assign(new Error('KEY_DAY'), { code: 'EC020' });
      return pool.query(t, p);
    } } as unknown as pg.Pool;
    const late = buildServer({ pool: shim, origin: ORIGIN, kms });
    const r = await late.inject({ method: 'GET', url: '/v1/feed' });
    await late.securityLog.idle();
    expect(refused).toBe(2);
    expect(await rows('request_id = $1', [r.headers['x-request-id']])).toMatchObject([{ event_type: 'UNAUTHENTICATED' }]);
    await late.close();
  });
  it('two servers starting a day at once both seal under the one kept key (forced race: both offer a key before either stores it)', async () => {
    await owner.query("DELETE FROM app.security_log_keys WHERE day = (clock_timestamp() AT TIME ZONE 'UTC')::date");
    // A KMS that holds each new key until both servers have asked for one, so both offers race to the database.
    let waiting: (() => void)[] = [];
    const racing = { ...kms, async newDataKey() {
      const k = await kms.newDataKey();
      await new Promise<void>((r) => { waiting.push(r); if (waiting.length === 2) { for (const w of waiting) w(); waiting = []; } });
      return k;
    } };
    const one = buildServer({ pool, origin: ORIGIN, kms: racing }), two = buildServer({ pool, origin: ORIGIN, kms: racing });
    const [r1, r2] = await Promise.all([one.inject({ method: 'GET', url: '/v1/feed', headers: { 'user-agent': 'one' } }), two.inject({ method: 'GET', url: '/v1/feed', headers: { 'user-agent': 'two' } })]);
    await Promise.all([one.securityLog.idle(), two.securityLog.idle()]);
    const got = await rows('request_id = ANY($1)', [[r1.headers['x-request-id'], r2.headers['x-request-id']]]);
    expect(got).toHaveLength(2);
    expect((await Promise.all(got.map(open))).map((x) => x[1]).sort()).toEqual(['one', 'two']);
    await one.close(); await two.close();
  });
  it('a flood of 1,000 refusals from one client is two rows whose counts add up to 1,000, not 1,000 rows (review of slice 2, M1)', async () => {
    let t = Date.parse('2026-12-07T10:00:05Z');
    const tight = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] } });
    const ip = '198.51.100.77', ids: string[] = [], statuses: number[] = [];
    const hit = async () => { const r = await tight.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': ip, 'user-agent': 'flood/1' } }); ids.push(r.headers['x-request-id'] as string); statuses.push(r.statusCode); };
    for (let i = 0; i < 1001; i++) await hit();
    await tight.securityLog.idle();
    expect(statuses[0]).toBe(401);
    expect(statuses.slice(1).every((x) => x === 429)).toBe(true);
    // The first refusal of each type is written at once; the other 999 429s wait for the minute to end.
    // (Each type's first row is written as its response is sent; the two writes may land in either order.)
    expect((await rows('request_id = ANY($1)', [ids])).map((r) => [r.event_type, r.repeats]).sort()).toEqual([['RATE_LIMITED', 1], ['UNAUTHENTICATED', 1]]);
    t += 60_000; // the next minute: its first 429 writes the last minute's count, then itself
    await hit(); await tight.securityLog.idle();
    const got = await rows('request_id = ANY($1)', [ids]);
    // (The count and the new minute's first row are written at once, in either order.)
    expect(got.map((r) => [r.event_type, r.repeats, r.request_id === ids[1000]]).sort()).toEqual([['RATE_LIMITED', 1, false], ['RATE_LIMITED', 1, false], ['RATE_LIMITED', 999, true], ['UNAUTHENTICATED', 1, false]]);
    // The count row names the client like any other: its address is sealed under the day's key.
    expect(await open(got.find((r) => r.repeats === 999))).toEqual([ip, 'flood/1']);
    // Shutdown writes what is still counted (none here) and leaves nothing pending.
    await tight.close();
    expect((await rows('request_id = ANY($1)', [ids])).reduce((n, r) => n + r.repeats, 0)).toBe(1002);
  });
  it('a flood from 1,000 addresses in one IPv6 /64 is one client: one rate bucket, and rows whose counts add up to 1,000 (re-review of slice 5, N-M1)', async () => {
    const t = Date.parse('2026-12-07T10:30:05Z');
    const tight = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] } });
    const ids: string[] = [], statuses: number[] = [];
    const hit = async (ip: string) => { const r = await tight.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': ip } }); ids.push(r.headers['x-request-id'] as string); statuses.push(r.statusCode); return r.statusCode; };
    // Each request from a new address in 2001:db8:5:1::/64, as one host on a routed /64 can send them.
    for (let i = 1; i <= 1000; i++) await hit(`2001:db8:5:1:${(i >> 8).toString(16)}:${(i & 255).toString(16)}:${i.toString(16)}:1`);
    expect(statuses[0]).toBe(401);
    expect(statuses.filter((x) => x === 429)).toHaveLength(999);
    await tight.securityLog.idle();
    expect((await rows('request_id = ANY($1)', [ids])).length).toBe(2);
    // Another /64 is another client; an IPv4-mapped address is its IPv4 address.
    expect(await hit('2001:db8:5:2::1')).toBe(401);
    expect(await hit('::ffff:198.51.100.79')).toBe(401);
    expect(await hit('198.51.100.79')).toBe(429);
    await tight.close();
    const got = await rows('request_id = ANY($1)', [ids]);
    expect(got.length).toBeLessThanOrEqual(6);
    expect(got.filter((r) => r.event_type === 'RATE_LIMITED').reduce((n, r) => n + r.repeats, 0)).toBe(1000);
    expect(got.filter((r) => r.event_type === 'UNAUTHENTICATED').reduce((n, r) => n + r.repeats, 0)).toBe(3);
  });
  it('1,500 /64s of one /48 share a bucket at WIDE_FACTOR times the limit, and past FIRST_ROWS a type writes one overflow count (re-review round 2, N2-L1)', async () => {
    const t = Date.parse('2026-12-07T10:40:05Z');
    const tight = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] } });
    const ids: string[] = [], statuses: number[] = [];
    const hit = async (ip: string) => { const r = await tight.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': ip } }); ids.push(r.headers['x-request-id'] as string); statuses.push(r.statusCode); return r.statusCode; };
    // Each request from a fresh /64 of 2001:db8:6::/48, as a tunnel broker's /48 allows.
    const N = 1_500;
    for (let i = 1; i <= N; i++) await hit(`2001:db8:6:${i.toString(16)}::1`);
    expect(statuses.filter((x) => x === 401)).toHaveLength(WIDE_FACTOR); // each /64 is new; the /48 lets 16 through
    expect(statuses.filter((x) => x === 429)).toHaveLength(N - WIDE_FACTOR);
    // Another /48 is another bucket; an IPv4 behind NAT64 is its IPv4 address, not the translator's prefix.
    expect(await hit('2001:db8:7:1::1')).toBe(401);
    expect(await hit('64:ff9b::198.51.100.90')).toBe(401);
    expect(await hit('64:ff9b::198.51.100.91')).toBe(401);
    const before = (await rows('request_id IS NULL')).length;
    await tight.close();
    const got = await rows('request_id = ANY($1)', [ids]);
    // The overflow count belongs to no one client (S6-M1): no request, person, address or agent of the last one.
    const overflow = (await rows('request_id IS NULL')).slice(before);
    expect(overflow.map((r) => [r.event_type, r.repeats, r.subject, r.sealed_ip, r.sealed_agent, r.route, r.status])).toEqual([['RATE_LIMITED', N - WIDE_FACTOR - FIRST_ROWS, null, null, null, null, null]]);
    const limited = got.filter((r) => r.event_type === 'RATE_LIMITED');
    // 1,484 refused clients: FIRST_ROWS first rows of their own, and one row counting the other 484. Nothing is lost.
    expect(limited).toHaveLength(FIRST_ROWS);
    expect(limited.every((r) => r.repeats === 1 && r.sealed_ip !== null)).toBe(true);
    expect(limited.length + overflow[0].repeats).toBe(N - WIDE_FACTOR);
    expect(got.filter((r) => r.event_type === 'UNAUTHENTICATED').reduce((n, r) => n + r.repeats, 0)).toBe(WIDE_FACTOR + 3);
  }, 60_000);
  it('the /48 factor comes from ECHO_WIDE_FACTOR, and each refusal by the /48 tier is counted apart and logged once per window (slice 6 review, S6-L3)', async () => {
    expect(wideFactorDecision({})).toBe(WIDE_FACTOR);
    expect(wideFactorDecision({ ECHO_WIDE_FACTOR: '' })).toBe(WIDE_FACTOR);
    expect(wideFactorDecision({ ECHO_WIDE_FACTOR: String(WIDE_MIN) })).toBe(WIDE_MIN);
    expect(wideFactorDecision({ ECHO_WIDE_FACTOR: String(WIDE_MAX) })).toBe(WIDE_MAX);
    for (const bad of ['1', '0', '-4', '4.5', '1e2', ' 8', String(WIDE_MAX + 1), 'sixteen']) expect(() => wideFactorDecision({ ECHO_WIDE_FACTOR: bad })).toThrow(/ECHO_WIDE_FACTOR/);
    const t = Date.parse('2026-12-07T10:50:05Z'), lines: string[] = [];
    const tight = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] }, wideFactor: 4, log: { write: (l: string) => { lines.push(l); } } });
    const statuses: number[] = [];
    // A /64 refused by its own limit is not a /48 refusal, and does not use up the /48: the first /64 asks twice.
    for (const i of [1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) statuses.push((await tight.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': `2001:db8:8:${i.toString(16)}::1` } })).statusCode);
    expect(statuses.filter((x) => x === 401)).toHaveLength(4); // the factor given, not the default 16
    expect(tight.rateStats()).toEqual({ wideRefusals: 6 });
    const warned = lines.map((l) => JSON.parse(l) as { msg: string; limit?: number; bucket?: string }).filter((l) => l.msg === 'rate limit: a /48 reached its shared limit');
    expect(warned.map((l) => l.limit)).toEqual([4]); // once for the /48 in this window, not six times
    expect(lines.join('\n')).not.toContain('2001:db8:8'); // the prefix is logged as its hash only
    await tight.close();
  });
  it('a rate bucket and the /48 log line hold keyed MACs, never a plain hash an address can be found from (slice 6 recheck, S6R-M1, nit 5)', async () => {
    const t0 = Date.parse('2026-12-07T10:50:05Z'), lines: string[] = [];
    let t = t0;
    const s = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] }, wideFactor: 2, log: { write: (l: string) => { lines.push(l); } } });
    const sha = (x: string) => createHash('sha256').update(x).digest('hex');
    // Three /64s of one /48: two pass the /48 tier (factor 2), the third is refused by it.
    const burst = async () => { for (let i = 1; i <= 3; i++) await s.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': `2001:db8:9:${i}::1` } }); };
    await owner.query('DELETE FROM app.rate_windows');
    await burst();
    await s.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': '198.51.100.9' } });
    const keys = (await owner.query<{ key: string }>('SELECT key FROM app.rate_windows')).rows.map((r) => r.key);
    expect(keys).toHaveLength(4); // two /64s, their /48 and one IPv4 address: the refused /64 added no row (scan candidate 13)
    const warned = () => lines.map((l) => JSON.parse(l) as { msg: string; tag?: string; bucket?: string; wideRefusals?: number }).filter((l) => l.msg === 'rate limit: a /48 reached its shared limit');
    expect(warned()).toHaveLength(1);
    expect(warned()[0]!.tag).toMatch(/^[0-9a-f]{16}$/);
    expect(warned()[0]!.bucket).toBeUndefined();
    // The plain SHA-256 of every address here, the way S6R-M1 reversed it, appears nowhere: not in the log, not in a key.
    const text = lines.join('\n') + '\n' + keys.join('\n');
    for (const a of ['2001:db8:9::/48', '2001:db8:9:1::/64', '2001:db8:9:2::/64', '2001:db8:9:3::/64', '198.51.100.9']) {
      expect([a, text.includes(sha(a).slice(0, 16))]).toEqual([a, false]);
      expect([a, text.includes(a)]).toEqual([a, false]);
    }
    // The window is the server's clock (nit 5): an hour on, the same /48 is logged again, with the same tag that day.
    t = t0 + 3600_000;
    await owner.query('DELETE FROM app.rate_windows');
    await burst();
    expect(warned()).toHaveLength(2);
    expect(warned()[1]!.tag).toBe(warned()[0]!.tag);
    // The tag is keyed with the security log's own day key, which the database destroys with the day's addresses (slice
    // 6 recheck 2, S6R2-L1), never with a KMS key anyone could derive again later.
    const { day, key } = await s.securityLog.dayKey();
    const bucket = createHmac('sha256', await kms.mac('rate-bucket', 'v1')).update('2001:db8:9::/48').digest('hex').slice(0, 24);
    expect(warned()[0]!.tag).toBe(createHmac('sha256', key).update(`rate-log|read:w${bucket}`).digest('hex').slice(0, 16));
    expect((await owner.query('SELECT wrapped_key IS NOT NULL AS kept FROM app.security_log_keys WHERE day = $1', [day])).rows).toEqual([{ kept: true }]);
    // A key that cannot be had costs the line its tag, never the client its 429.
    const bad = buildServer({ pool, origin: ORIGIN, kms: { ...kms, mac: (p, d) => kms.mac(p, d), unwrap: async () => { throw new Error('kms down'); } }, trustProxy: ['127.0.0.1'], now: () => new Date(t), limits: { read: [1, 3600] }, wideFactor: 2, log: { write: (l: string) => { lines.push(l); } } });
    await owner.query('DELETE FROM app.rate_windows');
    const codes: number[] = [];
    for (let i = 1; i <= 3; i++) codes.push((await bad.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': `2001:db8:9:${i}::1` } })).statusCode);
    expect(codes).toEqual([401, 401, 429]);
    expect(warned().at(-1)!.tag).toBeNull();
    await bad.close();
    // The /48 refusals are read once a minute (S6R-L1): in the same minute nothing, then one line with their number,
    // then nothing until there are more.
    const summary = () => lines.map((l) => JSON.parse(l) as { msg: string; wideRefusals?: number }).filter((l) => l.msg === 'rate limit: /48 refusals in the last minutes');
    t = t0;
    s.reportRate();
    expect(summary()).toHaveLength(0);
    t = t0 + 3660_000;
    s.reportRate();
    s.reportRate();
    expect(summary().map((l) => l.wideRefusals)).toEqual([2]);
    await s.close();
    await owner.query('DELETE FROM app.rate_windows');
  });
  it('a KMS that fails once is asked again: the next signed-out request gets its bucket (slice 6 recheck 2, nit 3)', async () => {
    let down = true;
    const flaky = { ...kms, mac: async (p: string, d: string) => { if (p === 'rate-bucket' && down) { down = false; throw new Error('kms blip'); } return kms.mac(p, d); } };
    const s = buildServer({ pool, origin: ORIGIN, kms: flaky });
    const get = async () => (await s.inject({ method: 'GET', url: '/v1/feed' })).statusCode;
    expect([await get(), await get()]).toEqual([500, 401]); // refused without its limit, then served
    await s.close();
  });
  it('the client key: an IPv4 address as is, an IPv6 address as its /64, an IPv4-mapped address as IPv4, anything else whole', () => {
    expect(clientKey('198.51.100.7')).toBe('198.51.100.7');
    expect(clientKey('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:DB8:1:2:ffff:1:2:3')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(clientKey('2001:db8::')).toBe('2001:db8:0:0::/64');
    expect(clientKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    expect(clientKey('1:2:3:4:5:6:1.2.3.4')).toBe('1:2:3:4::/64');
    expect(clientKey('::ffff:198.51.100.7')).toBe('198.51.100.7');
    expect(clientKey('::FFFF:c633:6407')).toBe('198.51.100.7');
    // An IPv4 address inside IPv6 is that IPv4 address (N2-L1): NAT64, SIIT and the old compatible form.
    for (const v of ['64:ff9b::198.51.100.7', '64:FF9B::c633:6407', '::ffff:0:198.51.100.7', '::198.51.100.7', '::c633:6407']) expect([v, clientKey(v)]).toEqual([v, '198.51.100.7']);
    expect(clientKey('::1')).toBe('0:0:0:0::/64');
    expect(clientKey('::')).toBe('0:0:0:0::/64');
    expect(clientKey('64:ff9b:1::c633:6407')).toBe('64:ff9b:1:0::/64'); // local-use NAT64 (RFC 8215) is a network's own prefix
    expect(clientKey('64:ff9b:0:0:1::1')).toBe('64:ff9b:0:0::/64');
    // The wider bucket: a /48 for native IPv6, none for IPv4 or an IPv4 inside IPv6.
    expect(wideKey('2001:db8:5:1:2:3:4:5')).toBe('2001:db8:5::/48');
    expect(wideKey('2001:DB8:5:ffff::1%eth0')).toBe('2001:db8:5::/48');
    for (const none of ['198.51.100.7', '::ffff:198.51.100.7', '64:ff9b::198.51.100.7', 'unknown', '1::2::3']) expect([none, wideKey(none)]).toEqual([none, null]);
    expect(WIDE_FACTOR).toBe(16);
    // Not an address: kept whole, so two of them never merge.
    for (const odd of ['1::2::3', '1:2:3:4:5:6:7:8::1::2', '1:2:3:4:5:6:7:8:9', '::ffff:1.2.3.400', '1:2:3:4:5:6:7', 'g::1', 'unknown']) expect(clientKey(odd)).toBe(odd);
  });
  it('a count above one row\'s bound is written as several rows, none refused', () => {
    expect(countRows(0)).toEqual([]);
    expect(countRows(999)).toEqual([999]);
    expect(countRows(2 * MAX_REPEATS + 5)).toEqual([MAX_REPEATS, MAX_REPEATS, 5]);
    expect(MAX_REPEATS).toBe(1_000_000); // the CHECK on app.security_events.repeats (migration 0013)
  });
  it('a count still held when the server shuts down is written, not lost', async () => {
    const t = Date.parse('2026-12-07T11:00:05Z');
    // With at most 2 a row (the real bound is 1,000,000), the 4 after the first are written as 2 and 2.
    const s = buildServer({ pool, origin: ORIGIN, kms, trustProxy: ['127.0.0.1'], now: () => new Date(t), securityRepeatsPerRow: 2 });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await s.inject({ method: 'GET', url: '/v1/feed', headers: { 'x-forwarded-for': '198.51.100.78' } })).headers['x-request-id'] as string);
    await s.close();
    expect((await rows('request_id = ANY($1)', [ids])).map((r) => [r.event_type, r.repeats]).sort()).toEqual([['UNAUTHENTICATED', 1], ['UNAUTHENTICATED', 2], ['UNAUTHENTICATED', 2]]);
    expect(() => buildServer({ pool, origin: ORIGIN, securityRepeatsPerRow: MAX_REPEATS + 1 })).toThrow(/securityRepeatsPerRow/);
  });
  it('after 3 hours down, detection pages DETECTION_LAG and then judges every window, an hour at a time (review of slice 2, M4)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '3 hours', lag_paged_at = NULL");
    // 60 failed sign-ins 150 minutes ago: in the first hour of the outage, which the old claim skipped.
    await owner.query("INSERT INTO app.security_events (occurred_at, event_type, request_id) SELECT clock_timestamp() - interval '150 minutes', 'SIGN_IN_FAILED', 'old-' || g FROM generate_series(1, 60) g");
    const pager = localPager();
    expect(await detectAll(pool, pager, ROTA, () => new Date('2026-12-08T00:00:00Z'))).toBeGreaterThanOrEqual(2);
    expect(pager.pages[0]).toMatchObject({ rule: 'DETECTION_LAG', severity: 'page', onCall: 'ravi', runbook: RUNBOOK });
    expect(pager.pages[0]!.count).toBeGreaterThanOrEqual(179);
    expect(pager.pages.filter((p) => p.rule === 'SIGN_IN_FAILURES').map((p) => p.count)).toEqual([60]);
    expect(Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s)).toBeLessThan(300);
    // Caught up: the next tick pages nothing, and a lag under 15 minutes is not paged.
    expect(await detectAll(pool, pager, ROTA)).toBe(0);
  });
  it('a pager that refuses the lag page still lets the windows that need no page be judged, then reports the failure', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '2 hours', lag_paged_at = NULL");
    const pages: string[] = [];
    const picky = { async page(p: Page) { if (p.rule === 'DETECTION_LAG') throw new Error('lag page refused'); pages.push(p.rule); } };
    // 60 failed sign-ins 100 minutes ago, in the first window: its page must still go out.
    await owner.query("INSERT INTO app.security_events (occurred_at, event_type, request_id) SELECT clock_timestamp() - interval '100 minutes', 'SIGN_IN_FAILED', 'picky-' || g FROM generate_series(1, 60) g");
    await expect(detectAll(pool, picky, ROTA, () => new Date('2026-12-08T00:00:00Z'))).rejects.toThrow(/lag page refused/);
    expect(pages).toContain('SIGN_IN_FAILURES');
    expect(Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s)).toBeLessThan(300);
  });
  it('two servers behind at once send one DETECTION_LAG page between them, not one each (re-review of slice 5, N-L4)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '2 hours', lag_paged_at = NULL");
    let release!: () => void, paging!: () => void;
    const held = new Promise<void>((r) => { release = r; }), started = new Promise<void>((r) => { paging = r; });
    const a: string[] = [], b: string[] = [];
    // The first server's lag page is held open, so it holds the detection row while the second server ticks.
    const slow = { async page(p: Page) { a.push(p.rule); if (p.rule === 'DETECTION_LAG') { paging(); await held; } } };
    const first = detectAll(pool, slow, ROTA);
    await started;
    const second = detectAll(pool, { async page(p: Page) { b.push(p.rule); } }, ROTA);
    const outcome = await Promise.race([second.then(() => 'done'), new Promise((r) => setTimeout(() => r('waiting'), 3000))]);
    release();
    await first; await second;
    expect(outcome).toBe('done'); // it never waits on the first server
    expect(b).toEqual([]);
    expect([...a, ...b].filter((r) => r === 'DETECTION_LAG')).toHaveLength(1);
    // Under 15 minutes behind is not paged, even with no lag page on record.
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes', lag_paged_at = NULL");
    const quiet = localPager();
    await detectAll(pool, quiet, ROTA);
    expect(quiet.pages.map((p) => p.rule)).not.toContain('DETECTION_LAG');
  });
  it('while detection stays behind, the lag page repeats at most every 15 minutes, and a lag page that failed is sent on the next tick (N-L4)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '2 hours', lag_paged_at = NULL");
    await owner.query("INSERT INTO app.security_events (occurred_at, event_type, request_id) SELECT clock_timestamp() - interval '110 minutes', 'SIGN_IN_FAILED', 'stuck-' || g FROM generate_series(1, 60) g");
    // Every rule page fails, so each claim rolls back and detection stays two hours behind.
    let refuseLag = true;
    const lagPages: number[] = [];
    const stuck = { async page(p: Page) { if (p.rule !== 'DETECTION_LAG') throw new Error('rule page refused'); if (refuseLag) throw new Error('lag page refused'); lagPages.push(p.count); } };
    await expect(detectAll(pool, stuck, ROTA)).rejects.toThrow(/refused/);
    expect(lagPages).toEqual([]);
    refuseLag = false;
    await expect(detectAll(pool, stuck, ROTA)).rejects.toThrow(/rule page refused/);
    expect(lagPages).toHaveLength(1); // the refused one was not recorded as sent
    await expect(detectAll(pool, stuck, ROTA)).rejects.toThrow(/rule page refused/);
    await expect(detectAll(pool, stuck, ROTA)).rejects.toThrow(/rule page refused/);
    expect(lagPages).toHaveLength(1); // still behind, but paged less than 15 minutes ago
    expect(Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s)).toBeGreaterThan(6000);
    await owner.query("UPDATE app.security_detection SET lag_paged_at = clock_timestamp() - interval '16 minutes'");
    await expect(detectAll(pool, stuck, ROTA)).rejects.toThrow(/rule page refused/);
    expect(lagPages).toHaveLength(2);
    // The pager recovers: detection catches up.
    await detectAll(pool, localPager(), ROTA);
    expect(Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s)).toBeLessThan(300);
    await expect(pool.query("SELECT app.security_lag_claim(interval '10 seconds')")).rejects.toThrow(/BAD_EVERY/);
  });
  it('the worker runs detection with catch-up on every tick (main.ts starts it)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '90 minutes', lag_paged_at = NULL");
    const pager = localPager();
    const w = startWorker(pool, undefined, 3_600_000, undefined, { pager, rota: ROTA });
    // The first tick runs at once: due jobs, then detection. Wait for its pages (at most 20 s), then stop.
    for (let i = 0; i < 200 && !pager.pages.length; i++) await new Promise((r) => setTimeout(r, 100));
    await w.stop();
    expect(pager.pages.map((p) => p.rule)).toContain('DETECTION_LAG');
    expect(Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s)).toBeLessThan(300);
  });
  it('detection pages the person on call once per window, and judges a window again if the page failed', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes'");
    for (let i = 0; i < 50; i++) await call('POST', '/v1/auth/recovery/use', '', { handle: 'nobody_here', code: 'AAAA-AAAA-AAAA-AAAA' });
    await app.securityLog.idle();
    // A minute old by the time detection runs: a claim ends 30 seconds before now (re-review of slice 5, N-L2).
    await owner.query("UPDATE app.security_events SET occurred_at = occurred_at - interval '1 minute' WHERE occurred_at > clock_timestamp() - interval '1 minute'");
    const failing = { async page() { throw new Error('pager down'); } };
    await expect(detectOnce(pool, failing, ROTA)).rejects.toThrow(/pager down/);
    const pager = localPager();
    expect(await detectOnce(pool, pager, ROTA, () => new Date('2026-12-08T00:00:00Z'))).toBeGreaterThanOrEqual(1);
    expect(pager.pages.find((p) => p.rule === 'SIGN_IN_FAILURES')).toMatchObject({ severity: 'page', onCall: 'ravi', runbook: 'docs/runbooks/cert-in-incident.md' });
    expect(pager.pages.find((p) => p.rule === 'SIGN_IN_FAILURES')!.count).toBeGreaterThanOrEqual(50);
    // The window is claimed: an immediate second run sees under 5 minutes and pages nothing.
    expect(await detectOnce(pool, pager, ROTA)).toBe(0);
  });
});

describe('the security log writer (re-review of slice 5, N-L3)', () => {
  it('a flush of 10,000 held counts never runs more than WRITERS writes, so it never holds more of the pool', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: { error() {} } };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    let inFlight = 0, most = 0, written = 0, repeats = 0;
    const db = { async query(sql: string, params: unknown[] = []) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      inFlight++; most = Math.max(most, inFlight);
      await new Promise((r) => setImmediate(r));
      inFlight--; written++; repeats += params[8] as number;
      return { rows: [] };
    } };
    const t = Date.parse('2026-12-07T12:00:05Z');
    // 10,000 different clients in one minute: the first-row budget (N2-L1, tested on its own) is opened so this tests the queue.
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { firstRows: Infinity });
    const refuse = (i: number) => hooks.onResponse!({ id: `w-${i}`, method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null, securityUser: null, session: null,
      ip: `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, headers: {}, log: fakeApp.log }, { statusCode: 401 });
    // 10,000 clients refused twice in one minute: 10,000 first rows, then 10,000 counts held until the flush.
    for (let i = 0; i < AGGREGATE_KEYS; i++) { await refuse(i); await refuse(i); }
    log.flush(true);
    await log.idle();
    expect([written, repeats]).toEqual([2 * AGGREGATE_KEYS, 2 * AGGREGATE_KEYS]);
    expect(most).toBeLessThanOrEqual(WRITERS);
    expect(most).toBe(WRITERS); // and it does use them
    // Shutdown waits for the queue: nothing is left behind.
    for (let i = 0; i < 100; i++) { await refuse(i); await refuse(i); }
    await hooks.onClose!();
    expect(written).toBe(2 * AGGREGATE_KEYS + 200); // 100 first rows, 100 counts
  });

  // Re-review round 2, N2-L2: a fake database port whose writes wait on a gate, and a fake server that records logs.
  const harness = async (limits: { queueMax?: number; closeDeadlineMs?: number; firstRows?: number } = {}) => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const logs: { level: string; o: Record<string, unknown>; m: string }[] = [];
    const logger = { error: (o: object, m: string) => logs.push({ level: 'error', o: o as never, m }), warn: (o: object, m: string) => { logs.push({ level: 'warn', o: o as never, m }); onWarn(m); } };
    let onWarn: (m: string) => void = () => {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: logger };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    let open!: () => void, gate = new Promise<void>((r) => { open = r; });
    const rows: { type: string; id: string | null; repeats: number }[] = [];
    const db = { async query(sql: string, params: unknown[] = []) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      await gate;
      rows.push({ type: params[0] as string, id: params[1] as string | null, repeats: params[8] as number });
      return { rows: [] };
    } };
    const t = Date.parse('2026-12-07T12:00:05Z');
    // The first-row budget (N2-L1, tested on its own) is opened so these tests drive the queue with tens of thousands of clients.
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { firstRows: Infinity, ...limits });
    // Each call is a different client, so each refusal is a first event and goes to the queue.
    const refuse = (i: number, status = 401, user: number | null = null) => hooks.onResponse!({ id: `q-${i}`, method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null,
      securityUser: user, session: null, ip: `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, headers: {}, log: logger }, { statusCode: status });
    return { hooks, logs, log, rows, refuse, release: () => open(), stall: () => { gate = new Promise<void>((r) => { open = r; }); }, warned: (f: (m: string) => void) => { onWarn = f; } };
  };
  it('a stalled database fills the queue only to QUEUE_MAX; the rest is shed into one count per type, written once it drains', async () => {
    const h = await harness();
    const n = QUEUE_MAX + 10_000; // 10,000 clients more than the queue holds, with the database stalled
    for (let i = 0; i < n; i++) await h.refuse(i, i % 2 ? 401 : 429);
    const shed = n - QUEUE_MAX - WRITERS;
    expect(h.log.stats()).toEqual({ shed, lost: 0, lostBy: {} });
    expect(h.logs.filter((l) => /queue full/.test(l.m))).toHaveLength(1); // one warning, not one per event
    h.release();
    await h.log.idle();
    // Every event is accounted for: the written rows' repeats add up to all n, in at most one shed row per type.
    const total = (type: string) => h.rows.filter((r) => r.type === type).reduce((a, r) => a + r.repeats, 0);
    expect([total('UNAUTHENTICATED') + total('RATE_LIMITED'), h.rows.length]).toEqual([n, QUEUE_MAX + WRITERS + 2]);
    expect(h.rows.filter((r) => r.repeats > 1).map((r) => r.repeats).sort((a, b) => a - b)).toEqual([shed / 2, shed / 2]);
  }, 30_000); // 60,000 events at the real bound: 1.4 s here, 5.2 s on a loaded CI mutation shard (run 47918077573)
  it('shutdown waits at most its deadline, folds the waiting queue into one count per type, and writes that', async () => {
    const h = await harness({ closeDeadlineMs: 200 });
    for (let i = 0; i < 1_000; i++) await h.refuse(i);
    // The database comes back only after the first deadline has passed (the warning), never by a timer race.
    h.warned((m) => { if (/folding the queue/.test(m)) h.release(); });
    await h.hooks.onClose!();
    // WRITERS rows were in flight; the other 996 waiting events became one row counting 996.
    expect(h.rows.map((r) => r.repeats).sort((a, b) => b - a)).toEqual([996, 1, 1, 1, 1]);
    expect(h.log.stats()).toEqual({ shed: 0, lost: 0, lostBy: {} });
  });
  it('a database that never comes back cannot hang shutdown: it ends after two deadlines and logs how many events were lost', async () => {
    const h = await harness({ closeDeadlineMs: 100 });
    for (let i = 0; i < 300; i++) await h.refuse(i);
    const started = Date.now();
    await h.hooks.onClose!();
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(h.log.stats()).toEqual({ shed: 0, lost: 300, lostBy: { UNAUTHENTICATED: 300 } });
    expect(h.logs.find((l) => l.level === 'error' && /deadline passed/.test(l.m))?.o).toEqual({ lost: 300 });
    expect(CLOSE_DEADLINE_MS).toBeLessThanOrEqual(10_000); // inside a rolling deploy's usual 30 s grace period
  });
  it('refusals folded at shutdown behind events that never got written are counted as lost, by type', async () => {
    const h = await harness({ closeDeadlineMs: 100 });
    for (let i = 0; i < WRITERS + 2; i++) await h.refuse(i, 500); // the writers hang, and two more events wait ahead of the refusals
    for (let i = 0; i < 3; i++) await h.refuse(i);
    await h.hooks.onClose!();
    expect(h.log.stats()).toEqual({ shed: 0, lost: WRITERS + 5, lostBy: { SERVER_ERROR: WRITERS + 2, UNAUTHENTICATED: 3 } });
  });
  it('once strangers have spent the first rows of a type, a signed-in person still gets a row of their own (S6-M1)', async () => {
    const h = await harness({ firstRows: 1 });
    h.release();
    await h.refuse(1); await h.refuse(2); await h.refuse(3, 401, 7); await h.refuse(4, 401, 8);
    h.log.flush(true);
    await h.log.idle();
    expect(h.rows.map((r) => r.id ?? 'count').sort()).toEqual(['count', 'q-1', 'q-3', 'q-4']); // q-2 is in the count that names no one; the writers may finish in any order
  });
  it('throughput on a fake clock: a full queue drains WRITERS writes per database round trip, events that must be rows first (S6-H1)', async () => {
    // Each write waits for the next round trip of a fake database; the test counts round trips, never wall time, so
    // the bound is exact on any machine: a writer that runs fewer than WRITERS at once, or stalls a round, fails it.
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: { error() {}, warn() {} } };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    const pending: (() => void)[] = [], order: string[] = [];
    const db = { async query(sql: string, params: unknown[] = []) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      await new Promise<void>((r) => pending.push(r));
      order.push(params[0] as string);
      return { rows: [] };
    } };
    const t = Date.parse('2026-12-07T12:00:05Z');
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { firstRows: Infinity });
    const N = QUEUE_MAX; // half refusals of different clients, half server errors, interleaved
    for (let i = 0; i < N; i++) await hooks.onResponse!({ id: `tp-${i}`, method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null, securityUser: null, session: null,
      ip: `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, headers: {}, log: fakeApp.log }, { statusCode: i % 2 ? 500 : 401 });
    let rounds = 0;
    while (pending.length) { rounds++; for (const r of pending.splice(0)) r(); await new Promise((r) => setImmediate(r)); }
    await log.idle();
    expect(order).toHaveLength(N);
    expect(rounds).toBe(Math.ceil(N / WRITERS));
    // After the first WRITERS (sent before the queue had anything to choose from), every server error is written before any refusal.
    const rest = order.slice(WRITERS);
    expect(rest.lastIndexOf('SERVER_ERROR')).toBeLessThan(rest.indexOf('UNAUTHENTICATED'));
    expect(log.stats()).toEqual({ shed: 0, lost: 0, lostBy: {} });
  }, 30_000);
  it('losses are read once a minute and page the person on call; a failing database logs one error a type and minute (slice 6 recheck, S6R-L1)', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const logged: { level: string; o: Record<string, unknown>; m: string }[] = [];
    const fakeLog = { error: (o: Record<string, unknown>, m: string) => { logged.push({ level: 'error', o, m }); }, warn: (o: Record<string, unknown>, m: string) => { logged.push({ level: 'warn', o, m }); } };
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: fakeLog };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    const db = { async query(sql: string) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      throw Object.assign(new Error('the database is down'), { code: '57P01' });
    } };
    let t = Date.parse('2026-12-07T12:00:05Z');
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { firstRows: Infinity });
    const pages: unknown[] = [];
    log.onLoss((r) => { pages.push(r); });
    const fail = async (n: number) => { for (let i = 0; i < n; i++) await hooks.onResponse!({ id: `f-${i}`, method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null, securityUser: null, session: null, ip: '10.0.0.1', headers: {}, log: fakeLog }, { statusCode: 500 }); };
    await fail(50);
    await log.idle();
    expect(log.stats()).toEqual({ shed: 0, lost: 50, lostBy: { SERVER_ERROR: 50 } });
    expect(logged.filter((l) => l.m === 'security log write failed')).toHaveLength(1); // not 50
    await log.report(); // the same minute: nothing yet
    expect(logged.filter((l) => l.m === 'security log: summary of the last minutes')).toHaveLength(0);
    t += 60_000;
    await log.report();
    await log.report();
    const summaries = logged.filter((l) => l.m === 'security log: summary of the last minutes');
    expect(summaries.map((l) => [l.level, l.o.lost, l.o.lostBy, l.o.failed])).toEqual([['error', 50, { SERVER_ERROR: 50 }, 50]]);
    expect(pages).toEqual([{ lost: 50, lostBy: { SERVER_ERROR: 50 }, from: new Date('2026-12-07T12:00:00Z'), to: new Date('2026-12-07T12:01:00Z') }]);
    // The next minute's failures log once more, and a quiet minute logs and pages nothing.
    await fail(3);
    await log.idle();
    expect(logged.filter((l) => l.m === 'security log write failed')).toHaveLength(2);
    t += 60_000;
    await log.report();
    t += 60_000;
    await log.report();
    expect(logged.filter((l) => l.m === 'security log: summary of the last minutes').map((l) => [l.o.lost, l.o.failed])).toEqual([[50, 50], [3, 3]]);
    expect(pages).toHaveLength(1); // the same outage: paged once, and again only after 15 minutes (S6R2-L3)
    // The page the server sends: the rule, the count, the minute and the person on call.
    const r = pages[0] as { lost: number; lostBy: Record<string, number>; from: Date; to: Date };
    expect(lossPage({ ...r, lostBy: { SIGN_IN_FAILED: 1, SERVER_ERROR: 49 } }, ROTA, RUNBOOK, 'api-1')).toEqual({ rule: 'SECURITY_LOG_LOSS', dedup: 'SECURITY_LOG_LOSS:api-1', severity: 'page', count: 50, from: r.from, to: r.to,
      onCall: onCall(ROTA, r.to).primary, runbook: RUNBOOK, summary: '50 security events could not be written to the security log (SERVER_ERROR, SIGN_IN_FAILED)' });
    // A loss page that fails is logged, never thrown into the writer.
    log.onLoss(() => { throw new Error('pager down'); });
    await fail(1);
    await log.idle();
    t += 15 * 60_000;
    await log.report();
    expect(logged.filter((l) => l.m === 'security log: the loss alert could not be sent')).toHaveLength(1);
    // ... and kept: the next report sends it, with everything not yet paged.
    log.onLoss((r) => { pages.push(r); });
    t += 60_000;
    await log.report();
    expect(pages).toHaveLength(2);
    expect(pages[1]).toMatchObject({ lost: 4, lostBy: { SERVER_ERROR: 4 }, from: new Date('2026-12-07T12:01:00Z') });
  });
  it('an outage of 20 minutes is two pages that count every loss, and a loss at shutdown is paged before the server stops (slice 6 recheck 2, S6R2-L3)', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: { error() {}, warn() {} } };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    let hang = false;
    const db = { async query(sql: string) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      if (hang) await new Promise(() => undefined);
      throw new Error('the database is down');
    } };
    let t = Date.parse('2026-12-07T12:00:05Z');
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { closeDeadlineMs: 20 });
    const pages: LossReport[] = [];
    log.onLoss((r) => { pages.push(r); });
    const fail = async () => hooks.onResponse!({ id: 'l3', method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null, securityUser: null, session: null, ip: '10.0.0.1', headers: {}, log: fakeApp.log }, { statusCode: 500 });
    for (let i = 0; i < 20; i++) { await fail(); await fail(); await log.idle(); t += 60_000; await log.report(); }
    expect(pages.map((p) => p.lost)).toEqual([2, 30]); // minute 1, then minute 16 with the 15 since
    // The last four minutes are not lost: a server that stops now pages them with what its shutdown loses.
    hang = true;
    await fail();
    await hooks.onClose!();
    expect(pages.map((p) => p.lost)).toEqual([2, 30, 9]);
    expect(pages.reduce((n, p) => n + p.lost, 0)).toBe(log.stats().lost);
    expect(LOSS_PAGE_EVERY_MS).toBe(15 * 60_000);
  });
  it('a loss page that never answers does not hold up a server that stops', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: { error() {}, warn() {} } };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    const db = { async query(sql: string) { if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] }; throw new Error('the database is down'); } };
    const log = securityLog(fakeApp as never, db as never, k, undefined, MAX_REPEATS, { closeDeadlineMs: 20 });
    let asked = 0;
    log.onLoss(() => { asked++; return new Promise(() => undefined); });
    await hooks.onResponse!({ id: 'l4', method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null, securityUser: null, session: null, ip: '10.0.0.1', headers: {}, log: fakeApp.log }, { statusCode: 500 });
    expect(await Promise.race([hooks.onClose!().then(() => 'stopped'), new Promise((r) => setTimeout(() => r('still waiting'), 3000))])).toBe('stopped');
    expect(asked).toBe(1);
  });
  it('a count that cannot be written is summed up as all it stood for, not as one', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {}, sums: unknown[] = [];
    const fakeLog = { error(o: { failed?: number }, m: string) { if (m.includes('summary')) sums.push(o.failed); }, warn() {} };
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: fakeLog };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    const db = { async query(sql: string) { if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] }; throw new Error('the database is down'); } };
    let t = Date.parse('2026-12-07T12:00:05Z');
    const log = securityLog(fakeApp as never, db as never, k, () => t, MAX_REPEATS, { closeDeadlineMs: 20 });
    // Seven refusals of one client in a minute: a first row, then one row that counts the other six.
    for (let i = 0; i < 7; i++) await hooks.onResponse!({ id: 'l5', method: 'GET', routeOptions: { url: '/v1/me' }, errorCode: 'UNAUTHENTICATED', plainHttp: false, securityOutcome: null, securityUser: null, session: null, ip: '10.0.0.1', headers: {}, log: fakeLog }, { statusCode: 401 });
    await log.idle(); t += 60_000;
    await hooks.onClose!();
    expect(sums).toEqual([7]);
  });
  it('a released count row shed again is not counted as shed twice (slice 6 recheck, nit 2)', async () => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: { error() {}, warn() {} } };
    const k = localKms(), wrapped = (await k.newDataKey()).wrapped;
    const gates: (() => void)[] = [], rows: [string, number][] = [];
    const db = { async query(sql: string, p: unknown[] = []) {
      if (sql.includes('security_day_key')) return { rows: [{ day: utcDay(new Date()), wrapped }] };
      await new Promise<void>((r) => gates.push(r));
      rows.push([p[0] as string, p[8] as number]);
      return { rows: [] };
    } };
    const log = securityLog(fakeApp as never, db as never, k, () => Date.parse('2026-12-07T12:00:05Z'), MAX_REPEATS, { firstRows: Infinity, queueMax: 2 });
    const hit = async (status: number, ip: string, user: number | null = null) => hooks.onResponse!({ id: `n2-${ip}`, method: 'GET', routeOptions: { url: '/v1/feed' }, errorCode: null, plainHttp: false, securityOutcome: null,
      securityUser: user, session: null, ip, headers: {}, log: fakeApp.log }, { statusCode: status });
    const tick = () => new Promise((r) => setImmediate(r));
    for (let i = 0; i < WRITERS; i++) await hit(500, `10.0.1.${i}`); // every writer busy
    await hit(401, '10.0.2.1'); await hit(429, '10.0.2.2'); // the queue is full
    await hit(401, '10.0.3.1'); await hit(429, '10.0.3.2'); await hit(403, '10.0.3.3', 7); // three types shed: 3
    expect(log.stats().shed).toBe(3);
    // Two writes end: the two queued refusals take their places. A third ends: the shed counts are released as three
    // rows; one is written, two wait, filling the queue.
    gates.shift()!(); await tick(); gates.shift()!(); await tick(); gates.shift()!(); await tick();
    // A server error now displaces the newest released row: its event was already counted as shed.
    await hit(500, '10.0.4.1');
    expect(log.stats().shed).toBe(3);
    while (gates.length || rows.length < 9) { for (const g of gates.splice(0)) g(); await tick(); }
    await log.idle();
    // Every event is in a row: 5 server errors, and 5 refusals (2 rows of their own, 3 in counts).
    expect(rows.filter(([t]) => t === 'SERVER_ERROR')).toHaveLength(5);
    expect(rows.filter(([t]) => t !== 'SERVER_ERROR').reduce((n, [, r]) => n + r, 0)).toBe(5);
    expect(log.stats()).toEqual({ shed: 3, lost: 0, lostBy: {} });
  });
  it('the database pool is sized on purpose, and the log writers never take more than half of it', () => {
    expect(poolDecision({}, WRITERS)).toBe(POOL_DEFAULT);
    expect(poolDecision({ DATABASE_POOL_MAX: '' }, WRITERS)).toBe(POOL_DEFAULT);
    expect(poolDecision({ DATABASE_POOL_MAX: String(2 * WRITERS) }, WRITERS)).toBe(2 * WRITERS);
    expect(poolDecision({ DATABASE_POOL_MAX: String(POOL_LIMIT) }, WRITERS)).toBe(POOL_LIMIT);
    for (const bad of [String(2 * WRITERS - 1), '0', '-5', '10.5', '1e2', ' 20', String(POOL_LIMIT + 1), 'twenty']) expect(() => poolDecision({ DATABASE_POOL_MAX: bad }, WRITERS)).toThrow(/DATABASE_POOL_MAX/);
    expect(POOL_DEFAULT).toBeGreaterThanOrEqual(2 * WRITERS);
  });
});
