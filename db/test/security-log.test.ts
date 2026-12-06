/* The security log's database rules (ADR 0019, migration 0012; D13-12, D13-10, D09-19): who can touch it, the two
   retention stages and their floors, the reader and its audit trail, the incident deadlines, partitions, and the
   race between two servers starting a day. The server side is apps/api/test/security-log.test.ts. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type pg from 'pg';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg, untilBlocked } from './pg.ts';

let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool, reader: pg.Pool;
beforeAll(async () => {
  db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api');
  // A security engineer's login: a member of echo_security_reader, nothing else.
  await owner.query('CREATE ROLE sec_asha LOGIN INHERIT NOSUPERUSER NOBYPASSRLS IN ROLE echo_security_reader');
  reader = db.pool('sec_asha');
}, 60_000);
afterAll(async () => { await owner?.end(); await api?.end(); await reader?.end(); db?.stop(); });

const H = (n: number) => Buffer.alloc(32, n);
const DAY = 86_400_000;
const record = (type = 'SIGN_IN_FAILED', subject: Buffer | null = null) =>
  api.query("SELECT app.security_record($1,'req-1','/v1/x',401,$2,(clock_timestamp() AT TIME ZONE 'UTC')::date,$3,$4)", [type, subject, H(1), H(2)]);

describe('who can touch the security log', () => {
  it('no request role reads or changes the tables; the API only writes through app.security_record', async () => {
    for (const t of ['security_events', 'security_log_keys', 'security_log_settings', 'incidents', 'security_detection']) {
      await expect(api.query(`SELECT * FROM app.${t}`)).rejects.toThrow(/permission denied/);
      await expect(api.query(`DELETE FROM app.${t}`)).rejects.toThrow(/permission denied/);
    }
    const u = Number((await api.query("SELECT app.create_user('sl_1','IN','Asia/Kolkata',true,1) id")).rows[0].id);
    await expect(asUser(api, u, (c) => c.query('SELECT * FROM app.security_events'))).rejects.toThrow(/permission denied/);
    await expect(asUser(api, u, (c) => c.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,NULL,NULL,NULL)"))).rejects.toThrow(/permission denied/);
    for (const f of ["app.security_events_read(now() - interval '1 day', now(), 'reading for a test')", "app.incident_open('iii','A test incident',now())", "app.security_keys(ARRAY[current_date])"])
      await expect(api.query(`SELECT * FROM ${f}`)).rejects.toThrow(/permission denied/);
    await record();
    expect((await owner.query("SELECT count(*)::int n FROM app.security_events WHERE request_id = 'req-1'")).rows[0].n).toBeGreaterThan(0);
  });
  it('refuses an event type outside the closed list, and sealed fields under any key but today\'s', async () => {
    await expect(api.query("SELECT app.security_record('LOOKED_AROUND',NULL,NULL,200,NULL,NULL,NULL,NULL)")).rejects.toThrow(/check constraint/);
    await expect(api.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,current_date - 1,'\\x01','\\x02')")).rejects.toMatchObject({ code: 'EC020' });
    await expect(api.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,NULL,'\\x01',NULL)")).rejects.toMatchObject({ code: 'EC020' });
    await api.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,current_date - 1,NULL,NULL)"); // nothing sealed: no key needed
  });
});

describe('two stages of retention, with floors the database enforces (ADR 0019 decision 4)', () => {
  it('the settings refuse identifying days under 180, row days under 365, and identifying longer than rows', async () => {
    for (const set of ['identifying_days = 179', 'row_days = 364', 'identifying_days = 400, row_days = 365'])
      await expect(owner.query(`UPDATE app.security_log_settings SET ${set}`)).rejects.toThrow(/check constraint/);
    await expect(owner.query('INSERT INTO app.security_log_settings (only_row) VALUES (false)')).rejects.toThrow(/check constraint/);
    expect((await owner.query('SELECT identifying_days, row_days FROM app.security_log_settings')).rows).toEqual([{ identifying_days: 180, row_days: 365 }]);
  });

  // Runs both jobs at `at` (through app.clock()) on rows aged `ages` days, in a transaction that is rolled back.
  const runAt = async (at: Date, ages: number[]) => {
    const c = await owner.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM app.security_events; DELETE FROM app.security_log_keys');
      for (const [i, age] of ages.entries()) {
        const t = new Date(at.getTime() - age * DAY), day = t.toISOString().slice(0, 10);
        await c.query("INSERT INTO app.security_log_keys (day, wrapped_key) VALUES ($1, '\\x00112233445566778899aabbccddeeff') ON CONFLICT DO NOTHING", [day]);
        await c.query("INSERT INTO app.security_events (occurred_at, event_type, request_id, key_day, sealed_ip, sealed_agent) VALUES ($1, 'SIGN_IN', $2, $3, '\\x01', '\\x02')", [t, `r${i}`, day]);
      }
      await c.query("SELECT set_config('app.now', $1, true)", [at.toISOString()]);
      await c.query("SELECT app.run_job('SHRED_SECURITY_KEYS'), app.run_job('PURGE_SECURITY_EVENTS')");
      const rows = (await c.query(`SELECT e.request_id, e.sealed_ip IS NOT NULL AS sealed, k.wrapped_key IS NOT NULL AS key FROM app.security_events e
        LEFT JOIN app.security_log_keys k ON k.day = e.key_day`)).rows as { request_id: string; sealed: boolean; key: boolean }[];
      return new Map(rows.map((r) => [Number(r.request_id.slice(1)), { sealed: r.sealed, key: r.key }]));
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  };
  it('the address and agent go once their whole day is 180 days old, key first; the rest of the row stays to 365 days', async () => {
    const at = new Date('2027-07-01T12:00:00Z');
    // Ages in days: 179.5 and 180.4 are on the day 180 days back (kept whole); 181 is on the day before (shredded);
    // 364.9 is kept pseudonymous; 365.1 is gone.
    const r = await runAt(at, [10, 179.5, 180.4, 181, 300, 364.9, 365.1, 500]);
    expect([...r.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [0, { sealed: true, key: true }], [1, { sealed: true, key: true }], [2, { sealed: true, key: true }],
      [3, { sealed: false, key: false }], [4, { sealed: false, key: false }], [5, { sealed: false, key: false }],
    ]);
  });
  it('for any events and any time the jobs run: nothing under 365 days is deleted, nothing under 180 days is unreadable, and nothing on a day over 180 days back stays readable', async () => {
    await fc.assert(fc.asyncProperty(
      fc.array(fc.double({ min: 0, max: 800, noNaN: true }), { minLength: 1, maxLength: 12 }),
      fc.integer({ min: Date.parse('2027-01-01'), max: Date.parse('2029-12-31') }),
      async (ages, ms) => {
        const at = new Date(ms), r = await runAt(at, ages);
        const cut = Date.parse(at.toISOString().slice(0, 10)) - 180 * DAY; // the first day whose fields are kept
        for (const [i, age] of ages.entries()) {
          const t = at.getTime() - age * DAY, day = Date.parse(new Date(t).toISOString().slice(0, 10)), got = r.get(i);
          if (age < 365) expect(got, `row aged ${age} days is kept`).toBeDefined();
          if (age > 365) expect(got, `row aged ${age} days is gone`).toBeUndefined();
          if (age < 180) expect(got, `fields aged ${age} days are readable`).toEqual({ sealed: true, key: true });
          if (got && day < cut) expect(got, `fields of a day over 180 days back (${age}) are gone`).toEqual({ sealed: false, key: false });
        }
      }), { numRuns: 40 });
  });
  it('the jobs take the floor even if a setting were lower, and drop whole months only after their last row is past the cut', async () => {
    const run = (await owner.query("SELECT prosrc FROM pg_proc WHERE proname = 'run_job'")).rows[0].prosrc as string;
    expect(run).toContain('greatest(s.identifying_days, 180)');
    expect(run).toContain('greatest(s.row_days, 365)');
    const c = await owner.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT app.ensure_security_partition('2025-01-01'), app.ensure_security_partition('2025-02-01')");
      expect((await c.query("SELECT app.drop_old_security_partitions('2025-01-20T00:00:00Z') n")).rows[0].n).toBe(0);
      expect((await c.query("SELECT app.drop_old_security_partitions('2025-02-15T00:00:00Z') n")).rows[0].n).toBe(1);
      expect((await c.query("SELECT to_regclass('app.security_events_y2025m01') a, to_regclass('app.security_events_y2025m02') b")).rows[0]).toEqual({ a: null, b: 'app.security_events_y2025m02' });
    } finally { await c.query('ROLLBACK'); c.release(); }
  });
  it('new months are created ahead with row-level security forced and the definer policy, and the jobs are scheduled', async () => {
    const parts = (await owner.query(`SELECT c.relname, c.relrowsecurity AND c.relforcerowsecurity rls, EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'definer') pol
      FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid WHERE i.inhparent = 'app.security_events'::regclass ORDER BY 1`)).rows;
    expect(parts.length).toBeGreaterThanOrEqual(5);
    expect(parts.filter((p) => !p.rls || !p.pol)).toEqual([]);
    expect((await owner.query("SELECT name, every::text FROM app.jobs WHERE name LIKE '%SECURITY%' ORDER BY 1")).rows).toEqual([
      { name: 'PURGE_SECURITY_EVENTS', every: '1 day' }, { name: 'SHRED_SECURITY_KEYS', every: '01:00:00' }]);
  });
});

describe('the reader (ADR 0019 decision 6, D13-10)', () => {
  it('reads a range of at most 31 days with a written reason, and every read is in the audit chain', async () => {
    await record('STEP_UP_FAILED', H(9));
    const range = "now() - interval '1 hour', now() + interval '1 minute'";
    await expect(reader.query(`SELECT * FROM app.security_events_read(${range}, 'short')`)).rejects.toThrow(/BAD_READ/);
    await expect(reader.query("SELECT * FROM app.security_events_read(now() - interval '32 days', now(), 'investigating incident 7')")).rejects.toThrow(/BAD_READ/);
    await expect(reader.query("SELECT * FROM app.security_events_read(now(), now() - interval '1 day', 'investigating incident 7')")).rejects.toThrow(/BAD_READ/);
    await expect(reader.query('SELECT * FROM app.security_events')).rejects.toThrow(/permission denied/);
    const rows = (await reader.query(`SELECT * FROM app.security_events_read(${range}, 'investigating incident 7')`)).rows;
    expect(rows.some((r) => r.event_type === 'STEP_UP_FAILED' && r.subject.equals(H(9)))).toBe(true);
    const audit = (await owner.query("SELECT action, payload FROM app.audit_chain WHERE stream = 'SECURITY_LOG' ORDER BY seq DESC LIMIT 1")).rows[0];
    expect(audit).toMatchObject({ action: 'READ', payload: { reader: 'sec_asha', reason: 'investigating incident 7' } });
    expect((await owner.query("SELECT app.audit_verify('SECURITY_LOG') ok")).rows[0].ok).toBe(true);
  });
});

describe('the 6-hour report (ADR 0019 decision 10, D09-19)', () => {
  it('the database sets the CERT-In and DPDP deadlines from when the incident was noticed, and says whether the report was on time', async () => {
    const id = Number((await reader.query("SELECT app.incident_open('xi', 'Credential stuffing on sign-in', now() - interval '1 hour') id")).rows[0].id);
    const r = (await owner.query('SELECT extract(epoch FROM cert_in_due - noticed_at)::int / 3600 AS c, extract(epoch FROM dpdp_due - noticed_at)::int / 3600 AS d FROM app.incidents WHERE incident_id = $1', [id])).rows[0];
    expect([r.c, r.d]).toEqual([6, 72]);
    await expect(owner.query("UPDATE app.incidents SET cert_in_due = now() + interval '1 day' WHERE incident_id = $1", [id])).rejects.toThrow(/can only be updated to DEFAULT/);
    expect((await reader.query('SELECT app.incident_reported($1) ok', [id])).rows[0].ok).toBe(true);
    await expect(reader.query('SELECT app.incident_reported($1)', [id])).rejects.toMatchObject({ code: 'EC006' }); // reported once
    const late = Number((await reader.query("SELECT app.incident_open('iii', 'Compromise found late', now() - interval '7 hours') id")).rows[0].id);
    expect((await reader.query('SELECT app.incident_reported($1) ok', [late])).rows[0].ok).toBe(false);
    await expect(reader.query("SELECT app.incident_open('xxi', 'Not an Annexure I type', now())")).rejects.toThrow(/check constraint/);
    await expect(reader.query("SELECT app.incident_open('iii', 'Noticed in the future', now() + interval '1 hour')")).rejects.toThrow(/check constraint/);
    expect((await owner.query("SELECT array_agg(action ORDER BY seq) a FROM app.audit_chain WHERE stream = 'INCIDENT'")).rows[0].a).toEqual(['OPEN', 'REPORTED', 'OPEN', 'REPORTED']);
  });
});

describe('two servers starting a day at once (forced race)', () => {
  it('the second waits for the first and gets the first one\'s key, so every row of the day opens with one key', async () => {
    await owner.query("DELETE FROM app.security_log_keys WHERE day = (clock_timestamp() AT TIME ZONE 'UTC')::date");
    const one = await api.connect();
    let second: Promise<pg.QueryResult> | undefined;
    try {
      await one.query('BEGIN');
      const first = (await one.query('SELECT key_wrapped FROM app.security_day_key($1)', [Buffer.alloc(40, 1)])).rows[0].key_wrapped as Buffer;
      second = api.query('SELECT key_wrapped FROM app.security_day_key($1)', [Buffer.alloc(40, 2)]);
      await Promise.race([untilBlocked(owner), second]);
      await one.query('COMMIT');
      expect(first.equals(Buffer.alloc(40, 1))).toBe(true);
      expect(((await second).rows[0].key_wrapped as Buffer).equals(Buffer.alloc(40, 1))).toBe(true);
    } finally { one.release(); }
  });
});

describe('detection claims each window once (LR-03)', () => {
  it('a window shorter than 5 minutes is not claimed; a claimed one is not claimed again; at most an hour is judged', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '3 hours'");
    await record('SIGN_IN_FAILED');
    const w = (await api.query('SELECT * FROM app.security_detect_claim()')).rows;
    expect(w.length).toBeGreaterThan(0);
    expect((w[0].window_to - w[0].window_from) / 60_000).toBeCloseTo(60, 0);
    await record('SIGN_IN_FAILED'); // a new event, but the window since the claim is under 5 minutes
    expect((await api.query('SELECT * FROM app.security_detect_claim()')).rows).toEqual([]);
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '6 minutes'");
    expect((await api.query('SELECT sum(n)::int n FROM app.security_detect_claim()')).rows[0].n).toBeGreaterThanOrEqual(1);
  });
});
