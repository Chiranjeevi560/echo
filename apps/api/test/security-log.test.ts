/* The security log of ADR 0019 (D13-12, D13-10; LR-01 to LR-03): what the server records, how it seals it, the KMS and
   pager contracts, the detection rules, the on-call rota, residency, and the person's own view. The database's own
   rules (retention, floors, the reader, races) are in db/test/security-log.test.ts. */
import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { startPg } from '../../../db/test/pg.ts';
import { buildServer } from '../src/infrastructure/http/server.ts';
import { kmsDecision, localKms } from '../src/infrastructure/adapters/kms/localKms.ts';
import { localPager, webhookPager } from '../src/infrastructure/adapters/pager/pagers.ts';
import { detectOnce, RUNBOOK } from '../src/infrastructure/adapters/postgres/worker.ts';
import { subjectOf } from '../src/infrastructure/http/securityLog.ts';
import { agentOf, seal, SECURITY_EVENT_TYPES, securityEvent, unseal, utcDay } from '../src/domain/securityEvents.ts';
import { evaluate, onCall, RULES, type Rota } from '../src/domain/detection.ts';
import { residencyDecision } from '../src/domain/residency.ts';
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
      ['POST', '/v1/ops/reports/:id', 200, null, 'STAFF_ACTION'], ['DELETE', '/v1/devices/:id', 200, null, 'SESSION_REVOKED'],
      ['GET', '/v1/feed', 429, 'SLOW_DOWN', 'RATE_LIMITED'], ['GET', '/v1/feed', 401, 'SIGN_IN', 'UNAUTHENTICATED'], ['GET', '/v1/feed', 500, 'INTERNAL', 'SERVER_ERROR'],
      ['POST', '/v1/capture', 403, 'BAD_ORIGIN', 'BAD_ORIGIN'], ['POST', '/v1/capture', 422, 'IDEMPOTENCY_REUSED', 'IDEMPOTENCY_MISMATCH'],
      ['GET', '/v1/feed', 200, null, null], ['POST', '/v1/capture', 200, null, null], ['GET', undefined, 404, 'NOT_FOUND', null], ['POST', '/v1/capture', 400, 'BAD_REQUEST', null],
      ['POST', '/v1/capture', 409, 'IDEMPOTENCY_IN_PROGRESS', null],
    ];
    for (const [m, r, s, code, want] of cases) expect([m, r, s, code, securityEvent(m, r, s, code)]).toEqual([m, r, s, code, want]);
    expect(securityEvent('POST', '/v1/capture', 403, 'FORBIDDEN', true)).toBe('PLAIN_HTTP_REFUSED');
  });
  it('the closed list matches the database CHECK in migration 0012', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync('db/migrations/0012_security_log.sql', 'utf8');
    const check = /event_type text NOT NULL CHECK \(event_type IN \(([^)]*)\)\)/.exec(sql)![1]!;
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
    app = buildServer({ pool, origin: ORIGIN, devAuth: true, trustProxy: true, kms, limits: { auth: BIG, capture: BIG, write: BIG, read: [6, 3600], account: BIG, message: BIG, report: BIG, social: BIG, privacy: BIG, publish: BIG } });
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
    // A flood of plain-HTTP writes (refused before the rate limiter) writes one row per client a minute, not one each.
    const flood = [];
    for (let i = 0; i < 5; i++) flood.push((await call('POST', '/v1/capture', '', { url: 'https://x' }, { 'x-forwarded-proto': 'http', 'x-forwarded-for': '203.0.113.99' })).headers['x-request-id']);
    expect((await rows('request_id = ANY($1)', [flood])).length).toBeLessThanOrEqual(2); // 2 only if a minute turned
  });
  it('is recorded whatever the person\'s consent: Ghost Mode and Sec-GPC do not stop it (ADR 0019 decision 5)', async () => {
    const u = await signUp();
    expect((await call('PUT', '/v1/privacy', u.ck, { ghost: true, taste: false, ads: false }, { 'sec-gpc': '1' })).statusCode).toBe(200);
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) statuses.push((await call('GET', '/v1/log', u.ck, undefined, { 'sec-gpc': '1' })).statusCode);
    expect(statuses).toContain(429);
    const subject = await subjectOf(kms, u.id);
    expect((await rows('subject = $1 AND event_type = $2', [subject, 'RATE_LIMITED'])).length).toBe(statuses.filter((x) => x === 429).length);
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
  it('detection pages the person on call once per window, and judges a window again if the page failed', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes'");
    for (let i = 0; i < 50; i++) await call('POST', '/v1/auth/recovery/use', '', { handle: 'nobody_here', code: 'AAAA-AAAA-AAAA-AAAA' });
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
