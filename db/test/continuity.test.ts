import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import type pg from 'pg';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { reporting, writeReport } from '../../scripts/report.ts';
import { startPg } from './pg.ts';

/* Continuity gate (CLAUDE.md, gate 1), read from the live catalog: every table that holds a person's data must have
   row-level security forced, appear in app.export_me(), go away when the person is deleted (a cascading or nulling
   foreign key to app.users), have a retention rule, and be named by the isolation and erasure suite (rls.test.ts).
   A table counts as a person's if it is app.users, points at it, or has a user_id or actor_id column, or a subject column
   (a keyed hash that stands for a person, as in the security log of ADR 0019).

   Review finding 14: that rule misses tables that hold a person's id inside a value (rate_windows keys such as
   "write:u42") or sign-in ceremony state (auth_flows). So every table in the schema must now be classified: found by
   the rule above, or listed below as held briefly (with conditions checked here) or as holding no one's data. A new
   table that is none of these fails the gate until someone decides which it is. */

// Tables kept for the life of the account by design (removed by deletion, not by age). Each needs a reason.
const ACCOUNT_LIFETIME: Record<string, string> = {
  users: 'the account itself', audit_chain: 'tamper-evident log of ids and flags', inner_circle: 'the person\'s circle', captures: 'the person\'s log, deletable item by item',
  user_anomaly_baselines: 'rolling statistics, overwritten in place', draft_seen: 'one row per entity, needed to avoid repeats',
  publish_days: 'one row per day, enforces one card a day', published_cards: 'the person\'s cards, deletable one by one',
  thread_messages: 'conversation history', devices: 'listed and unlinked by the person', identities: 'sign-in links',
  passkeys: 'sign-in keys, removable by the person', blocks: 'safety: must outlast any window', mutes: 'the person\'s choice',
  reports: 'moderation record; the reporter link is nulled on deletion', recovery_codes: 'replaced as a set when regenerated',
  moderators: 'a role', push_tokens: 'replaced when the device re-registers; removed when the push service rejects it',
  feature_flags: 'operator settings; the person link is nulled on deletion'
};

// Tables whose rows deliberately outlive the person. Each needs a reason a reviewer can check.
const KEPT_ON_DELETION: Record<string, string> = {
  audit_chain: 'tamper-evident chain of ids and flags, never content (0001); rewriting it would break the chain, and the bare id names no one once the account is gone',
  security_events: 'CERT-In security log (ADR 0019 decision 7): a legal duty keeps it (DPDP s. 8(7), GDPR Art. 17(3)(b)); linked only by a keyed hash, addresses shredded at 180 days, rows gone at 365',
};

// Hold a person's key or ceremony state for minutes. Checked: no role a person signs in as can read them, an
// age-based job deletes them, and the isolation suite names them.
const HELD_BRIEFLY: Record<string, string> = {
  security_reads: 'a security reader\'s ticket to read the log, good for an hour (0017); who read what is in the audit chain; aged out by PURGE_SECURITY_EVENTS after a day',
  rate_windows: 'rate-limit counters keyed by route and person id ("write:u42"); aged out by PURGE_RATE within two windows',
  auth_flows: 'sign-in ceremony state (challenges, nonces) for five minutes; aged out by PURGE_FLOWS',
  deleted_sessions: 'SHA-256 hashes of a deleted account\'s dead session tokens, nothing else, for 31 days so its phones can tell deletion from expiry (0009); aged out by PURGE_DELETED_SESSIONS',
};
// Hold nobody's data.
const NOT_PERSONAL: Record<string, string> = {
  cultural_entities: 'the shared catalogue of public works (songs, films, links); who saved one is in captures',
  jobs: 'the schedule of maintenance jobs',
  security_log_settings: 'the two retention periods of the security log, one row',
  security_log_keys: 'one wrapped data key per day; destroying it shreds that day\'s sealed fields (ADR 0019)',
  incidents: 'incident records: an Annexure I type, a title and times; who acted is in the audit chain',
  security_detection: 'the end of the last window the detection rules judged, one row',
};

let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool;
beforeAll(async () => { db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api'); }, 60_000);
afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });

type Row = { table: string; rls: boolean; exported: boolean; deletion: string; retention: string; tested: boolean };
// "Named by a test" means the isolation and erasure suite, not any mention anywhere (review finding 14).
const TESTS = readFileSync('db/test/rls.test.ts', 'utf8');
void readdirSync;

