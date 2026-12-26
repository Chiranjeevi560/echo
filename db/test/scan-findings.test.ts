/* The confirmed candidates of the Claude Security scan of 2026-12-13 that live in the database (migration 0017). Each test
   was seen to fail on the code before the fix; the verdicts are in docs/reviews/claude-security-triage.md. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { memoryPush } from '../../apps/api/src/infrastructure/adapters/memory/index.ts';
import { deliverOutbox, runOneJob } from '../../apps/api/src/infrastructure/adapters/postgres/worker.ts';
import type { PushMessage, PushResult } from '../../apps/api/src/application/ports.ts';
import { startPg, untilBlocked } from './pg.ts';

let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool, reader: pg.Pool, n = 0;
beforeAll(async () => {
  db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api');
  await owner.query('CREATE ROLE sec_ravi LOGIN INHERIT NOSUPERUSER NOBYPASSRLS IN ROLE echo_security_reader');
  await owner.query('CREATE ROLE sec_mira LOGIN INHERIT NOSUPERUSER NOBYPASSRLS IN ROLE echo_security_reader');
  reader = db.pool('sec_ravi');
}, 60_000);
afterAll(async () => { await owner?.end(); await api?.end(); await reader?.end(); db?.stop(); });

const mk = async () => {
  const handle = `sf_${++n}`, id = Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [handle])).rows[0].id);
  await asUser(api, id, (c) => c.query("SELECT app.set_privacy('{\"taste\":true}',false)"));
  return { id, handle };
};
const add = (u: number, handle: string) => asUser(api, u, (c) => c.query('SELECT app.add_to_circle($1)', [handle]));
const entity = async (u: number, slug: string) => Number((await asUser(api, u, (c) => c.query("SELECT app.upsert_entity('MUSIC',$1,'https://x.example/a') id", [slug]))).rows[0].id);

describe('1 and 8: retention of the security log runs on the real clock', () => {
  it('a caller that sets app.now cannot destroy the log or its keys', async () => {
    await api.query("SELECT app.security_day_key($1)", [Buffer.alloc(40, 1)]);
    await api.query("SELECT app.security_record('SIGN_IN','keep-1','/v1/x',200,NULL,NULL,NULL,NULL)");
    const c = await api.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.now', '2100-01-01T00:00:00Z', true)");
      await c.query("SELECT app.run_job('SHRED_SECURITY_KEYS'), app.run_job('PURGE_SECURITY_EVENTS')");
      await c.query('COMMIT');
    } finally { c.release(); }
    expect((await owner.query('SELECT count(*)::int n FROM app.security_log_keys WHERE wrapped_key IS NOT NULL')).rows[0].n).toBe(1);
    expect((await owner.query("SELECT count(*)::int n FROM app.security_events WHERE request_id = 'keep-1'")).rows[0].n).toBe(1);
  });
  it('no request role may run the two steps with a time of its own', async () => {
    for (const f of ['shred_security_keys', 'purge_security_events']) await expect(api.query(`SELECT app.${f}('2100-01-01', 10)`)).rejects.toThrow(/permission denied/);
  });
});

describe('4 and 13: no request scans a table a signed-out client can fill', () => {
  it('starting a sign-in and counting a request leave expired rows to the jobs', async () => {
    await owner.query("INSERT INTO app.auth_flows VALUES ('\\x01', 'LOGIN', '{}', now() - interval '1 hour')");
    await owner.query("INSERT INTO app.rate_windows VALUES ('old', 1, 1, 60)");
    await api.query("SELECT app.put_flow('\\x02','LOGIN','{}')");
    await api.query("SELECT count(app.rate_hit('hot', 1000000, 60)) FROM generate_series(1, 3000)");
    expect((await owner.query("SELECT (SELECT count(*)::int FROM app.auth_flows WHERE flow_hash = '\\x01') f, (SELECT count(*)::int FROM app.rate_windows WHERE key = 'old') r")).rows[0]).toEqual({ f: 1, r: 1 });
    await api.query("SELECT app.run_job('PURGE_FLOWS'), app.run_job('PURGE_RATE')");
    expect((await owner.query("SELECT (SELECT count(*)::int FROM app.auth_flows WHERE flow_hash = '\\x01') f, (SELECT count(*)::int FROM app.rate_windows WHERE key = 'old') r")).rows[0]).toEqual({ f: 0, r: 0 });
  });
  it('both jobs find expired rows through an index, at 100,000 live rows', async () => {
    const c = await owner.connect();
    try {
      await c.query('BEGIN');
      await c.query("INSERT INTO app.rate_windows SELECT 'r' || i, floor(extract(epoch FROM now()) / 3600), 1, 3600 FROM generate_series(1, 100000) i");
      await c.query("INSERT INTO app.auth_flows SELECT sha256(i::text::bytea), 'LOGIN', '{}', now() + interval '5 minutes' FROM generate_series(1, 100000) i");
      await c.query('ANALYZE app.rate_windows; ANALYZE app.auth_flows');
      for (const q of ['SELECT ctid FROM app.rate_windows WHERE (win + 2) * secs < floor(extract(epoch FROM now()))::bigint LIMIT 10000', 'SELECT flow_hash FROM app.auth_flows WHERE expires_at < now() LIMIT 10000']) {
        const plan = (await c.query(`EXPLAIN (ANALYZE, BUFFERS) ${q}`)).rows.map((r) => Object.values(r)[0]).join('\n');
        expect(plan).toMatch(/Index/); expect(plan).not.toMatch(/Seq Scan/);
      }
    } finally { await c.query('ROLLBACK'); c.release(); }
  });
  it('a /48 at its limit is refused before its client gets a row; one /64 over its own limit does not use up the /48', async () => {
    const hit = async (k: string, own = 2, wide = 5) => (await api.query('SELECT app.rate_hit_wide($1,$2,$3,$4,3600) r', [k, own, 'w:a', wide])).rows[0].r as string;
    expect([await hit('n1'), await hit('n1'), await hit('n1'), await hit('n1'), await hit('n1')]).toEqual(['OK', 'OK', 'OWN', 'OWN', 'OWN']);
    expect([await hit('n2'), await hit('n3'), await hit('n4'), await hit('n5')]).toEqual(['OK', 'OK', 'OK', 'WIDE']);
    expect((await owner.query("SELECT count(*)::int n FROM app.rate_windows WHERE key = 'n5'")).rows[0].n).toBe(0);
  });
});

describe('15: a backoff that cannot overflow', () => {
  it('a row or a job that has failed many times is still put off, by an hour', async () => {
    const a = await mk(), id = (await owner.query("INSERT INTO app.outbox_events (topic, user_id, payload, attempts) VALUES ('CARD_PUBLISHED', $1, '{}', 22) RETURNING outbox_id", [a.id])).rows[0].outbox_id;
    await owner.query('ALTER TABLE app.outbox_events DISABLE TRIGGER ALL');
    await api.query("SELECT app.outbox_retry($1, 'x')", [id]);
    await owner.query("UPDATE app.jobs SET failures = 2000 WHERE name = 'PURGE_FLOWS'");
    await api.query("SELECT app.job_failed('PURGE_FLOWS', 'x')");
    const r = (await owner.query("SELECT available_at - now() BETWEEN interval '50 minutes' AND interval '61 minutes' ok FROM app.outbox_events WHERE outbox_id = $1 UNION ALL SELECT next_run - now() BETWEEN interval '50 minutes' AND interval '61 minutes' FROM app.jobs WHERE name = 'PURGE_FLOWS'", [id])).rows;
    expect(r).toEqual([{ ok: true }, { ok: true }]);
    await owner.query("UPDATE app.outbox_events SET attempts = 5000 WHERE outbox_id = $1", [id]);
    await api.query("SELECT app.outbox_retry($1, 'x')", [id]); // out of range before 0017
    await owner.query('ALTER TABLE app.outbox_events ENABLE TRIGGER ALL');
  });
});

describe('21 and 46: one phone that fails does not repeat everyone else\'s push', () => {
  const token = (s: string) => `ExponentPushToken[${s.padEnd(12, 'x')}]`;
  const phone = async (u: number, t: string) => {
    const sid = Number((await owner.query("INSERT INTO app.sessions (token_hash, user_id, expires_at, kind) VALUES (sha256(gen_random_uuid()::text::bytea), $1, now() + interval '1 day', 'MOBILE') RETURNING session_id", [u])).rows[0].session_id);
    await asUser(api, u, (c) => c.query("SELECT app.register_push_token($1,'ios',$2)", [t, sid]));
  };
  const card = async (u: number) => {
    const e = await entity(u, `push/${u}`);
    return Number((await owner.query("INSERT INTO app.outbox_events (topic, user_id, payload) VALUES ('CARD_PUBLISHED', $1, jsonb_build_object('card_id', 1, 'entity_id', $2::bigint)) RETURNING outbox_id", [u, e])).rows[0].outbox_id);
  };
  const due = (id: number) => owner.query('UPDATE app.outbox_events SET available_at = now() WHERE outbox_id = $1', [id]);
  it('retries only the phone that failed, and gives up after a day', async () => {
    await owner.query('UPDATE app.outbox_events SET delivered_at = now() WHERE delivered_at IS NULL');
    const a = await mk(), b = await mk(), c = await mk();
    await add(a.id, b.handle); await add(a.id, c.handle);
    await phone(b.id, token('good')); await phone(c.id, token('bad'));
    const id = await card(a.id), got: string[] = [];
    const port = { async send(ms: readonly PushMessage[]): Promise<PushResult[]> { return ms.map((m) => { got.push(m.token); return m.token === token('bad') ? { ok: false, reason: 'FAILED' } : { ok: true }; }); } };
    expect(await deliverOutbox(api, port)).toBe(0);
    await due(id); await deliverOutbox(api, port);
    expect(got.filter((t) => t === token('good'))).toHaveLength(1);
    expect(got.filter((t) => t === token('bad'))).toHaveLength(2);
    for (let i = 0; i < 40; i++) { await due(id); if (!(await owner.query('SELECT 1 FROM app.outbox_events WHERE outbox_id = $1 AND delivered_at IS NULL', [id])).rowCount) break; await deliverOutbox(api, port); }
    const r = (await owner.query('SELECT attempts, delivered_at IS NOT NULL closed, last_error FROM app.outbox_events WHERE outbox_id = $1', [id])).rows[0];
    expect(r).toEqual({ attempts: 24, closed: true, last_error: 'push failed for some recipients' });
  });
  it('a push refused for what it is closes its event in one pass, says so without the token, and keeps the phone; a phone that is gone is dropped (S7-L3)', async () => {
    await owner.query('UPDATE app.outbox_events SET delivered_at = now() WHERE delivered_at IS NULL');
    const a = await mk(), b = await mk(), c = await mk(), lines: object[] = [], tally = { answered: 0, refused: 0 };
    await add(a.id, b.handle); await add(a.id, c.handle); await phone(b.id, token('toobig')); await phone(c.id, token('gonephone'));
    const id = await card(a.id);
    const port = { async send(ms: readonly PushMessage[]): Promise<PushResult[]> { return ms.map((m) => ({ ok: false, reason: m.token === token('toobig') ? 'REFUSED' : 'INVALID_TOKEN' })); } };
    expect(await deliverOutbox(api, port, { info: () => undefined, error: (o) => { lines.push(o); } }, undefined, tally)).toBe(1);
    expect((await owner.query('SELECT attempts, delivered_at IS NOT NULL closed, last_error FROM app.outbox_events WHERE outbox_id = $1', [id])).rows[0]).toEqual({ attempts: 1, closed: true, last_error: 'refused by the push service: 1 of 2' });
    expect([lines, tally]).toEqual([[{ outbox: String(id), topic: 'CARD_PUBLISHED', refused: 1, of: 2 }], { answered: 2, refused: 1 }]);
    expect((await owner.query('SELECT token FROM app.push_tokens WHERE user_id = ANY ($1::bigint[])', [[b.id, c.id]])).rows).toEqual([{ token: token('toobig') }]);
  });
  it('11: one run drains the whole queue, several events at a time', async () => {
    await owner.query('UPDATE app.outbox_events SET delivered_at = now() WHERE delivered_at IS NULL');
    const a = await mk(), b = await mk();
    await add(a.id, b.handle); await phone(b.id, token('many'));
    for (let i = 0; i < 120; i++) await card(a.id);
    let now = 0, most = 0;
    const base = memoryPush(), port = { async send(ms: readonly PushMessage[]) { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return base.send(ms); } };
    expect(await deliverOutbox(api, port)).toBe(120);
    expect(most).toBeGreaterThan(1);
    expect(base.sent).toHaveLength(120);
  });
});

describe('30: the shared catalogue forgets what nothing refers to', () => {
  it('an entry goes a day after its last reference does, and one in use stays', async () => {
    const a = await mk(), b = await mk();
    const kept = await entity(a.id, 'gc/kept'), gone = await entity(b.id, 'gc/gone'), fresh = await entity(b.id, 'gc/fresh');
    const save = (u: number, e: number) => asUser(api, u, (c) => c.query("INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at) VALUES ($1,$2,'LOGGED','t',1,false,'APP',app.clock())", [u, e]));
    await save(a.id, kept); await save(b.id, gone);
    await owner.query("UPDATE app.cultural_entities SET created_at = now() - interval '2 days' WHERE entity_id = ANY ($1::bigint[])", [[kept, gone]]);
    await api.query("SELECT app.run_job('PURGE_ENTITIES')");
    const left = async () => (await owner.query('SELECT entity_id::text e FROM app.cultural_entities WHERE entity_id = ANY ($1::bigint[])', [[kept, gone, fresh]])).rows.map((r) => Number(r.e)).sort((x, y) => x - y);
    expect(await left()).toEqual([kept, gone, fresh].sort((x, y) => x - y));
    await asUser(api, b.id, (c) => c.query('SELECT app.delete_me()'));
    await api.query("SELECT app.run_job('PURGE_ENTITIES')");
    expect(await left()).toEqual([kept, fresh].sort((x, y) => x - y));
  });
  it('walks a catalogue bigger than one page, then starts again', async () => {
    await owner.query("INSERT INTO app.cultural_entities (domain, slug, canonical_url, created_at) SELECT 'MUSIC', 'page/' || i, 'https://x.example/p', now() - interval '2 days' FROM generate_series(1, 4500) i");
    const left = async () => (await owner.query("SELECT count(*)::int n FROM app.cultural_entities WHERE slug LIKE 'page/%'")).rows[0].n as number, cursor = async () => Number((await owner.query("SELECT cursor FROM app.jobs WHERE name = 'PURGE_ENTITIES'")).rows[0].cursor);
    await owner.query("UPDATE app.jobs SET cursor = 0 WHERE name = 'PURGE_ENTITIES'");
    await owner.query("UPDATE app.jobs SET next_run = now() + interval '1 day' WHERE name <> 'PURGE_ENTITIES'");
    await owner.query("UPDATE app.jobs SET next_run = now() WHERE name = 'PURGE_ENTITIES'");
    // While a page is mostly deletions the job is due again at once (S7-L5); after the last page it waits its minute.
    const ran: (string | null)[] = [];
    for (let i = 0; i < 4; i++) ran.push(await runOneJob(api));
    expect([ran, await left(), await cursor()]).toEqual([['PURGE_ENTITIES', 'PURGE_ENTITIES', 'PURGE_ENTITIES', null], 0, 0]);
    // It starts again: an entry behind where it had got to goes in the next round.
    await owner.query("INSERT INTO app.cultural_entities (entity_id, domain, slug, canonical_url, created_at) OVERRIDING SYSTEM VALUE VALUES (1, 'MUSIC', 'page/first', 'https://x.example/p', now() - interval '2 days')");
    await api.query("SELECT app.run_job('PURGE_ENTITIES')");
    expect(await left()).toBe(0);
  });
  it('a first page with nothing to delete does not hold the walk there: the next run goes on from its end', async () => {
    const old = async () => (await owner.query("SELECT 1 FROM app.cultural_entities WHERE slug = 'walk/old'")).rowCount;
    await owner.query(`INSERT INTO app.cultural_entities (entity_id, domain, slug, canonical_url, created_at) OVERRIDING SYSTEM VALUE
      SELECT i, 'MUSIC', CASE i WHEN 2001 THEN 'walk/old' ELSE 'walk/' || i END, 'https://x.example/w', now() - CASE i WHEN 2001 THEN interval '2 days' ELSE interval '0' END FROM generate_series(1, 2001) i`);
    await owner.query("UPDATE app.jobs SET cursor = 0 WHERE name = 'PURGE_ENTITIES'");
    await api.query("SELECT app.run_job('PURGE_ENTITIES')"); // 2,000 entries made today: all stay
    expect(await old()).toBe(1);
    await api.query("SELECT app.run_job('PURGE_ENTITIES')");
    expect(await old()).toBe(0);
    await owner.query("DELETE FROM app.cultural_entities WHERE slug LIKE 'walk/%'");
  });
  it('an entry that anything at all refers to stays, and every such reference is found through an index', async () => {
    const a = await mk(), e: number[] = [], REFS = ["INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at) VALUES ($1,$2,'LOGGED','t',1,false,'APP',now())",
      "INSERT INTO app.draft_inbox (user_id, entity_id, draft_day, slot, anomaly_type, anomaly_score, proof, title, explanation) VALUES ($1,$2,current_date + 2,1,'HABIT_BREAK',1,'LOGGED','t','{}')",
      'INSERT INTO app.draft_seen (user_id, draft_day, entity_id) VALUES ($1,current_date,$2)',
      "INSERT INTO app.published_cards (user_id, entity_id, publish_day, title, proof, anomaly_type, anomaly_score, explanation, theme) VALUES ($1,$2,current_date,'t','LOGGED','HABIT_BREAK',1,'{}','rings')",
      "INSERT INTO app.thread_messages (entity_id, user_id, body) VALUES ($2,$1,'hi')",
      "INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, entity_id, sensitive, ads_eligible, occurred_at) VALUES ($1,gen_random_uuid(),'TAP','feed','APP',$2,false,false,now())"];
    await owner.query('INSERT INTO app.publish_days VALUES ($1, current_date)', [a.id]);
    for (const [i, sql] of REFS.entries()) { e.push(await entity(a.id, `ref/${i}`)); await owner.query(sql, [a.id, e[i]]); }
    await owner.query("UPDATE app.cultural_entities SET created_at = now() - interval '2 days' WHERE entity_id = ANY ($1::bigint[])", [e]);
    await owner.query("UPDATE app.jobs SET cursor = 0 WHERE name = 'PURGE_ENTITIES'");
    await api.query("SELECT app.run_job('PURGE_ENTITIES')"); // and it does not fail on a foreign key
    expect((await owner.query('SELECT count(*)::int n FROM app.cultural_entities WHERE entity_id = ANY ($1::bigint[])', [e])).rows[0].n).toBe(REFS.length);
    const keys = (await owner.query(`SELECT c.conrelid::regclass::text t, EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indisvalid AND i.indkey[0] = c.conkey[1]) indexed
      FROM pg_constraint c WHERE c.contype = 'f' AND c.confrelid = 'app.cultural_entities'::regclass AND c.conparentid = 0 ORDER BY 1`)).rows as { t: string; indexed: boolean }[];
    expect(keys.length).toBe(REFS.length); // a new reference must join app.entity_used, and this list
    expect(keys.filter((k) => !k.indexed)).toEqual([]);
  });
  it('a capture saved while the job is judging its entry keeps it, and the job does not fail', async () => {
    const a = await mk(), e = await entity(a.id, 'gc/judged');
    await owner.query("UPDATE app.cultural_entities SET created_at = now() - interval '2 days' WHERE entity_id = $1", [e]);
    await owner.query("UPDATE app.jobs SET cursor = 0 WHERE name = 'PURGE_ENTITIES'");
    const hold = await owner.connect();
    try {
      // The job has read the captures and found none; it waits on the next table, inside its first statement.
      await hold.query('BEGIN'); await hold.query('LOCK TABLE app.thread_messages IN ACCESS EXCLUSIVE MODE');
      const job = api.query("SELECT app.run_job('PURGE_ENTITIES')").then(() => 'ran', (x: Error) => x.message);
      await untilBlocked(owner);
      await asUser(api, a.id, (c) => c.query("INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at) VALUES ($1,app.upsert_entity('MUSIC','gc/judged','https://x.example/a'),'LOGGED','t',1,false,'APP',app.clock())", [a.id]));
      await hold.query('ROLLBACK');
      expect(await job).toBe('ran');
    } finally { hold.release(); }
    expect((await owner.query('SELECT 1 FROM app.cultural_entities WHERE entity_id = $1', [e])).rowCount).toBe(1);
  });
  it('a capture made while the job runs keeps its entry, and an entry deleted meanwhile is made again', async () => {
    const a = await mk(), e = await entity(a.id, 'gc/race');
    await owner.query("UPDATE app.cultural_entities SET created_at = now() - interval '2 days' WHERE entity_id = $1", [e]);
    await owner.query("UPDATE app.jobs SET cursor = 0 WHERE name = 'PURGE_ENTITIES'");
    // The capture holds the entry; the job passes over it.
    const c = await api.connect();
    try {
      await c.query('BEGIN'); await c.query("SELECT set_config('app.current_user_id', $1, true)", [String(a.id)]); await c.query('SET LOCAL ROLE echo_authenticated');
      const got = Number((await c.query("SELECT app.upsert_entity('MUSIC','gc/race','https://x.example/a') id")).rows[0].id);
      expect(got).toBe(e);
      await api.query("SELECT app.run_job('PURGE_ENTITIES')");
      await c.query("INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at) VALUES ($1,$2,'LOGGED','t',1,false,'APP',app.clock())", [a.id, got]);
      await c.query('COMMIT');
    } finally { c.release(); }
    // The job holds the entry, deleted but not committed; the capture waits, then makes a new one.
    const f = await entity(a.id, 'gc/race2'), g = await owner.connect();
    try {
      await g.query('BEGIN'); await g.query('DELETE FROM app.cultural_entities WHERE entity_id = $1', [f]);
      const again = entity(a.id, 'gc/race2');
      await untilBlocked(owner);
      await g.query('COMMIT');
      const id = await again;
      expect(id).not.toBe(f);
      expect((await owner.query("SELECT entity_id::text e FROM app.cultural_entities WHERE slug = 'gc/race2'")).rows).toEqual([{ e: String(id) }]);
    } finally { g.release(); }
  });
  it('ids are random, so they do not count the catalogue or say which entry is older', async () => {
    const a = await mk(), ids = [];
    for (let i = 0; i < 12; i++) ids.push(await entity(a.id, `rnd/${i}`));
    expect(ids).not.toEqual([...ids].sort((x, y) => x - y));
    for (const id of ids) expect(Number.isSafeInteger(id) && id > 0).toBe(true);
  });
});

describe('37 and 38: no read of the security log without a committed audit entry', () => {
  const audits = async () => Number((await owner.query("SELECT count(*)::int n FROM app.audit_chain WHERE stream = 'SECURITY_LOG'")).rows[0].n);
  it('a reader that opens and reads in one transaction, to roll its trace back, gets nothing', async () => {
    const before = await audits();
    for (const [open, read] of [["app.security_events_open(now() - interval '1 hour', now() + interval '1 minute', 'a read to roll back')", 'app.security_events_read'], ["app.security_keys_open(ARRAY[current_date], 'a read to roll back')", 'app.security_keys']] as const) {
      const c = await reader.connect();
      try {
        await c.query('BEGIN');
        const t = (await c.query(`SELECT ${open} t`)).rows[0].t as string;
        await c.query('SAVEPOINT s');
        await expect(c.query(`SELECT * FROM ${read}($1)`, [t])).rejects.toThrow(/TICKET_NOT_COMMITTED/);
        await c.query('ROLLBACK');
        await expect(c.query(`SELECT * FROM ${read}($1)`, [t])).rejects.toThrow(/NO_TICKET/);
      } finally { c.release(); }
    }
    expect(await audits()).toBe(before);
  });
  it('a ticket is its reader\'s own, of one kind, for an hour', async () => {
    const t = (await reader.query("SELECT app.security_events_open(now() - interval '1 hour', now() + interval '1 minute', 'investigating incident 9') t")).rows[0].t as string;
    expect((await reader.query('SELECT * FROM app.security_events_read($1)', [t])).rowCount).toBeGreaterThan(0);
    await expect(reader.query('SELECT * FROM app.security_keys($1)', [t])).rejects.toThrow(/NO_TICKET/);
    const other = db.pool('sec_mira');
    try { await expect(other.query('SELECT * FROM app.security_events_read($1)', [t])).rejects.toThrow(/NO_TICKET/); } finally { await other.end(); }
    await owner.query("UPDATE app.security_reads SET opened_at = opened_at - interval '61 minutes' WHERE ticket = $1", [t]);
    await expect(reader.query('SELECT * FROM app.security_events_read($1)', [t])).rejects.toThrow(/NO_TICKET/);
    await owner.query("UPDATE app.security_reads SET opened_at = opened_at - interval '1 day' WHERE ticket = $1", [t]);
    await api.query("SELECT app.run_job('PURGE_SECURITY_EVENTS')");
    expect((await owner.query('SELECT 1 FROM app.security_reads WHERE ticket = $1', [t])).rowCount).toBe(0);
    for (const q of ['SELECT * FROM app.security_reads', "SELECT app.security_read_ticket(gen_random_uuid(), 'EVENTS')"]) await expect(reader.query(q)).rejects.toThrow(/permission denied/);
  });
});

describe('22 and 23', () => {
  it('a session is as fresh as the sign-in behind it, and never fresher than now', async () => {
    const a = await mk(), fresh = async (h: string, at: Date | null) => {
      await api.query(at ? "SELECT app.create_session($1,$2,'WEB',$3)" : "SELECT app.create_session($1,$2,'WEB')", at ? [a.id, Buffer.from(h), at] : [a.id, Buffer.from(h)]);
      return (await api.query('SELECT fresh FROM app.find_session($1)', [Buffer.from(h)])).rows[0].fresh as boolean;
    };
    expect([await fresh('s-now', null), await fresh('s-old', new Date(Date.now() - 600_000))]).toEqual([true, false]);
    await fresh('s-future', new Date(Date.now() + 86_400_000));
    expect((await owner.query("SELECT auth_at <= now() ok FROM app.sessions WHERE token_hash = $1", [Buffer.from('s-future')])).rows[0].ok).toBe(true);
  });
  it('a full circle answers the same for a person, a blocker and nobody', async () => {
    const a = await mk(), blocker = await mk(), other = await mk();
    await add(blocker.id, a.handle);
    await asUser(api, blocker.id, (c) => c.query('SELECT app.block_user($1)', [a.id]));
    await owner.query("INSERT INTO app.inner_circle SELECT $1, app.create_user('full_' || i, 'IN', 'Asia/Kolkata', true, 1) FROM generate_series(1, 25) i", [a.id]);
    for (const h of [blocker.handle, other.handle, 'no_such_one']) await expect(add(a.id, h)).rejects.toMatchObject({ code: 'EC005' });
  });
});

describe('30 and 45: the day a person may store in', () => {
  it('is the caller\'s own, for a known kind and a cost of at least one, and closed to signed-out callers', async () => {
    const [a, b] = [(await mk()).id, (await mk()).id];
    const spend = (u: number, what: string, cost: number) => asUser(api, u, async (c) => (await c.query('SELECT app.spend_day($1, 10, $2) ok', [what, cost])).rows[0].ok as boolean);
    expect([await spend(a, 'captures', 10), await spend(a, 'captures', 1), await spend(b, 'captures', 1)]).toEqual([true, false, true]);
    for (const [what, cost] of [['captures', 0], ['captures', -5], ['sign_in', 1]] as const) await expect(spend(a, what, cost)).rejects.toThrow('spend');
    await expect(api.query("SELECT app.spend_day('captures', 10, 1)")).rejects.toThrow(/permission denied/);
    await expect(asUser(api, a, (c) => c.query("SELECT app.rate_hit('day:captures:u1', 10, 86400, 1)"))).rejects.toThrow(/permission denied/);
  });
});
describe('36 (a false alarm): an add and a block of the same two people take turns', () => {
  it('whichever commits first, the blocked person is in no circle of the blocker', async () => {
    for (const addFirst of [true, false]) {
      const a = await mk(), b = await mk();
      await add(a.id, b.handle); // so that A may block B
      const c = await api.connect(), act = async (who: number, sql: string, p: unknown) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.current_user_id', $1, true)", [String(who)]); await c.query('SET LOCAL ROLE echo_authenticated'); await c.query(sql, [p]); };
      try {
        const second = addFirst
          ? (await act(b.id, 'SELECT app.add_to_circle($1)', a.handle), asUser(api, a.id, (x) => x.query('SELECT app.block_user($1)', [b.id])))
          : (await act(a.id, 'SELECT app.block_user($1)', b.id), add(b.id, a.handle));
        const settled = Promise.allSettled([second]);
        await untilBlocked(owner);
        await c.query('COMMIT');
        expect((await settled)[0]!.status).toBe(addFirst ? 'fulfilled' : 'rejected');
      } finally { c.release(); }
      expect((await owner.query('SELECT 1 FROM app.inner_circle WHERE (owner_id, member_id) IN (($1,$2),($2,$1))', [a.id, b.id])).rowCount).toBe(0);
    }
  });
});
