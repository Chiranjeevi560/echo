/* The security log's database rules (ADR 0019, migration 0012; D13-12, D13-10, D09-19): who can touch it, the two
   retention stages and their floors, the reader and its audit trail, the incident deadlines, partitions, and the
   race between two servers starting a day. The server side is apps/api/test/security-log.test.ts. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type pg from 'pg';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { PG_TIMEZONE, startPg, untilBlocked } from './pg.ts';
import { MAX_REPEATS, securityLog, WRITERS } from '../../apps/api/src/infrastructure/http/securityLog.ts';
import { localKms } from '../../apps/api/src/infrastructure/adapters/kms/localKms.ts';
import { evaluate } from '../../apps/api/src/domain/detection.ts';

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
    for (const f of ["app.security_events_open(now() - interval '1 day', now(), 'reading for a test')", 'app.security_events_read(gen_random_uuid())', 'app.security_keys(gen_random_uuid())', "app.incident_open('iii','A test incident',now())", "app.security_keys_open(ARRAY[(clock_timestamp() AT TIME ZONE 'UTC')::date], 'reading for a test')"])
      await expect(api.query(`SELECT * FROM ${f}`)).rejects.toThrow(/permission denied/);
    await record();
    expect((await owner.query("SELECT count(*)::int n FROM app.security_events WHERE request_id = 'req-1'")).rows[0].n).toBeGreaterThan(0);
  });
  it('refuses an event type outside the closed list, and sealed fields under any key but today\'s (UTC)', async () => {
    const UTC_TODAY = "(clock_timestamp() AT TIME ZONE 'UTC')::date";
    await expect(api.query("SELECT app.security_record('LOOKED_AROUND',NULL,NULL,200,NULL,NULL,NULL,NULL)")).rejects.toThrow(/check constraint/);
    await expect(api.query(`SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,${UTC_TODAY} - 1,'\\x01','\\x02')`)).rejects.toMatchObject({ code: 'EC020' });
    await expect(api.query(`SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,${UTC_TODAY} + 1,'\\x01','\\x02')`)).rejects.toMatchObject({ code: 'EC020' });
    await expect(api.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,NULL,'\\x01',NULL)")).rejects.toMatchObject({ code: 'EC020' });
    await api.query(`SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,${UTC_TODAY},'\\x01','\\x02')`);
    await api.query(`SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,${UTC_TODAY} - 1,NULL,NULL)`); // nothing sealed: no key needed
  });
  it('judges the key day in UTC whatever the session\'s time zone, at any hour (review of slice 2, M3: the test failed 00:00 to 05:30 IST)', async () => {
    // At every instant one of these zones is on a different date from UTC (+14 from 10:00 UTC, -12 before 12:00 UTC),
    // and India is on the next date from 18:30 UTC. Under each, the session's date is refused unless it is the UTC
    // date, and the UTC date is accepted: the result no longer depends on the hour or the machine's zone.
    let differed = 0;
    for (const zone of ['Pacific/Kiritimati', 'Etc/GMT+12', 'Asia/Kolkata', 'UTC']) {
      const c = await api.connect();
      try {
        await c.query('BEGIN');
        await c.query(`SET LOCAL TIME ZONE '${zone}'`);
        const { local, utc } = (await c.query("SELECT current_date::text AS local, (clock_timestamp() AT TIME ZONE 'UTC')::date::text AS utc")).rows[0] as { local: string; utc: string };
        await c.query('SAVEPOINT s');
        if (local !== utc) {
          differed++;
          await expect(c.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,current_date,'\\x01','\\x02')")).rejects.toMatchObject({ code: 'EC020' });
          await c.query('ROLLBACK TO SAVEPOINT s');
        }
        await c.query("SELECT app.security_record('SIGN_IN',NULL,NULL,200,NULL,(clock_timestamp() AT TIME ZONE 'UTC')::date,'\\x01','\\x02')");
        await c.query('ROLLBACK');
      } finally { c.release(); }
    }
    expect(differed).toBeGreaterThanOrEqual(1);
    // The test server's zone is pinned, never the host's (UTC, or Asia/Kolkata in the CI job that sets it): a server
    // started on a host in another zone still runs in it.
    expect((await owner.query('SHOW timezone')).rows[0].TimeZone).toBe(PG_TIMEZONE);
    const host = process.env.TZ;
    process.env.TZ = PG_TIMEZONE === 'Pacific/Kiritimati' ? 'Etc/GMT+12' : 'Pacific/Kiritimati';
    let other: ReturnType<typeof startPg> | undefined;
    try { other = startPg(); } finally { if (host === undefined) delete process.env.TZ; else process.env.TZ = host; }
    const p = other.pool('owner');
    try { expect((await p.query('SHOW timezone')).rows[0].TimeZone).toBe(PG_TIMEZONE); } finally { await p.end(); other.stop(); }
  }, 60_000);
  it('only refusals carry a count above one, and never under one (review of slice 2, M1)', async () => {
    await api.query("SELECT app.security_record('RATE_LIMITED','agg-1','/v1/feed',429,NULL,NULL,NULL,NULL,999)");
    expect((await owner.query("SELECT repeats FROM app.security_events WHERE request_id = 'agg-1'")).rows).toEqual([{ repeats: 999 }]);
    for (const [type, n] of [['SIGN_IN', 2], ['RATE_LIMITED', 0], ['FORBIDDEN', -1]] as const)
      await expect(api.query('SELECT app.security_record($1,NULL,NULL,200,NULL,NULL,NULL,NULL,$2)', [type, n])).rejects.toThrow(/REPEATS|check constraint/);
  });
});

describe('two stages of retention, with floors the database enforces (ADR 0019 decision 4)', () => {
  it('the settings refuse identifying days under 180, row days under 365, and identifying longer than rows', async () => {
    for (const set of ['identifying_days = 179', 'row_days = 364', 'identifying_days = 400, row_days = 365'])
      await expect(owner.query(`UPDATE app.security_log_settings SET ${set}`)).rejects.toThrow(/check constraint/);
    await expect(owner.query('INSERT INTO app.security_log_settings (only_row) VALUES (false)')).rejects.toThrow(/check constraint/);
    expect((await owner.query('SELECT identifying_days, row_days FROM app.security_log_settings')).rows).toEqual([{ identifying_days: 180, row_days: 365 }]);
  });

  // Runs both jobs' steps at `at` on rows aged `ages` days, in a transaction that is rolled back.
  const runAt = async (at: Date, ages: number[], setup?: (c: pg.PoolClient) => Promise<unknown>) => {
    const c = await owner.connect();
    try {
      await c.query('BEGIN');
      await setup?.(c);
      await c.query('DELETE FROM app.security_events; DELETE FROM app.security_log_keys');
      for (const [i, age] of ages.entries()) {
        const t = new Date(at.getTime() - age * DAY), day = t.toISOString().slice(0, 10);
        await c.query("INSERT INTO app.security_log_keys (day, wrapped_key) VALUES ($1, '\\x00112233445566778899aabbccddeeff') ON CONFLICT DO NOTHING", [day]);
        await c.query("INSERT INTO app.security_events (occurred_at, event_type, request_id, key_day, sealed_ip, sealed_agent) VALUES ($1, 'SIGN_IN', $2, $3, '\\x01', '\\x02')", [t, `r${i}`, day]);
      }
      await c.query('SELECT app.shred_security_keys($1, 10000), app.purge_security_events($1, 10000)', [at]);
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
    // Behaviour, not source text (review of slice 2, L2): with the CHECKs dropped and both settings at 100 days, the
    // jobs still keep fields under 180 days and rows under 365 days (all rolled back).
    const lowered = await runAt(new Date('2027-07-01T12:00:00Z'), [10, 150, 179.5, 181, 300, 364.9, 365.1], async (c) => {
      await c.query(`DO $$ DECLARE k text; BEGIN FOR k IN SELECT conname FROM pg_constraint WHERE conrelid = 'app.security_log_settings'::regclass AND contype = 'c' LOOP
        EXECUTE format('ALTER TABLE app.security_log_settings DROP CONSTRAINT %I', k); END LOOP; END $$`);
      await c.query('UPDATE app.security_log_settings SET identifying_days = 100, row_days = 100');
    });
    expect([...lowered.entries()].sort((x, y) => x[0] - y[0])).toEqual([
      [0, { sealed: true, key: true }], [1, { sealed: true, key: true }], [2, { sealed: true, key: true }],
      [3, { sealed: false, key: false }], [4, { sealed: false, key: false }], [5, { sealed: false, key: false }],
    ]);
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
    await expect(reader.query(`SELECT app.security_events_open(${range}, 'short')`)).rejects.toThrow(/BAD_READ/);
    await expect(reader.query("SELECT app.security_events_open(now() - interval '32 days', now(), 'investigating incident 7')")).rejects.toThrow(/BAD_READ/);
    await expect(reader.query("SELECT app.security_events_open(now(), now() - interval '1 day', 'investigating incident 7')")).rejects.toThrow(/BAD_READ/);
    await expect(reader.query('SELECT * FROM app.security_events')).rejects.toThrow(/permission denied/);
    const rows = (await reader.query('SELECT * FROM app.security_events_read($1)', [(await reader.query(`SELECT app.security_events_open(${range}, 'investigating incident 7') t`)).rows[0].t])).rows;
    expect(rows.some((r) => r.event_type === 'STEP_UP_FAILED' && r.subject.equals(H(9)))).toBe(true);
    const audit = (await owner.query("SELECT action, payload FROM app.audit_chain WHERE stream = 'SECURITY_LOG' ORDER BY seq DESC LIMIT 1")).rows[0];
    expect(audit).toMatchObject({ action: 'READ', payload: { reader: 'sec_asha', reason: 'investigating incident 7' } });
    expect((await owner.query("SELECT app.audit_verify('SECURITY_LOG') ok")).rows[0].ok).toBe(true);
  });
  it('reading wrapped keys needs a reason and at most 31 days, and every read is in the audit chain (review of slice 2, L7)', async () => {
    const today = (await owner.query("SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date::text d")).rows[0].d as string;
    await api.query('SELECT * FROM app.security_day_key($1)', [Buffer.alloc(40, 3)]);
    await expect(reader.query('SELECT app.security_keys_open($1::date[], $2)', [[today], 'short'])).rejects.toThrow(/BAD_READ/);
    await expect(reader.query('SELECT app.security_keys_open($1::date[], $2)', [[], 'investigating incident 8'])).rejects.toThrow(/BAD_READ/);
    const many = Array.from({ length: 32 }, (_, i) => new Date(Date.parse(today) - i * DAY).toISOString().slice(0, 10));
    await expect(reader.query('SELECT app.security_keys_open($1::date[], $2)', [many, 'investigating incident 8'])).rejects.toThrow(/BAD_READ/);
    await expect(reader.query('SELECT * FROM app.security_keys($1::date[], $2)', [[today], 'investigating incident 8'])).rejects.toThrow(/does not exist/); // the one-step form is gone: its trace could be rolled back (candidate 15)
    const keys = (await reader.query('SELECT key_day::text d FROM app.security_keys($1)', [(await reader.query('SELECT app.security_keys_open($1::date[], $2) t', [[today], 'investigating incident 8'])).rows[0].t])).rows;
    expect(keys).toEqual([{ d: today }]);
    const audit = (await owner.query("SELECT action, payload FROM app.audit_chain WHERE stream = 'SECURITY_LOG' ORDER BY seq DESC LIMIT 1")).rows[0];
    expect(audit).toMatchObject({ action: 'KEYS', payload: { reader: 'sec_asha', days: [today], reason: 'investigating incident 8' } });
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
  it('a window shorter than 5 minutes is not claimed; a claimed one is not claimed again', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes'");
    // Events a minute old: a claim ends 30 seconds before now (N-L2), so an event of this instant waits for the next.
    const aged = async () => { await record('SIGN_IN_FAILED'); await owner.query("UPDATE app.security_events SET occurred_at = occurred_at - interval '1 minute' WHERE occurred_at > clock_timestamp() - interval '5 seconds'"); };
    await aged();
    expect((await api.query('SELECT * FROM app.security_detect_claim()')).rows.length).toBeGreaterThan(0);
    // A window under 5 minutes is not claimed, even with an event in it (judged when the window is long enough).
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '2 minutes'");
    await aged();
    expect((await api.query('SELECT * FROM app.security_detect_claim()')).rows).toEqual([]);
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '6 minutes'");
    expect((await api.query('SELECT sum(n)::int n FROM app.security_detect_claim()')).rows[0].n).toBeGreaterThanOrEqual(1);
  });
  it('after 3 hours down, claims of at most an hour drain the backlog and every event is judged exactly once (review of slice 2, M4)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '3 hours'");
    // Events 170, 100, 61, 30 and 2 minutes ago; the last is counted 7 times (an aggregated row, M1).
    await owner.query(`INSERT INTO app.security_events (occurred_at, event_type, request_id, repeats) SELECT clock_timestamp() - m * interval '1 minute', 'SSRF_BLOCKED', 'lag-' || m, r
      FROM (VALUES (170, 1), (100, 1), (61, 1), (30, 1), (2, 7)) v(m, r)`);
    await owner.query("INSERT INTO app.security_events (occurred_at, event_type, request_id) VALUES (clock_timestamp() - interval '4 hours', 'SSRF_BLOCKED', 'lag-old')");
    const windows: { from: number; to: number; n: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const rows = (await api.query("SELECT window_from, window_to, coalesce(sum(n) FILTER (WHERE event_type = 'SSRF_BLOCKED'), 0)::int n FROM app.security_detect_claim() GROUP BY 1, 2")).rows;
      const lag = (await api.query('SELECT extract(epoch FROM app.security_detection_lag()) s')).rows[0].s as number;
      if (rows[0]) windows.push({ from: +rows[0].window_from, to: +rows[0].window_to, n: rows[0].n });
      if (lag < 300) break;
    }
    // Three hours claimed back to back, an hour each; nothing from before the outage, nothing twice: 1 + 2 + (1 + 7).
    expect(windows.length).toBe(3);
    for (const [i, w] of windows.entries()) {
      expect(w.to - w.from).toBeLessThanOrEqual(3_600_000);
      if (i) expect(w.from).toBe(windows[i - 1]!.to);
    }
    expect(windows.map((w) => w.n)).toEqual([1, 2, 8]);
  });
  it('an event that commits just after a claim covering its time is still judged, once (re-review of slice 5, N-L2)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes'");
    const S = H(77), mine = "coalesce(sum(n) FILTER (WHERE subject = $1), 0)::int n";
    const w = await api.connect();
    try {
      // Stamped inside its INSERT, not yet committed, when another server claims the window up to now.
      await w.query('BEGIN');
      await w.query("SELECT app.security_record('SSRF_BLOCKED','race-1',NULL,400,$1,NULL,NULL,NULL)", [S]);
      const first = (await api.query(`SELECT ${mine} FROM app.security_detect_claim()`, [S])).rows[0].n as number;
      await w.query('COMMIT');
      // Move the clock on by ten minutes for both (the order of the event and the claim is kept), and claim again.
      await owner.query("UPDATE app.security_detection SET detected_to = detected_to - interval '10 minutes'");
      await owner.query("UPDATE app.security_events SET occurred_at = occurred_at - interval '10 minutes' WHERE request_id = 'race-1'");
      const second = (await api.query(`SELECT ${mine} FROM app.security_detect_claim()`, [S])).rows[0].n as number;
      expect([first, second]).toEqual([0, 1]);
    } finally { w.release(); }
  });
  it('a transaction that writes a security event commits within the bound of its stamp, or is rolled back with the event (re-review round 2, N2-L3)', async () => {
    // The claim's 30-second hold-back is right only if every row commits within 30 seconds of its stamp; the database
    // now enforces a 20-second bound. Lowered to 1 second here so the test watches it act.
    await expect(owner.query('UPDATE app.security_log_settings SET commit_within_ms = 30000')).rejects.toThrow(/check constraint/);
    await owner.query('UPDATE app.security_log_settings SET commit_within_ms = 1000');
    const held = async (prep: string | null, id: string, waitMs: number) => {
      const c = await api.connect();
      let killed: string | null = null;
      c.on('error', (e: Error & { code?: string }) => { killed ??= e.code ?? e.message; });
      try {
        await c.query('BEGIN');
        if (prep) await c.query(prep);
        await c.query("SELECT app.security_record('SSRF_BLOCKED',$1,NULL,400,NULL,NULL,NULL,NULL)", [id]);
        const bound = (await c.query('SHOW transaction_timeout')).rows[0].transaction_timeout as string;
        await new Promise((r) => setTimeout(r, waitMs));
        await c.query('COMMIT').catch(() => {});
        return { bound, killed };
      } finally { c.release(true); }
    };
    try {
      const out = await Promise.all([
        held(null, 'late-1', 1_600), // a plain transaction held past the bound
        held("SET LOCAL transaction_timeout = '1h'", 'late-2', 1_600), // a longer timeout already running is restarted at the bound
        held('SELECT 1', 'late-3', 1_600), // not the first statement of its transaction
        held("SET LOCAL transaction_timeout = '500ms'", 'late-4', 900), // a stricter one is kept
        held(null, 'in-time', 200), // within the bound: committed
      ]);
      expect(out).toEqual([{ bound: '1s', killed: '25P04' }, { bound: '1s', killed: '25P04' }, { bound: '1s', killed: '25P04' },
        { bound: '500ms', killed: '25P04' }, { bound: '1s', killed: null }]);
      const ids = (await owner.query("SELECT request_id FROM app.security_events WHERE request_id IN ('late-1','late-2','late-3','late-4','in-time')")).rows.map((r) => r.request_id);
      expect(ids).toEqual(['in-time']); // the late events were never committed, so none can be committed after a claim passed them
      // In an autocommitted call (the server's) the bound ends with the statement: the pooled connection is unchanged.
      const c = await api.connect();
      try {
        await c.query("SELECT app.security_record('SSRF_BLOCKED','alone',NULL,400,NULL,NULL,NULL,NULL)");
        expect((await c.query('SHOW transaction_timeout')).rows[0].transaction_timeout).toBe('0');
      } finally { c.release(); }
    } finally { await owner.query('UPDATE app.security_log_settings SET commit_within_ms = DEFAULT'); }
  }, 20_000);
  it('the running timeout is read in every unit current_setting shows it in: kept when no longer than the bound, else restarted at it (slice 6 review, nit n4, migration 0016)', async () => {
    await owner.query('UPDATE app.security_log_settings SET commit_within_ms = 1000');
    try {
      const after = async (set: string | null) => {
        const c = await api.connect();
        try {
          await c.query('BEGIN');
          if (set) await c.query(`SET LOCAL transaction_timeout = '${set}'`);
          const before = (await c.query('SHOW transaction_timeout')).rows[0].transaction_timeout as string;
          await c.query("SELECT app.security_record('SSRF_BLOCKED','n4',NULL,400,NULL,NULL,NULL,NULL)");
          return [before, (await c.query('SHOW transaction_timeout')).rows[0].transaction_timeout as string];
        } finally { await c.query('ROLLBACK'); c.release(); }
      };
      // [as set, as shown before the write, after it]: the bound is 1 s.
      for (const [set, shown, kept] of [[null, '0', '1s'], ['999ms', '999ms', '999ms'], ['1s', '1s', '1s'], ['1000ms', '1s', '1s'], ['1001ms', '1001ms', '1s'],
        ['2s', '2s', '1s'], ['1min', '1min', '1s'], ['1h', '1h', '1s'], ['1d', '1d', '1s'], ['0', '0', '1s']] as const)
        expect([set, ...(await after(set))]).toEqual([set, shown, kept]);
    } finally { await owner.query('UPDATE app.security_log_settings SET commit_within_ms = DEFAULT'); }
  });
  it('a second server never waits on the first one\'s claim: it skips the tick (review of slice 2, L8)', async () => {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '10 minutes'");
    await record('SIGN_IN_FAILED');
    const one = await api.connect(), two = await api.connect();
    try {
      await one.query('BEGIN');
      expect((await one.query('SELECT * FROM app.security_detect_claim()')).rows.length).toBeGreaterThan(0); // holds the row, as while paging
      await two.query("SET statement_timeout = '3s'");
      expect((await two.query('SELECT * FROM app.security_detect_claim()')).rows).toEqual([]);
      await one.query('COMMIT');
    } finally { await two.query('RESET statement_timeout'); one.release(); two.release(); }
  });
});

// Slice 6 review, S6-H1 and S6-M1: the server's writer (apps/api/src/infrastructure/http/securityLog.ts) against the
// real database rules of migration 0015, with the database held so the queue fills. The invariant: every event is a row
// (or part of a refusal row's count) or is counted in `lost`; none is folded into a count the database refuses, and a
// count of many clients names none of them.
describe('the writer under overload, against the real database (slice 6 review, S6-H1 and S6-M1)', () => {
  type Log = { level: string; o: Record<string, unknown>; m: string };
  // One KMS for every writer, as one deployment has: each unwraps the day key the first one stored.
  const kms = localKms();
  const writer = async (limits: { queueMax?: number; closeDeadlineMs?: number; firstRows?: number }) => {
    const hooks: Record<string, (...a: unknown[]) => Promise<void>> = {};
    const logs: Log[] = [];
    let onWarn: (m: string) => void = () => {};
    const logger = { error: (o: object, m: string) => logs.push({ level: 'error', o: o as never, m }), warn: (o: object, m: string) => { logs.push({ level: 'warn', o: o as never, m }); onWarn(m); } };
    const fakeApp = { addHook: (n: string, f: (...a: unknown[]) => Promise<void>) => { hooks[n] = f; }, log: logger };
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    // The real echo_api role and app.security_record, held so the queue fills. The day key is this KMS's own (earlier
    // tests in this file stored today's under other keys); app.security_record checks only its day.
    const wrapped = (await kms.newDataKey()).wrapped;
    const port = { query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('security_day_key')) return { rows: [{ day: (await owner.query("SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date::text d")).rows[0].d, wrapped }] };
      await gate; return api.query(sql, params);
    } };
    const log = securityLog(fakeApp as never, port as never, kms, Date.now, MAX_REPEATS, limits);
    const at = (await owner.query('SELECT clock_timestamp() t')).rows[0].t as Date;
    const respond = (id: string, o: { url: string; status: number; method?: string; user?: number; ip: string }) => hooks.onResponse!({ id, method: o.method ?? 'GET', routeOptions: { url: o.url },
      errorCode: null, plainHttp: false, securityOutcome: null, securityUser: o.user ?? null, session: null, ip: o.ip, headers: { 'user-agent': 'EchoTest/1.0' }, log: logger }, { statusCode: o.status });
    // Every row this writer wrote: its own requests' rows, and the counts of many clients (no request id).
    const written = async (prefix: string) => (await owner.query("SELECT event_type, repeats, subject, sealed_ip, sealed_agent, request_id FROM app.security_events WHERE occurred_at >= $1 AND (request_id LIKE $2 OR request_id IS NULL) ORDER BY occurred_at",
      [at, `${prefix}%`])).rows as { event_type: string; repeats: number; subject: Buffer | null; sealed_ip: Buffer | null; sealed_agent: Buffer | null; request_id: string | null }[];
    const total = (rows: { event_type: string; repeats: number }[], type: string) => rows.filter((r) => r.event_type === type).reduce((a, r) => a + r.repeats, 0);
    return { hooks, logs, log, kms, respond, written, total, release: () => open(), warned: (f: (m: string) => void) => { onWarn = f; } };
  };
  const SIGN_IN = { method: 'POST', url: '/v1/auth/passkey/login/verify', status: 400 };

  it('30 server errors with the queue held at 10: every one is a row of its own or counted as lost, none refused (the reviewer\'s repro)', async () => {
    const w = await writer({ queueMax: 10 });
    for (let i = 0; i < 30; i++) await w.respond(`h1a-${i}`, { url: '/v1/feed', status: 500, ip: `198.51.100.${i}` });
    w.release(); await w.log.idle();
    const rows = await w.written('h1a-');
    // WRITERS in flight and 10 waiting are written; the other 16 could not be folded, so they are dropped and counted.
    expect(rows.map((r) => [r.event_type, r.repeats])).toEqual(Array.from({ length: WRITERS + 10 }, () => ['SERVER_ERROR', 1]));
    expect(w.log.stats()).toEqual({ shed: 0, lost: 30 - WRITERS - 10, lostBy: { SERVER_ERROR: 30 - WRITERS - 10 } });
    expect(rows.length + w.log.stats().lost).toBe(30);
    expect(w.logs.filter((l) => l.level === 'error').map((l) => l.o)).toEqual([{ event: 'SERVER_ERROR', why: 'the queue is full of events that cannot be folded' }]); // once, not 16 times
  });

  it('a full queue sheds refusals first: sign-in failures take their places, and only past that is an event dropped, counted by type', async () => {
    const w = await writer({ queueMax: 10 });
    for (let i = 0; i < 20; i++) await w.respond(`h1b-r${i}`, { url: '/v1/feed', status: 401, ip: `203.0.113.${i}` }); // 20 clients refused
    for (let i = 0; i < 10; i++) await w.respond(`h1b-s${i}`, { ...SIGN_IN, ip: `192.0.2.${i}` });
    for (let i = 0; i < 5; i++) await w.respond(`h1b-e${i}`, { url: '/v1/feed', status: 500, ip: `192.0.2.${100 + i}` });
    w.release(); await w.log.idle();
    const rows = await w.written('h1b-');
    // Every sign-in failure is a row of its own; the refusals they displaced are one count that names no one.
    expect(rows.filter((r) => r.event_type === 'SIGN_IN_FAILED').map((r) => r.repeats)).toEqual(Array(10).fill(1));
    expect(w.total(rows, 'UNAUTHENTICATED')).toBe(20);
    const counts = rows.filter((r) => r.repeats > 1);
    expect(counts.map((r) => [r.event_type, r.repeats, r.subject, r.sealed_ip, r.sealed_agent, r.request_id])).toEqual([['UNAUTHENTICATED', 20 - WRITERS, null, null, null, null]]);
    // The queue held only events that cannot be folded when the server errors came, so those were dropped and counted.
    expect(w.log.stats()).toEqual({ shed: 20 - WRITERS, lost: 5, lostBy: { SERVER_ERROR: 5 } });
    for (const type of ['UNAUTHENTICATED', 'SIGN_IN_FAILED', 'SERVER_ERROR']) expect(w.total(rows, type) + (w.log.stats().lostBy[type] ?? 0)).toBe({ UNAUTHENTICATED: 20, SIGN_IN_FAILED: 10, SERVER_ERROR: 5 }[type]);
  });

  it('a shutdown past its deadline folds only the refusals; every sign-in failure and server error is still one row each', async () => {
    const w = await writer({ closeDeadlineMs: 200 });
    for (let i = 0; i < 6; i++) await w.respond(`h1c-s${i}`, { ...SIGN_IN, ip: `192.0.2.${i}` });
    for (let i = 0; i < 20; i++) await w.respond(`h1c-r${i}`, { url: '/v1/feed', status: 401, ip: `203.0.113.${i}` });
    for (let i = 0; i < 4; i++) await w.respond(`h1c-e${i}`, { url: '/v1/feed', status: 500, ip: `192.0.2.${50 + i}` });
    // The database comes back only after the first deadline (the warning), never by a timer race.
    w.warned((m) => { if (/folding the queue/.test(m)) w.release(); });
    await w.hooks.onClose!();
    const rows = await w.written('h1c-');
    expect(w.log.stats()).toEqual({ shed: 0, lost: 0, lostBy: {} });
    expect(rows.filter((r) => r.event_type === 'SIGN_IN_FAILED').map((r) => r.repeats)).toEqual(Array(6).fill(1));
    expect(rows.filter((r) => r.event_type === 'SERVER_ERROR').map((r) => r.repeats)).toEqual(Array(4).fill(1));
    expect(w.total(rows, 'UNAUTHENTICATED')).toBe(20);
    expect(w.logs.filter((l) => l.level === 'error')).toEqual([]); // the database refused nothing
  });

  it('a write the database refuses is counted as lost, by type, not only logged', async () => {
    const w = await writer({});
    w.release();
    // The database refuses the writer's role for a moment (as a broken grant or a failover would): each write fails.
    const fn = 'app.security_record(text, text, text, integer, bytea, date, bytea, bytea, integer)';
    await owner.query(`REVOKE EXECUTE ON FUNCTION ${fn} FROM echo_api`);
    try {
      for (let i = 0; i < 3; i++) await w.respond(`h1d-${i}`, { ...SIGN_IN, ip: `192.0.2.${i}` });
      await w.log.idle();
    } finally { await owner.query(`GRANT EXECUTE ON FUNCTION ${fn} TO echo_api`); }
    expect(await w.written('h1d-')).toEqual([]);
    expect(w.log.stats()).toEqual({ shed: 0, lost: 3, lostBy: { SIGN_IN_FAILED: 3 } });
    // One error line a type and minute, not one per event (slice 6 recheck, S6R-L1); every event is still counted.
    expect(w.logs.filter((l) => l.m === 'security log write failed').map((l) => l.o.event)).toEqual(['SIGN_IN_FAILED']);
  });

  it('signed-in refusals past the first-row budget keep their own person: no one is paged or exported for another\'s refusals, and a prober is still seen (S6-M1)', async () => {
    const w = await writer({ firstRows: 3 });
    w.release();
    const users: number[] = [];
    for (let i = 0; i < 12; i++) users.push(Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [`m1_${i}`])).rows[0].id));
    const [prober, ...others] = users as [number, ...number[]];
    // Ten people refused once each, then one more once: more than the budget of 3, all in one minute.
    for (const [i, u] of others.entries()) await w.respond(`m1-o${i}`, { url: '/v1/feed', status: 403, user: u, ip: `203.0.113.${i}` });
    // A prober refused 40 times, past the budget.
    for (let i = 0; i < 40; i++) await w.respond(`m1-p${i}`, { url: '/v1/feed', status: 403, user: prober, ip: '198.51.100.66' });
    // And 10 signed-out clients past the budget: their overflow count names none of them.
    for (let i = 0; i < 10; i++) await w.respond(`m1-a${i}`, { url: '/v1/feed', status: 403, ip: `192.0.2.${200 + i}` });
    w.log.flush(true); await w.log.idle();
    const rows = await w.written('m1-');
    const subjectOf = async (u: number) => (await w.kms.mac('security-subject', String(u))).toString('hex');
    const by = new Map<string, number>();
    for (const r of rows) if (r.subject) by.set(r.subject.toString('hex'), (by.get(r.subject.toString('hex')) ?? 0) + r.repeats);
    for (const u of others) expect(by.get(await subjectOf(u))).toBe(1);
    expect(by.get(await subjectOf(prober))).toBe(40);
    // Detection over these rows pages the prober and no one else.
    const counts = [...by].map(([subject, n]) => ({ type: 'FORBIDDEN', subject, n }));
    expect(evaluate(counts).filter((f) => f.rule.id === 'PROBING').map((f) => f.subject)).toEqual([await subjectOf(prober)]);
    // The signed-out clients: 3 first rows, and one count of 7 with no person, address, agent or request.
    const anon = rows.filter((r) => !r.subject);
    expect(anon.filter((r) => r.request_id === null).map((r) => [r.repeats, r.sealed_ip, r.sealed_agent])).toEqual([[7, null, null]]);
    expect(anon.filter((r) => r.request_id !== null).map((r) => r.repeats)).toEqual([1, 1, 1]);
    // Each person's export carries exactly their own refusals.
    for (const [u, n] of [[others[9]!, 1], [prober, 40]] as const) {
      const exported = await asUser(api, u, async (c) => {
        await c.query("SELECT set_config('app.security_subject', $1, true)", [await subjectOf(u)]);
        return (await c.query('SELECT app.export_me() e')).rows[0].e.security_events as { type: string; repeats: number }[];
      });
      expect(exported.filter((e) => e.type === 'FORBIDDEN').reduce((a, e) => a + e.repeats, 0)).toBe(n);
    }
  });
});