describe('every table holding a person\'s data is wired into the privacy controls', () => {
  let rows: Row[] = [];
  beforeAll(async () => {
    // Top-level tables (partitions inherit from their parent) that are app.users, point at it, or carry a person's id.
    const tables = (await owner.query(`
      SELECT c.oid, c.relname t, c.relrowsecurity AND c.relforcerowsecurity rls
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
        AND (c.relname = 'users' OR EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid = 'app.users'::regclass)
          OR EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname IN ('user_id', 'actor_id', 'subject') AND NOT a.attisdropped))
      ORDER BY 2`)).rows as { oid: number; t: string; rls: boolean }[];
    // Foreign keys between app tables: c = cascade, n = set null. A row goes with the person if a key cascades from
    // app.users, directly or through another table that does (published_cards goes with publish_days).
    const keys = (await owner.query(`SELECT k.conrelid::regclass::text src, k.confrelid::regclass::text dst, k.confdeltype::text del FROM pg_constraint k
      WHERE k.contype = 'f' AND k.connamespace = 'app'::regnamespace`)).rows as { src: string; dst: string; del: string }[];
    const gone = new Map<string, string>([['app.users', 'deleted by app.delete_me()']]);
    for (let changed = true; changed;) {
      changed = false;
      for (const k of keys) if (!gone.has(k.src) && gone.has(k.dst) && (k.del === 'c' || k.del === 'n')) {
        gone.set(k.src, k.del === 'n' ? 'set null' : k.dst === 'app.users' ? 'cascade' : `cascade through ${k.dst}`); changed = true;
      }
    }
    const u = Number((await api.query("SELECT app.create_user('cont_1','IN','Asia/Kolkata',true,1) id")).rows[0].id);
    const exported = Object.keys((await asUser(api, u, (c) => c.query('SELECT app.export_me() x'))).rows[0].x as object);
    // The two steps app.run_job hands the security log to are functions of their own (migration 0017).
    const jobs = (await owner.query("SELECT string_agg(prosrc, ' ') src FROM pg_proc WHERE proname IN ('run_job', 'shred_security_keys', 'purge_security_events') AND pronamespace = 'app'::regnamespace")).rows[0].src as string;
    rows = tables.map(({ t, rls }) => ({
      table: t, rls, exported: exported.includes(t),
      deletion: gone.get(`app.${t}`) ?? (KEPT_ON_DELETION[t] ? `kept: ${KEPT_ON_DELETION[t]}` : 'missing'),
      retention: new RegExp(`DELETE FROM app\\.${t}\\b`).test(jobs) ? 'age-based job' : ACCOUNT_LIFETIME[t] ? `account lifetime: ${ACCOUNT_LIFETIME[t]}` : 'missing',
      tested: new RegExp(`app\\.${t}\\b|'${t}'`).test(TESTS),
    }));
    const everyTable = (await owner.query(`SELECT c.relname t, has_table_privilege('echo_authenticated', c.oid, 'SELECT') readable FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT c.relispartition ORDER BY 1`)).rows as { t: string; readable: boolean }[];
    unclassified = everyTable.map((x) => x.t).filter((t) => !rows.some((r) => r.table === t) && !HELD_BRIEFLY[t] && !NOT_PERSONAL[t]);
    brief = Object.keys(HELD_BRIEFLY).map((t) => ({ table: t, readableByPeople: everyTable.find((x) => x.t === t)?.readable ?? true,
      agedOut: new RegExp(`DELETE FROM app\\.${t}\\b`).test(jobs), tested: new RegExp(`app\\.${t}\\b`).test(TESTS), reason: HELD_BRIEFLY[t]! }));
    if (reporting()) writeReport('continuity', { tables: rows, brief, unclassified, notPersonal: Object.keys(NOT_PERSONAL) });
  });
  let unclassified: string[] = [], brief: { table: string; readableByPeople: boolean; agedOut: boolean; tested: boolean }[] = [];
  it('every table in the schema is classified: a person table, held briefly, or holding no one\'s data', () => { expect(unclassified).toEqual([]); });
  it('tables held briefly are unreadable by people, aged out by a job, and named by the isolation suite', () => {
    expect(brief.filter((b) => b.readableByPeople || !b.agedOut || !b.tested).map((b) => b.table)).toEqual([]);
  });
  it('the brief and not-personal lists name only real tables that the person-table rule does not already find', async () => {
    const real = (await owner.query("SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace")).rows.map((r) => r.relname as string);
    for (const t of [...Object.keys(HELD_BRIEFLY), ...Object.keys(NOT_PERSONAL)]) { expect(real).toContain(t); expect(rows.map((r) => r.table)).not.toContain(t); }
  });

  it('finds the tables it should (sanity)', () => {
    expect(rows.map((r) => r.table)).toEqual(expect.arrayContaining(['users', 'captures', 'user_behavior_events', 'push_tokens', 'idempotency_keys', 'outbox_events']));
  });
  it('row-level security is forced on each', () => { expect(rows.filter((r) => !r.rls).map((r) => r.table)).toEqual([]); });
  it('each is in the export', () => { expect(rows.filter((r) => !r.exported).map((r) => r.table)).toEqual([]); });
  it('each goes away, or loses the person, when the person is deleted', () => { expect(rows.filter((r) => r.deletion === 'missing').map((r) => `${r.table}: ${r.deletion}`)).toEqual([]); });
  it('each has a retention rule: an age-based job or a stated reason to keep it for the account\'s life', () => {
    expect(rows.filter((r) => r.retention === 'missing').map((r) => r.table)).toEqual([]);
  });
  it('the exception lists name only real tables, so a renamed table cannot hide behind them', () => {
    expect([...Object.keys(ACCOUNT_LIFETIME), ...Object.keys(KEPT_ON_DELETION)].filter((t) => !rows.some((r) => r.table === t))).toEqual([]);
  });
  it('each is named by at least one other test', () => { expect(rows.filter((r) => !r.tested).map((r) => r.table)).toEqual([]); });
});
