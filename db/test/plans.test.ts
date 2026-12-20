import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { FEED_SQL } from '../../apps/api/src/modules/feed/http.ts';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg } from './pg.ts';
import { reporting, writeReport } from '../../scripts/report.ts';

// Query plan gate (D04-07): with realistic volume (tens of thousands of rows), every hot query runs as a real person
// under row-level security and must not sequentially scan a large table. The SQL is the routes' own SQL.
let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool, me: number;
beforeAll(async () => {
  db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api');
  await owner.query(`
    INSERT INTO app.users (handle, country_iso, zone, adult, terms_version, terms_at, taste_consent) SELECT 'p_' || g, 'IN', 'Asia/Kolkata', true, 1, now(), true FROM generate_series(1, 5000) g;
    INSERT INTO app.cultural_entities (domain, slug, canonical_url) SELECT 'MUSIC', 'track/' || g, 'https://open.spotify.com/track/' || g FROM generate_series(1, 2000) g;
    INSERT INTO app.inner_circle (owner_id, member_id) SELECT u.user_id, v.user_id FROM app.users u JOIN app.users v ON v.user_id BETWEEN u.user_id + 1 AND u.user_id + 10;
    INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at)
      SELECT 1 + (g % 5000), 1 + (g % 2000), 'LOGGED', 'T', 1, false, 'APP', now() - (g % 72) * interval '1 hour' FROM generate_series(1, 40000) g;
    INSERT INTO app.publish_days SELECT 1 + (g % 5000), current_date - (g / 5000) FROM generate_series(0, 19999) g;
    INSERT INTO app.published_cards (user_id, publish_day, entity_id, anomaly_type, anomaly_score, proof, take, theme, title, explanation, created_at)
      SELECT 1 + (g % 5000), current_date - (g / 5000), 1 + (g % 2000), 'OBSESSION_STREAK', 3, 'LOGGED', NULL, 'rings', 'T', '{}', now() - (g / 5000) * interval '1 day' FROM generate_series(0, 19999) g;
    INSERT INTO app.thread_messages (entity_id, user_id, body) SELECT 1 + (g % 2000), 1 + (g % 5000), 'hi' FROM generate_series(1, 20000) g;
    INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, sensitive, ads_eligible, occurred_at)
      SELECT 1 + (g % 5000), gen_random_uuid(), 'TAP', 'feed', 'APP', false, false, now() - (g % 1000) * interval '1 minute' FROM generate_series(1, 40000) g;
    ANALYZE;`);
  me = 2500;
}, 180_000);
afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });

type Node = { 'Node Type': string; 'Relation Name'?: string; 'Actual Rows': number; 'Actual Loops': number; 'Rows Removed by Filter'?: number; Plans?: Node[]; 'Shared Hit Blocks'?: number; 'Shared Read Blocks'?: number };
/** Sequential scans that read more than 1,000 rows. A scan of an empty month or a small lookup table is cheap and
 *  allowed; reading a big table front to back is not. */
const read = (n: Node) => (n['Actual Rows'] + (n['Rows Removed by Filter'] ?? 0)) * n['Actual Loops'];
const scans = (n: Node): string[] => [...(n['Node Type'] === 'Seq Scan' && read(n) > 1000 ? [`${n['Relation Name']}:${read(n)}`] : []), ...(n.Plans ?? []).flatMap(scans)];
const plan = async (sql: string, params: unknown[] = []) => asUser(api, me, async (c) =>
  (await c.query(`EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0] as { Plan: Node; 'Execution Time': number }, new Date());

const measured: { query: string; ms: number; largeSeqScans: string[]; jit: boolean; blocks: number }[] = [];
/* Pages a query touches: the same on any machine, unlike its time, so a plan that reads far more than it needs fails
   here even where a fast laptop keeps it under 50 ms (the feed read 15,337 pages and passed locally at 17 ms, then
   took 59 ms in CI). */
const BLOCK_BUDGET = 2000;
const blocks = (n: Node): number => Number(n['Shared Hit Blocks'] ?? 0) + Number(n['Shared Read Blocks'] ?? 0);
// Registered after the pool-closing afterAll, so it runs first (hooks run in stack order).
afterAll(async () => {
  if (!reporting() || !measured.length) return;
  const rows = (await owner.query(`SELECT (SELECT count(*) FROM app.users)::int users, (SELECT count(*) FROM app.published_cards)::int cards,
    (SELECT count(*) FROM app.captures)::int captures, (SELECT count(*) FROM app.thread_messages)::int messages, (SELECT count(*) FROM app.user_behavior_events)::int events`)).rows[0];
  writeReport('plans', { budgetMs: 50, rows, queries: measured });
});

describe('query plans at scale', () => {
  const hot: [string, string, unknown[]][] = [
    ['feed', FEED_SQL, []],
    ['today count', `SELECT count(*)::int n FROM app.captures WHERE user_id = app.uid() AND entity_id = $1 AND (captured_at AT TIME ZONE 'Asia/Kolkata')::date = (app.clock() AT TIME ZONE 'Asia/Kolkata')::date`, [7]],
    ['log', 'SELECT c.capture_id, c.title FROM app.captures c JOIN app.cultural_entities e USING (entity_id) WHERE c.user_id = app.uid() ORDER BY capture_id DESC LIMIT 50', []],
    ['thread', `SELECT * FROM app.thread_messages t WHERE entity_id = $1 AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY message_id DESC LIMIT 100`, [500]],
    ['drafts', `SELECT d.draft_id FROM app.draft_inbox d WHERE d.draft_day = current_date ORDER BY slot`, []],
    ['events by person', 'SELECT * FROM app.user_behavior_events WHERE user_id = app.uid() ORDER BY occurred_at DESC LIMIT 50', []],
    ['circle', 'SELECT * FROM app.people()', []],
    ['sessions', 'SELECT * FROM app.my_sessions(20)', []],
  ];
  it.each(hot)('%s: no sequential scan of a large table, under 50 ms and 2,000 pages', async (name, sql, params) => {
    const p = await plan(sql, params);
    measured.push({ query: name, ms: Math.round(p['Execution Time'] * 100) / 100, largeSeqScans: scans(p.Plan), jit: JSON.stringify(p).includes('"JIT"'), blocks: blocks(p.Plan) });
    const why = JSON.stringify(p).slice(0, 4000); // the plan itself, so a CI failure shows its cause
    expect(scans(p.Plan), why).toEqual([]);
    expect(p['Execution Time'], why).toBeLessThan(50);
    expect(blocks(p.Plan), why).toBeLessThan(BLOCK_BUDGET);
    expect(JSON.stringify(p), 'JIT must be off for the API role').not.toContain('"JIT"');
  });
  /* Review finding L8: migration 0010 picks the flags no moderator has set by a JSON key on the audit chain, the
     largest append-only table. With 100,000 entries in other streams and 5,000 in FLAGS, its own query (read from the
     file, so this is the SQL that runs) stays on the (stream, seq) primary key: it never reads other streams. */
  it('migration 0010: the flags check reads only the FLAGS stream of a 105,000-entry audit chain', async () => {
    await owner.query(`INSERT INTO app.audit_chain (stream, seq, action, payload, created_at, prev_hash, entry_hash)
      SELECT CASE WHEN g <= 5000 THEN 'FLAGS' ELSE 'MODERATION' END, 1000000 + g, 'SET', jsonb_build_object('flag', 'FF_OLD_' || (g % 40)), now(), '', ''
      FROM generate_series(1, 105000) g; ANALYZE app.audit_chain;`);
    const file = readFileSync(new URL('../migrations/0010_flags_default_on.sql', import.meta.url), 'utf8');
    const select = /FOR f IN (SELECT[\s\S]+?) LOOP/.exec(file)?.[1];
    expect(select, 'the selection query of migration 0010').toBeTruthy();
    const p = (await owner.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${select}`)).rows[0]['QUERY PLAN'][0] as { Plan: Node; 'Execution Time': number };
    const why = JSON.stringify(p).slice(0, 4000);
    measured.push({ query: 'migration 0010 flags check', ms: Math.round(p['Execution Time'] * 100) / 100, largeSeqScans: scans(p.Plan), jit: false, blocks: blocks(p.Plan) });
    expect(scans(p.Plan), why).toEqual([]);
    expect(why).toContain('audit_chain_pkey');
    expect(blocks(p.Plan), why).toBeLessThan(BLOCK_BUDGET);
    expect(p['Execution Time'], why).toBeLessThan(50);
  });
  /* The security log (ADR 0019): 120,000 events over three months, as the hot paths read them. The reader's day range
     reads one month's partition only (pruning), a person's activity and the shred job's candidates stay on their
     partial indexes, and detection's 5-minute window reads only that window. Run as the owner: no request role can
     read the table, so these are the definer functions' own queries. */
  it('security log at 120,000 events: partition pruning and indexes, no large sequential scan', async () => {
    await owner.query(`INSERT INTO app.security_events (occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent)
      SELECT t, (ARRAY['SIGN_IN','SIGN_IN_FAILED','UNAUTHENTICATED','RATE_LIMITED'])[1 + g % 4], 'r' || g, '/v1/feed', 401,
        CASE WHEN g % 3 = 0 THEN NULL ELSE sha256(int4send(g % 5000)) END, (t AT TIME ZONE 'UTC')::date, '\x0102', '\x0304'
      FROM generate_series(1, 120000) g, LATERAL (SELECT date_trunc('month', now()) - interval '1 month' + (g % 2400) * interval '1 hour' + (g % 3600) * interval '1 second' AS t) x;
      ANALYZE app.security_events;`);
    const q: [string, string, unknown[], string[]][] = [
      ['security log: reader, one day', `SELECT occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent FROM app.security_events e
        WHERE e.occurred_at >= date_trunc('month', now()) + interval '3 days' AND e.occurred_at < date_trunc('month', now()) + interval '4 days' ORDER BY e.occurred_at`, [], []],
      ['security log: my activity', 'SELECT occurred_at, event_type, route FROM app.security_events e WHERE e.subject = sha256(int4send(42)) ORDER BY e.occurred_at DESC LIMIT 50', [], []],
      /* The shred job's own query (migration 0012, app.run_job). It runs daily, so its cut leaves about a day or
         a few of still-sealed rows below it, not most of a month: the cut sits 3 days into the seeded data (3,600 of
         120,000 rows). A cut of now() - 20 days made the test depend on the calendar: from about the 10th of a month
         most of last month's partition fell below it, and a sequential scan is then the right plan (2026-12-12). */
      ['security log: shred candidates', `SELECT tableoid, ctid FROM app.security_events WHERE key_day < (date_trunc('month', now()) - interval '1 month' + interval '3 days')::date AND (sealed_ip IS NOT NULL OR sealed_agent IS NOT NULL) LIMIT 10000`, [], []],
      ['security log: detection window', `SELECT e.event_type, e.subject, count(*) FROM app.security_events e WHERE e.occurred_at >= now() - interval '5 minutes' AND e.occurred_at < now() GROUP BY 1, 2`, [], []],
    ];
    for (const [name, sql] of q) {
      const p = (await owner.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`)).rows[0]['QUERY PLAN'][0] as { Plan: Node; 'Execution Time': number };
      const why = `${name}: ${JSON.stringify(p).slice(0, 4000)}`;
      measured.push({ query: name, ms: Math.round(p['Execution Time'] * 100) / 100, largeSeqScans: scans(p.Plan), jit: false, blocks: blocks(p.Plan) });
      expect(scans(p.Plan), why).toEqual([]);
      expect(p['Execution Time'], why).toBeLessThan(name.includes('shred') ? 200 : 50);
      if (!name.includes('shred')) expect(blocks(p.Plan), why).toBeLessThan(BLOCK_BUDGET);
      if (name.includes('reader') || name.includes('detection')) {
        const rels = JSON.stringify(p.Plan).match(/"Relation Name":"security_events[^"]*"/g) ?? [];
        expect(new Set(rels).size, `${name} reads one partition: ${[...new Set(rels)]}`).toBeLessThanOrEqual(1);
      }
    }
  }, 30_000); // 120,000 rows through their triggers and indexes: 5 s, the default, was too little on a busy Mac
  /* Slice 6 review, nit n4: one security-log write's cost, as the server's role makes it, on a table of 120,000 events
     (the test above). 0015 read pg_catalog.pg_settings on every write (0.89 ms a call, measured 2026-12-13); 0016
     reads current_setting(). Measured over 500 writes in one transaction, each a statement of its own as the server's
     autocommitted calls are, so a per-call cost that grows shows here and in the plans report. */
  it('one security-log write costs well under a millisecond (nit n4, migration 0016)', async () => {
    const c = await api.connect();
    try {
      await c.query('BEGIN');
      const n = 500, started = performance.now();
      for (let i = 0; i < n; i++) await c.query("SELECT app.security_record('SSRF_BLOCKED',$1,NULL,400,NULL,NULL,NULL,NULL)", [`n4-${i}`]);
      const perCall = (performance.now() - started) / n;
      // The median of five, so one scheduling hiccup on a loaded CI machine is not read as the write's cost.
      const times: number[] = [];
      for (let i = 0; i < 5; i++) times.push((await c.query(`EXPLAIN (ANALYZE, FORMAT JSON) SELECT app.security_record('SSRF_BLOCKED','n4-x',NULL,400,NULL,NULL,NULL,NULL)`)).rows[0]['QUERY PLAN'][0]['Execution Time'] as number);
      const inDb = times.sort((x, y) => x - y)[2]!;
      measured.push({ query: 'security log: one write (app.security_record)', ms: Math.round(inDb * 1000) / 1000, largeSeqScans: [], jit: false, blocks: 0 });
      // The database's own time for one write, and the round trip from here with it: 0015's settings read alone was 0.89 ms.
      expect(inDb, `one write took ${inDb} ms in the database`).toBeLessThan(0.5);
      expect(perCall, `500 writes took ${perCall.toFixed(3)} ms each, round trip included`).toBeLessThan(5);
    } finally { await c.query('ROLLBACK'); c.release(); }
  });
  it('the gate itself catches a sequential scan', async () => {
    const p = await plan("SELECT count(*) FROM app.cultural_entities WHERE canonical_url LIKE '%9%'");
    expect(scans(p.Plan)).toEqual(['cultural_entities:2000']);
  });
});
