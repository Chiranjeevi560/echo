import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { deliverOutbox, runOneJob } from '../../apps/api/src/infrastructure/adapters/postgres/worker.ts';
import { memoryPush } from '../../apps/api/src/infrastructure/adapters/memory/index.ts';
import { pgDatabase } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg, untilBlocked } from './pg.ts';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';

let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool;
let a: number, b: number, n = 0;
beforeAll(async () => { db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api'); }, 60_000);
afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });
const mk = async () => Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [`u_${++n}`])).rows[0].id);
const consent = (u: number) => asUser(api, u, (c) => c.query('SELECT app.set_privacy($1,false)', [{ ghost: false, taste: true }]));
const draft = (u: number, slug = 'x/1') => asUser(api, u, async (c) => {
  const e = (await c.query("SELECT app.upsert_entity('MUSIC',$1,'https://x') id", [slug])).rows[0].id;
  const r = (await c.query("SELECT app.create_draft($1,'OBSESSION_STREAK',3,'LOGGED','Husn','{}') id", [e])).rows[0].id;
  return r === null ? null : Number(r);
});
const publish = (u: number, d: number) => asUser(api, u, (c) => c.query("SELECT app.publish_draft($1,'hi','rings') id", [d]));
const handle = async (u: number) => (await owner.query('SELECT handle FROM app.users WHERE user_id=$1', [u])).rows[0].handle as string;
const add = async (u: number, who: number) => { const h = await handle(who); return asUser(api, u, (c) => c.query('SELECT app.add_to_circle($1)', [h])); };
const priv = (u: number, p: object, gpc = false) => asUser(api, u, (c) => c.query('SELECT app.set_privacy($1,$2)', [p, gpc]));
const row = async (u: number) => (await owner.query('SELECT * FROM app.users WHERE user_id=$1', [u])).rows[0];
const ev = (u: number, over: object = {}, source = 'APP') => asUser(api, u, async (c) => (await c.query("SELECT app.ingest_events($1,1,$2,'11111111-1111-4111-8111-111111111111','Mac','IN') n",
  [JSON.stringify([{ event_id: randomUUID(), type: 'TAP', surface: 'feed', sensitive: false, occurred_at: new Date(), ...over }]), source])).rows[0].n as number);
const events = async (u: number) => (await owner.query('SELECT * FROM app.user_behavior_events WHERE user_id=$1', [u])).rows;
beforeEach(async () => { a = await mk(); b = await mk(); await consent(a); await consent(b); });

describe('roles', () => {
  it('no Echo role can bypass RLS', async () => {
    const r = await owner.query("SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname LIKE 'echo_%' ORDER BY rolname");
    expect(r.rows.map((x) => x.rolname)).toEqual(['echo_api', 'echo_authenticated', 'echo_definer', 'echo_security_reader']);
    for (const x of r.rows) expect([x.rolsuper, x.rolbypassrls]).toEqual([false, false]);
  });
  it('security definer functions run as a dedicated owner: not a superuser, no login, no request role can act as it (SW-01)', async () => {
    const definers = await owner.query(`SELECT p.oid::regprocedure::text f, r.rolname, r.rolsuper, r.rolcanlogin FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE p.prosecdef AND n.nspname = 'app'`);
    expect(definers.rows.length).toBeGreaterThanOrEqual(58);
    expect(definers.rows.filter((x) => x.rolsuper || x.rolcanlogin || x.rolname !== 'echo_definer').map((x) => `${x.f} owned by ${x.rolname}`)).toEqual([]);
    // Every table belongs to that owner too (definer functions attach partitions), and the owner is held by FORCE RLS:
    // one policy for it alone, so no other role gains anything.
    const tables = await owner.query(`SELECT c.relname, pg_get_userbyid(c.relowner) own, (SELECT array_agg(p.polname::text) FROM pg_policy p
      WHERE p.polrelid = c.oid AND p.polroles = ARRAY['echo_definer'::regrole::oid]) pol FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT c.relispartition`);
    expect(tables.rows.filter((x) => x.own !== 'echo_definer' || String(x.pol) !== 'definer').map((x) => x.relname)).toEqual([]);
    const member = await owner.query(`SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
      WHERE m.roleid = 'echo_definer'::regrole AND (m.inherit_option OR r.rolname LIKE 'echo_%')`); // only the migration role, to hand it objects
    expect(member.rows).toEqual([]);
    await expect(api.query('SET ROLE echo_definer')).rejects.toThrow(/permission denied/);
  });
  it('PUBLIC may execute no app function, and a function a later migration creates as echo_definer is no exception (review of slice 2, M2)', async () => {
    const open = await owner.query(`SELECT p.oid::regprocedure::text f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND has_function_privilege('public', p.oid, 'EXECUTE')`);
    expect(open.rows.map((x) => x.f)).toEqual([]);
    // What the next migration would do: create a definer function as echo_definer and forget to revoke.
    const c = await owner.connect();
    try {
      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE echo_definer');
      await c.query("CREATE FUNCTION app.probe_new() RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = '' AS 'SELECT 1'");
      await c.query('RESET ROLE');
      expect((await c.query("SELECT has_function_privilege('public', 'app.probe_new()', 'EXECUTE') pub, has_function_privilege('echo_api', 'app.probe_new()', 'EXECUTE') api")).rows[0]).toEqual({ pub: false, api: false });
    } finally { await c.query('ROLLBACK'); c.release(); }
  });
  it('the security log (app.security_events, ADR 0019): no request role reads it, a person\'s erasure keeps it, the export shows only their own', async () => {
    await api.query("SELECT app.security_record('SIGN_IN','rls-1','/v1/dev/session',200,$1,NULL,NULL,NULL)", [Buffer.alloc(32, a % 256)]);
    await expect(api.query('SELECT * FROM app.security_events')).rejects.toThrow(/permission denied/);
    await expect(asUser(api, a, (c) => c.query('SELECT * FROM app.security_events'))).rejects.toThrow(/permission denied/);
    // The export finds rows by the subject the API sets for this person; without it, none.
    expect((await asUser(api, a, (c) => c.query('SELECT app.export_me() e'))).rows[0].e.security_events).toEqual([]);
    const mine = await asUser(api, a, async (c) => { await c.query("SELECT set_config('app.security_subject', $1, true)", [Buffer.alloc(32, a % 256).toString('hex')]); return (await c.query('SELECT app.export_me() e')).rows[0].e.security_events; });
    expect(mine).toMatchObject([{ type: 'SIGN_IN', route: '/v1/dev/session', repeats: 1 }]);
    // An aggregated row says how many refusals it stands for (review of slice 2, M1).
    await api.query("SELECT app.security_record('RATE_LIMITED','rls-2','/v1/feed',429,$1,NULL,NULL,NULL,41)", [Buffer.alloc(32, a % 256)]);
    const agg = await asUser(api, a, async (c) => { await c.query("SELECT set_config('app.security_subject', $1, true)", [Buffer.alloc(32, a % 256).toString('hex')]); return (await c.query('SELECT app.export_me() e')).rows[0].e.security_events; });
    expect(agg.map((e: { type: string; repeats: number }) => [e.type, e.repeats])).toEqual([['SIGN_IN', 1], ['RATE_LIMITED', 41]]);
    // A subject with no person behind the transaction is ignored.
    expect((await api.query("SELECT set_config('app.security_subject', $1, true), app.security_subject() s", [Buffer.alloc(32, 1).toString('hex')])).rows[0].s).toBeNull();
    await asUser(api, a, (c) => c.query('SELECT app.delete_me()'));
    expect((await owner.query("SELECT count(*)::int n FROM app.security_events WHERE request_id IN ('rls-1', 'rls-2')")).rows[0].n).toBe(2);
  });
  it('every table has RLS forced', async () => {
    const r = await owner.query("SELECT relname FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='app' AND relkind IN ('r','p') AND NOT (relrowsecurity AND relforcerowsecurity)");
    expect(r.rows).toEqual([]);
  });
  it('echo_api reads no table directly', async () => {
    for (const t of ['users', 'sessions', 'draft_inbox', 'audit_chain', 'published_cards'])
      await expect(api.query(`SELECT * FROM app.${t}`)).rejects.toThrow(/permission denied/);
  });
  it('identity does not outlive the transaction', async () => {
    const one = db.pool('echo_api', 1);
    await asUser(one, a, (c) => c.query('SELECT 1'));
    const r = await one.query('SELECT current_user u, app.uid() id');
    expect(r.rows[0]).toEqual({ u: 'echo_api', id: null });
    await expect(asUser(one, a, (c) => c.query('SELECT 1/0'))).rejects.toThrow();
    expect((await one.query('SELECT app.uid() id')).rows[0].id).toBeNull();
    await one.end();
  });
});
describe('drafts are private', () => {
  it('another user cannot read, delete or publish one', async () => {
    const d = (await draft(a))!;
    await asUser(api, b, async (c) => {
      expect((await c.query('SELECT * FROM app.draft_inbox')).rows).toEqual([]);
      expect((await c.query('DELETE FROM app.draft_inbox WHERE draft_id=$1', [d])).rowCount).toBe(0);
      expect((await c.query('DELETE FROM app.draft_inbox')).rowCount).toBe(0);
    });
    await expect(publish(b, d)).rejects.toMatchObject({ code: 'EC001' });
    await asUser(api, a, async (c) => expect((await c.query('SELECT * FROM app.draft_inbox')).rows).toHaveLength(1));
  });
  it('direct inserts are refused', async () => {
    for (const q of ['INSERT INTO app.draft_inbox DEFAULT VALUES', 'INSERT INTO app.published_cards DEFAULT VALUES', 'DELETE FROM app.publish_days', 'SELECT * FROM app.audit_chain', "SELECT app.audit_append('CONSENT','x','{}')"])
      await expect(asUser(api, a, (c) => c.query(q))).rejects.toThrow(/permission denied/);
  });
  it('entity titles do not leak through other people’s private captures', async () => {
    await draft(a, 'secret/1');
    await asUser(api, b, async (c) => expect((await c.query("SELECT * FROM app.cultural_entities WHERE slug='secret/1'")).rows).toEqual([]));
  });
  it('deleting a draft neither frees a slot nor lets it come back', async () => {
    const d = (await draft(a, 'd/1'))!; await draft(a, 'd/2'); 
    await asUser(api, a, (c) => c.query('DELETE FROM app.draft_inbox WHERE draft_id=$1', [d]));
    expect(await draft(a, 'd/1')).toBeNull();
    expect(await draft(a, 'd/3')).not.toBeNull();
    expect(await draft(a, 'd/4')).toBeNull();
  });
  it('expired drafts are deleted, for this user only', async () => {
    await draft(a, 'x/9'); await draft(b, 'x/9');
    await owner.query('UPDATE app.draft_inbox SET draft_day = draft_day - 1 WHERE user_id = ANY($1)', [[a, b]]);
    await asUser(api, a, (c) => c.query('SELECT app.purge_expired_drafts()'));
    expect((await owner.query('SELECT user_id FROM app.draft_inbox WHERE user_id = ANY($1)', [[a, b]])).rows.map((r) => Number(r.user_id))).toEqual([b]);
  });
  it('caps drafts at three a day under concurrency', async () => {
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => draft(a, `c/${i}`)));
    expect(r.filter((x) => x !== null)).toHaveLength(3);
  });
});
describe('publishing', () => {
  it('one card a day under concurrency', async () => {
    const ds = [(await draft(a, 'p/1'))!, (await draft(a, 'p/2'))!, (await draft(a, 'p/3'))!];
    const r = await Promise.allSettled(ds.map((d) => publish(a, d)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  });
  it('deleting the card does not free the day', async () => {
    const d1 = (await draft(a, 'q/1'))!, d2 = (await draft(a, 'q/2'))!;
    await publish(a, d1);
    await asUser(api, a, async (c) => expect((await c.query('DELETE FROM app.published_cards')).rowCount).toBe(1));
    await expect(publish(a, d2)).rejects.toMatchObject({ code: '23505' });
    await asUser(api, a, async (c) => expect((await c.query('SELECT * FROM app.draft_inbox')).rows).toHaveLength(1));
  });
  it('only people the author added can see the card', async () => {
    await publish(a, (await draft(a))!);
    const see = () => asUser(api, b, async (c) => (await c.query('SELECT * FROM app.published_cards')).rowCount);
    await add(b, a);
    expect(await see()).toBe(0);
    await add(a, b);
    expect(await see()).toBe(1);
    await expect(asUser(api, b, (c) => c.query('INSERT INTO app.inner_circle VALUES ($1,$2)', [a, b]))).rejects.toThrow(/permission denied/);
    await asUser(api, b, (c) => c.query('DELETE FROM app.inner_circle WHERE owner_id=$1', [a]));
    expect(await see()).toBe(0);
  });
});
describe('consent, ghost mode and erasure', () => {
  it('ghost mode and missing consent stop collection in the database', async () => {
    const c0 = await mk();
    expect(await draft(c0)).toBeNull();
    await asUser(api, a, (c) => c.query('SELECT app.set_privacy($1,false)', [{ ghost: true }]));
    expect(await draft(a)).toBeNull();
    const ent = (await owner.query('SELECT entity_id FROM app.cultural_entities LIMIT 1')).rows[0].entity_id;
    await expect(asUser(api, a, (c) => c.query("INSERT INTO app.captures(user_id,entity_id,proof,title,intensity) VALUES ($1,$2,'LOGGED','t',1)", [a, ent]))).rejects.toThrow(/row-level security/);
  });
  it('withdrawing consent deletes what it covered', async () => {
    await draft(a);
    await asUser(api, a, (c) => c.query('SELECT app.set_privacy($1,false)', [{ taste: false }]));
    for (const t of ['draft_inbox', 'draft_seen', 'captures'])
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [a])).rowCount).toBe(0);
  });
  it('erasure removes every row for the user', async () => {
    await publish(a, (await draft(a, 'e/1'))!); await draft(a, 'e/2');
    await asUser(api, a, (c) => c.query('SELECT app.delete_me()'));
    for (const t of ['users', 'captures', 'draft_inbox', 'published_cards', 'publish_days', 'user_anomaly_baselines', 'user_behavior_events', 'devices', 'thread_messages'])
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [a])).rowCount).toBe(0);
    expect((await owner.query('SELECT 1 FROM app.users WHERE user_id=$1', [b])).rowCount).toBe(1);
  });
  // Sign-in links, passkeys and event dedupe ids: no person reads them directly, not even their own, and they go
  // with the account (found by the continuity gate, db/test/continuity.test.ts).
  it('sign-in links, passkeys and event ids are unreadable from a request and erased with the person', async () => {
    for (const u of [a, b]) {
      await owner.query("INSERT INTO app.identities (issuer, subject, user_id) VALUES ('https://idp.test', $1, $2)", [`s${u}`, u]);
      await owner.query("INSERT INTO app.passkeys (credential_id, user_id, public_key, counter) VALUES ($1, $2, '\\x00', 0)", [`k${u}`, u]);
      await owner.query('INSERT INTO app.event_ids (user_id, event_id) VALUES ($1, $2)', [u, randomUUID()]);
    }
    for (const t of ['identities', 'passkeys', 'event_ids'])
      await expect(asUser(api, a, async (c) => (await c.query(`SELECT * FROM app.${t}`)).rowCount)).rejects.toThrow(/permission denied/);
    await asUser(api, a, (c) => c.query('SELECT app.delete_me()'));
    for (const t of ['identities', 'passkeys', 'event_ids']) {
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [a])).rowCount).toBe(0);
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [b])).rowCount).toBe(1);
    }
  });
  // Final review of Wave 2B, finding 8 (migration 0009): a deleted account's live session tokens are remembered, as
  // bare hashes, so its phones can tell deletion from expiry. Nobody signed in can read app.deleted_sessions.
  it('a deleted account\'s live tokens answer ACCOUNT_DELETED for 31 days; expired, signed-out and others\' do not', async () => {
    const tok = (x: string) => createHash('sha256').update(x).digest();
    const reason = async (x: string) => (await api.query('SELECT app.session_gone_reason($1) r', [tok(x)])).rows[0].r;
    await api.query("SELECT app.create_session($1,$2,'MOBILE')", [a, tok(`live${a}`)]);
    await api.query("SELECT app.create_session($1,$2,'MOBILE')", [a, tok(`old${a}`)]);
    await owner.query('UPDATE app.sessions SET expires_at = now() - interval \'1 second\' WHERE token_hash = $1', [tok(`old${a}`)]);
    await api.query("SELECT app.create_session($1,$2,'MOBILE')", [b, tok(`live${b}`)]);
    await api.query('SELECT app.end_session($1)', [tok(`live${b}`)]); // b signed out: just gone, not deleted
    expect(await reason(`live${a}`)).toBeNull(); // still alive
    await expect(asUser(api, a, async (c) => (await c.query('SELECT * FROM app.deleted_sessions')).rowCount)).rejects.toThrow(/permission denied/);
    await asUser(api, a, (c) => c.query('SELECT app.delete_me()'));
    expect([await reason(`live${a}`), await reason(`old${a}`), await reason(`live${b}`), await reason('never')]).toEqual(['ACCOUNT_DELETED', null, null, null]);
    await owner.query("DELETE FROM app.users WHERE user_id = $1", [b]); // an operator deletion is remembered too
    await owner.query("UPDATE app.deleted_sessions SET deleted_at = now() - interval '32 days' WHERE token_hash = $1", [tok(`live${a}`)]);
    expect(await reason(`live${a}`)).toBeNull(); // past 31 days the phone treats it as an expiry
    await owner.query("SELECT app.run_job('PURGE_DELETED_SESSIONS')");
    expect((await owner.query('SELECT 1 FROM app.deleted_sessions WHERE token_hash = $1', [tok(`live${a}`)])).rowCount).toBe(0);
  });
  // Found by the stricter continuity gate (review finding 14): stored responses can hold a person's data.
  it('idempotency keys and their stored responses are each person\'s own, and erased with them', async () => {
    const c = await mk(), d = await mk();
    for (const u of [c, d]) await asUser(api, u, (x) => x.query("INSERT INTO app.idempotency_keys (user_id, route, key, request_hash, status, response) VALUES (app.uid(), 'PUT /v1/privacy', $1, sha256('x'::bytea), 200, '{\"private\":true}')", [`key${u}`.padEnd(16, '0')]));
    expect((await asUser(api, c, (x) => x.query('SELECT user_id FROM app.idempotency_keys'))).rows.map((r) => Number(r.user_id))).toEqual([c]);
    await expect(asUser(api, c, (x) => x.query("INSERT INTO app.idempotency_keys (user_id, route, key, request_hash) VALUES ($1, 'r', 'kkkkkkkkkkkkkkkkkk', sha256('x'::bytea))", [d]))).rejects.toThrow(/row-level security/);
    expect((await asUser(api, c, (x) => x.query('UPDATE app.idempotency_keys SET status = 500 WHERE user_id = $1', [d]))).rowCount).toBe(0);
    await asUser(api, c, (x) => x.query('SELECT app.delete_me()'));
    expect((await owner.query('SELECT 1 FROM app.idempotency_keys WHERE user_id=$1', [c])).rowCount).toBe(0);
    expect((await owner.query('SELECT 1 FROM app.idempotency_keys WHERE user_id=$1', [d])).rowCount).toBe(1);
  });
});
describe('audit chain', () => {
  it('survives concurrent writers and detects tampering', async () => {
    const us = await Promise.all(Array.from({ length: 15 }, mk));
    await Promise.all([...us, ...us].map(consent));
    const ok = async () => (await owner.query("SELECT app.audit_verify('CONSENT') v")).rows[0].v;
    expect(await ok()).toBe(true);
    for (const q of ["UPDATE app.audit_chain SET payload='{}' WHERE stream='CONSENT' AND seq=5", "UPDATE app.audit_chain SET created_at=now() WHERE stream='CONSENT' AND seq=5", "DELETE FROM app.audit_chain WHERE stream='CONSENT' AND seq=5"]) {
      const c = await owner.connect();
      await c.query('BEGIN'); await c.query(q);
      expect((await c.query("SELECT app.audit_verify('CONSENT') v")).rows[0].v).toBe(false);
      await c.query('ROLLBACK'); c.release();
    }
  });
});

describe('telemetry', () => {
  it('needs consent, and stops in Ghost Mode', async () => {
    const x = await mk();
    expect(await ev(x)).toBe(0);
    await priv(x, { taste: true }); expect(await ev(x)).toBe(1);
    await priv(x, { ghost: true }); expect(await ev(x)).toBe(0);
  });
  it('only consented, app-sourced, non-sensitive events can reach ads', async () => {
    await ev(a); await priv(a, { ads: true, sensitive: true });
    await ev(a, { surface: 'yes' }); await ev(a, { sensitive: true }); await ev(a, {}, 'EXTENSION');
    const e = await events(a);
    expect(e).toHaveLength(4);
    expect(e.filter((x) => x.ads_eligible).map((x) => x.surface)).toEqual(['yes']);
    await expect(owner.query("UPDATE app.user_behavior_events SET ads_eligible=true WHERE source='EXTENSION'")).rejects.toThrow(/check/);
    await priv(a, { ads: false });
    expect((await events(a)).some((x) => x.ads_eligible)).toBe(false);
  });
  it('drops sensitive events without their own consent, and deletes them on withdrawal', async () => {
    expect(await ev(a, { sensitive: true })).toBe(0);
    await priv(a, { sensitive: true }); expect(await ev(a, { sensitive: true })).toBe(1);
    await priv(a, { sensitive: false }); expect(await events(a)).toEqual([]);
  });
  it('is idempotent, clamps clocks and is private', async () => {
    const id = randomUUID(); 
    expect(await ev(a, { event_id: id, occurred_at: '2099-01-01' })).toBe(1);
    expect(await ev(a, { event_id: id })).toBe(0);
    expect((await events(a))[0].occurred_at.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    await asUser(api, b, async (c) => expect((await c.query('SELECT 1 FROM app.user_behavior_events')).rowCount).toBe(0));
  });
  it('withdrawing personalization clears everything and the purposes that depend on it', async () => {
    await priv(a, { ads: true, partner: true }); await ev(a);
    await priv(a, { taste: false });
    expect(await events(a)).toEqual([]);
    expect(await row(a)).toMatchObject({ ads_consent: false, partner_consent: false, sensitive_consent: false });
  });
  it('GPC turns partner sharing off and keeps it off', async () => {
    await priv(a, { partner: true, ads: true });
    await asUser(api, a, (c) => c.query('SELECT app.apply_gpc()'));
    expect(await row(a)).toMatchObject({ partner_consent: false, ads_consent: true });
    await priv(a, { partner: true }, true);
    expect((await row(a)).partner_consent).toBe(false);
  });
});
describe('threads', () => {
  const say = (u: number, e: number) => asUser(api, u, (c) => c.query("INSERT INTO app.thread_messages(entity_id,user_id,body) VALUES ($1,$2,'hi')", [e, u]));
  const read = (u: number) => asUser(api, u, async (c) => (await c.query('SELECT 1 FROM app.thread_messages')).rowCount);
  it('only people who can see a card can post, and only added people can read', async () => {
    const slug = `th/${n}`;
    await publish(a, (await draft(a, slug))!);
    const e = Number((await owner.query('SELECT entity_id FROM app.cultural_entities WHERE slug=$1', [slug])).rows[0].entity_id);
    await expect(say(b, e)).rejects.toThrow(/row-level security/);
    await say(a, e); expect(await read(b)).toBe(0);
    await add(a, b); expect(await read(b)).toBe(1);
    await say(b, e); expect(await read(a)).toBe(1);
    await add(b, a); expect(await read(a)).toBe(2);
    await expect(asUser(api, b, (c) => c.query("INSERT INTO app.thread_messages(entity_id,user_id,body) VALUES ($1,$2,'x')", [e, a]))).rejects.toThrow(/row-level security/);
  });
  it('caps a circle at 25 under concurrency', async () => {
    const us = await Promise.all(Array.from({ length: 30 }, mk));
    const r = await Promise.allSettled(us.map((u) => add(a, u)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(25);
  });
});
describe('forced races', () => {
  // Runs `first`, holds its transaction open until `second` is waiting on it, then lets both finish.
  const race = async (u1: number, first: (c: pg.PoolClient) => Promise<unknown>, second: () => Promise<unknown>) => {
    let other: Promise<PromiseSettledResult<unknown>[]> | undefined;
    await asUser(api, u1, async (c) => {
      await first(c);
      other = Promise.allSettled([second()]);
      await Promise.race([untilBlocked(owner), other]);
    });
    return (await other!)[0]!;
  };
  it('the 26th person is refused while the 25th is still being added', async () => {
    const us = await Promise.all(Array.from({ length: 26 }, mk));
    for (const u of us.slice(0, 24)) await add(a, u);
    const h = await handle(us[24]!);
    const r = await race(a, (c) => c.query('SELECT app.add_to_circle($1)', [h]), () => add(a, us[25]!));
    expect(r).toMatchObject({ status: 'rejected', reason: { code: 'EC005' } });
  });
  // ID-02: two recoveries of one account at once. A third transaction holds the account's sessions, so both are stopped
  // mid-way; the person's row lock then makes the second wait for the first and find its code replaced. Without the
  // lock the second has already taken its own code, and the two deadlock on each other's codes (one fails, 40P01).
  it('two recoveries of one account at once: the first wins, the second is refused cleanly', async () => {
    const h = (s: string) => createHash('sha256').update(s).digest(), set = (p: string) => Array.from({ length: 10 }, (_, i) => h(`${p}${a}-${i}`));
    const old = set('r'), first = set('f'), second = set('s');
    await asUser(api, a, (c) => c.query('SELECT app.set_recovery_codes($1)', [old]));
    await api.query("SELECT app.create_session($1,$2,'WEB')", [a, h(`race${a}`)]);
    const hold = await owner.connect();
    try {
      await hold.query('BEGIN');
      await hold.query('SELECT 1 FROM app.sessions WHERE user_id = $1 FOR UPDATE', [a]);
      const ha = await handle(a), use = (code: Buffer, next: Buffer[]) => api.query('SELECT app.use_recovery_code($1,$2,$3) u', [ha, code, next]).then((r) => r.rows[0].u);
      const one = Promise.allSettled([use(old[0]!, first)]);
      await untilBlocked(owner);
      const two = Promise.allSettled([use(old[1]!, second)]);
      for (let i = 0; i < 500 && Number((await owner.query("SELECT count(*) n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()")).rows[0].n) < 2; i++)
        await new Promise((r) => setTimeout(r, 10));
      await hold.query('COMMIT');
      const [[r1], [r2]] = await Promise.all([one, two]);
      expect(r1).toMatchObject({ status: 'fulfilled', value: String(a) });
      expect(r2).toEqual({ status: 'fulfilled', value: null });
    } finally { hold.release(); }
    const kept = (await owner.query('SELECT code_hash FROM app.recovery_codes WHERE user_id = $1', [a])).rows.map((r) => (r.code_hash as Buffer).toString('hex'));
    expect(kept.sort()).toEqual(first.map((x) => x.toString('hex')).sort());
  });
  it('two people can write to one audit stream at once', async () => {
    const r = await race(a, (c) => c.query('SELECT app.set_privacy($1,false)', [{ ads: true }]), () => priv(b, { ads: true }));
    expect(r.status).toBe('fulfilled');
    expect((await owner.query("SELECT app.audit_verify('CONSENT') v")).rows[0].v).toBe(true);
  });
});
describe('rate limits and flows', () => {
  it('counts exactly under concurrency and separates keys', async () => {
    const hit = async (k: string) => (await api.query('SELECT app.rate_hit($1,10,3600) ok', [k])).rows[0].ok as boolean;
    const r = await Promise.all(Array.from({ length: 40 }, () => hit('k1')));
    expect(r.filter(Boolean)).toHaveLength(10);
    expect(await hit('k2')).toBe(true);
  });
  it('counts the overlapping part of the previous window', async () => {
    await owner.query("INSERT INTO app.rate_windows SELECT 'k3', floor(extract(epoch FROM now())/1000000000)-1, 1000000, 1000000000");
    expect((await api.query("SELECT app.rate_hit('k3',10,1000000000) ok")).rows[0].ok).toBe(false);
  });
  it('a sign-in flow works once, and only for its kind', async () => {
    const h = Buffer.from('f1');
    const take = async (k: string) => (await api.query('SELECT app.take_flow($1,$2) d', [h, k])).rows[0]?.d ?? null;
    await api.query("SELECT app.put_flow($1,'OAUTH','{}')", [h]);
    expect(await take('PASSKEY')).toBeNull();
    const r = await Promise.all([take('OAUTH'), take('OAUTH')]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });
  it('refuses minors at the database', async () => {
    await expect(api.query("SELECT app.create_user('kid','IN','UTC',false,1)")).rejects.toThrow(/check/);
  });
});

describe('block, mute and report', () => {
  const as = (u: number, q: string, v: unknown[] = []) => asUser(api, u, (c) => c.query(q, v));
  const cardOf = async (u: number, slug: string) => { await publish(u, (await draft(u, slug))!); return Number((await owner.query('SELECT card_id FROM app.published_cards WHERE user_id=$1', [u])).rows[0].card_id); };
  it('blocking ends the connection both ways and stops either side adding back', async () => {
    await add(a, b); await add(b, a);
    await as(a, 'SELECT app.block_user($1)', [b]);
    expect((await owner.query('SELECT 1 FROM app.inner_circle WHERE $1 IN (owner_id, member_id) AND $2 IN (owner_id, member_id)', [a, b])).rowCount).toBe(0);
    await expect(add(b, a)).rejects.toMatchObject({ code: 'EC004' });
    await expect(add(a, b)).rejects.toMatchObject({ code: 'EC004' });
    await asUser(api, b, async (c) => expect((await c.query('SELECT * FROM app.blocks')).rowCount).toBe(0));
    await as(a, 'DELETE FROM app.blocks WHERE blocked_id=$1', [b]);
    await add(a, b);
  });
  it('a blocked person no longer sees cards or thread messages', async () => {
    await add(a, b); const card = await cardOf(a, `bk/${n}`);
    const e = (await owner.query('SELECT entity_id FROM app.published_cards WHERE card_id=$1', [card])).rows[0].entity_id;
    await as(a, "INSERT INTO app.thread_messages(entity_id,user_id,body) VALUES ($1,$2,'hi')", [e, a]);
    await as(a, 'SELECT app.block_user($1)', [b]);
    await asUser(api, b, async (c) => {
      expect((await c.query('SELECT 1 FROM app.published_cards WHERE user_id=$1', [a])).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM app.thread_messages WHERE user_id=$1', [a])).rowCount).toBe(0);
    });
  });
  it('strangers cannot be blocked, muted or reported, so ids cannot be probed', async () => {
    for (const q of ['SELECT app.block_user($1)', 'SELECT app.mute_user($1)']) await expect(as(a, q, [b])).rejects.toMatchObject({ code: 'EC004' });
    await expect(as(a, "SELECT app.report('USER',$1,'SPAM',null)", [b])).rejects.toMatchObject({ code: 'EC006' });
    await expect(as(a, "SELECT app.report('USER',$1,'SPAM',null)", [a])).rejects.toMatchObject({ code: 'EC006' });
    const mine = await cardOf(a, `self/${n}`);
    await expect(as(a, "SELECT app.report('CARD',$1,'SPAM',null)", [mine])).rejects.toMatchObject({ code: 'EC006' });
  });
  it('reports need something the reporter can see, keep a snapshot and are hidden from users', async () => {
    const card = await cardOf(a, `rp/${n}`);
    await expect(as(b, "SELECT app.report('CARD',$1,'SPAM',null)", [card])).rejects.toMatchObject({ code: 'EC006' });
    await add(a, b);
    await as(b, "SELECT app.report('CARD',$1,'HARASSMENT','mean')", [card]);
    await as(b, "SELECT app.report('CARD',$1,'HARASSMENT','again')", [card]);
    const r = (await owner.query('SELECT * FROM app.reports WHERE reporter_id=$1', [b])).rows;
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ target_user_id: String(a), kind: 'CARD', reason: 'HARASSMENT', status: 'OPEN' });
    expect(r[0].content_snapshot).toContain('Husn');
    await expect(as(b, 'SELECT * FROM app.reports')).rejects.toThrow(/permission denied/);
    await expect(as(b, "INSERT INTO app.reports(kind,reason) VALUES ('USER','SPAM')")).rejects.toThrow(/permission denied/);
    expect((await owner.query("SELECT app.audit_verify('MODERATION') v")).rows[0].v).toBe(true);
  });
  it('reports outlive deleted accounts', async () => {
    await add(a, b); await as(b, "SELECT app.report('USER',$1,'SPAM',null)", [a]);
    await as(a, 'SELECT app.delete_me()');
    expect((await owner.query('SELECT target_user_id FROM app.reports WHERE reporter_id=$1', [b])).rows).toEqual([{ target_user_id: null }]);
    const id = (await owner.query('SELECT report_id FROM app.reports WHERE reporter_id=$1', [b])).rows[0].report_id;
    await as(b, 'SELECT app.delete_me()');
    expect((await owner.query('SELECT reporter_id, reason FROM app.reports WHERE report_id=$1', [id])).rows).toEqual([{ reporter_id: null, reason: 'SPAM' }]);
  });
  it('mute is private and only hides, it does not disconnect', async () => {
    await add(a, b);
    await as(b, 'SELECT app.mute_user($1)', [a]);
    expect((await owner.query('SELECT 1 FROM app.inner_circle WHERE owner_id=$1 AND member_id=$2', [a, b])).rowCount).toBe(1);
    await asUser(api, a, async (c) => expect((await c.query('SELECT * FROM app.mutes')).rowCount).toBe(0));
    await asUser(api, b, async (c) => expect((await c.query('SELECT * FROM app.safety_lists()')).rows.map((x) => x.kind)).toEqual(['MUTED']));
  });
});
describe('retention jobs', () => {
  const only = async (name: string) => {
    await owner.query("UPDATE app.jobs SET next_run = now() + interval '1 day'");
    await owner.query("UPDATE app.jobs SET next_run = now() - interval '1 second' WHERE name = $1", [name]);
  };
  it('a claimed job is skipped by other workers, never run twice', async () => {
    await only('PURGE_FLOWS');
    const c = await api.connect();
    try {
      await c.query('BEGIN');
      expect((await c.query('SELECT app.claim_job() j')).rows[0].j).toBe('PURGE_FLOWS');
      // Another worker does not wait for the lock and does not get the job.
      expect((await api.query('SELECT app.claim_job() j')).rows[0].j).toBeNull();
      await c.query("SELECT app.run_job('PURGE_FLOWS')");
      await c.query('COMMIT');
    } finally { c.release(); }
    expect((await api.query('SELECT app.claim_job() j')).rows[0].j).toBeNull();
    expect((await owner.query("SELECT runs > 0 AND next_run > now() ok FROM app.jobs WHERE name = 'PURGE_FLOWS'")).rows[0].ok).toBe(true);
  });
  it('purges only what is past its time', async () => {
    await ev(a); await ev(b);
    await owner.query("UPDATE app.user_behavior_events SET received_at = now() - interval '14 months' WHERE user_id = $1", [a]);
    await draft(a, 'old/1'); await draft(b, 'new/1');
    await owner.query("UPDATE app.draft_inbox SET draft_day = draft_day - 2 WHERE user_id = $1", [a]);
    await owner.query("INSERT INTO app.sessions (token_hash, user_id, expires_at) VALUES (sha256('old'::bytea), $1, now() - interval '1 minute'), (sha256('live'::bytea), $1, now() + interval '1 day')", [a]);
    for (const j of ['PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS']) { await only(j); expect(await runOneJob(api)).toBe(j); }
    expect((await events(a)).length).toBe(0); expect((await events(b)).length).toBe(1);
    expect((await owner.query('SELECT user_id FROM app.draft_inbox WHERE user_id IN ($1,$2)', [a, b])).rows.map((r) => Number(r.user_id))).toEqual([b]);
    expect((await owner.query("SELECT 1 FROM app.sessions WHERE token_hash IN (sha256('old'::bytea), sha256('live'::bytea))")).rowCount).toBe(1);
  });
  it('deletes at most 10,000 rows a run and stays due until done', async () => {
    await owner.query(`INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, sensitive, ads_eligible, occurred_at, received_at)
      SELECT $1, gen_random_uuid(), 'TAP', 'feed', 'APP', false, false, now(), now() - interval '14 months' FROM generate_series(1, 10001)`, [a]);
    await only('PURGE_EVENTS');
    expect(await runOneJob(api)).toBe('PURGE_EVENTS');
    expect((await events(a)).length).toBe(1);
    expect(await runOneJob(api)).toBe('PURGE_EVENTS');
    expect((await events(a)).length).toBe(0);
    expect(await runOneJob(api)).toBeNull();
  });
  it('a failing job backs off and records why, without stopping the others', async () => {
    await only('PURGE_FLOWS');
    await owner.query('ALTER TABLE app.auth_flows RENAME TO auth_flows_away');
    try { expect(await runOneJob(api)).toBe('PURGE_FLOWS'); } finally { await owner.query('ALTER TABLE app.auth_flows_away RENAME TO auth_flows'); }
    const j = (await owner.query("SELECT failures, last_error, next_run > now() + interval '50 seconds' later FROM app.jobs WHERE name = 'PURGE_FLOWS'")).rows[0];
    expect(j.failures).toBe(1); expect(j.last_error).toMatch(/auth_flows/); expect(j.later).toBe(true);
  });
  it('request roles cannot read or change the job table', async () => {
    await expect(api.query('SELECT * FROM app.jobs')).rejects.toThrow(/permission/);
    await expect(asUser(api, a, (c) => c.query("SELECT app.run_job('PURGE_EVENTS')"))).rejects.toThrow(/permission/);
  });
});
describe('terms, recovery and moderation in the database', () => {
  it('refuses an account without accepted terms, and never lowers an accepted version', async () => {
    await expect(api.query("SELECT app.create_user('noterms','IN','UTC',true,0)")).rejects.toThrow(/terms/);
    await asUser(api, a, (c) => c.query('SELECT app.accept_terms(0)'));
    expect((await row(a)).terms_version).toBe(1);
  });
  it('a recovery code needs the right handle and works once', async () => {
    const h = (s: string) => Buffer.from(createHash('sha256').update(s).digest());
    const codes = Array.from({ length: 10 }, (_, i) => h(`code${i}`));
    await expect(asUser(api, a, (c) => c.query('SELECT app.set_recovery_codes($1)', [codes.slice(0, 9)]))).rejects.toThrow(/ten/);
    await asUser(api, a, (c) => c.query('SELECT app.set_recovery_codes($1)', [codes]));
    const fresh = Array.from({ length: 10 }, (_, i) => h(`fresh${i}`)), use = async (who: number, code: Buffer, next = fresh) =>
      (await api.query('SELECT app.use_recovery_code($1,$2,$3) u', [await handle(who), code, next])).rows[0].u;
    expect(await use(b, codes[0]!)).toBeNull();
    await expect(use(a, codes[0]!, fresh.slice(0, 9))).rejects.toThrow(/ten new codes/);
    expect(Number(await use(a, codes[0]!))).toBe(a);
    expect(await use(a, codes[0]!)).toBeNull();
    await expect(asUser(api, b, (c) => c.query('SELECT * FROM app.recovery_codes'))).rejects.toThrow(/permission/);
  });
  // ID-02 (NIST SP 800-63B-4 §4.6): a recovery is a fresh start. Every session the account had ends, every old code is
  // replaced by the ten new ones, and nobody else's sessions or codes are touched.
  it('a used recovery code ends every session of the account and replaces all its codes', async () => {
    const h = (s: string) => createHash('sha256').update(s).digest();
    const old = Array.from({ length: 10 }, (_, i) => h(`o${a}-${i}`)), next = Array.from({ length: 10 }, (_, i) => h(`n${a}-${i}`));
    await asUser(api, a, (c) => c.query('SELECT app.set_recovery_codes($1)', [old]));
    await asUser(api, b, (c) => c.query('SELECT app.set_recovery_codes($1)', [Array.from({ length: 10 }, (_, i) => h(`b${b}-${i}`))]));
    for (const k of ['WEB', 'MOBILE', 'EXTENSION']) await api.query('SELECT app.create_session($1,$2,$3)', [a, h(`${k}${a}`), k]);
    await api.query("SELECT app.create_session($1,$2,'WEB')", [b, h(`web${b}`)]);
    expect(Number((await api.query('SELECT app.use_recovery_code($1,$2,$3) u', [await handle(a), old[3], next])).rows[0].u)).toBe(a);
    const count = async (t: string, u: number) => Number((await owner.query(`SELECT count(*) n FROM app.${t} WHERE user_id = $1`, [u])).rows[0].n);
    expect([await count('sessions', a), await count('sessions', b), await count('recovery_codes', b)]).toEqual([0, 1, 10]);
    const kept = (await owner.query('SELECT code_hash FROM app.recovery_codes WHERE user_id = $1', [a])).rows.map((r) => (r.code_hash as Buffer).toString('hex'));
    expect(kept.sort()).toEqual(next.map((x) => x.toString('hex')).sort());
    expect((await api.query('SELECT app.use_recovery_code($1,$2,$3) u', [await handle(a), old[4], next.map((x) => h(x.toString('hex')))])).rows[0].u).toBeNull();
    expect((await owner.query("SELECT payload FROM app.audit_chain WHERE action = 'RECOVERY_CODE_USED' AND payload->>'user' = $1", [String(a)])).rows[0].payload)
      .toEqual({ user: a, sessions_ended: 3 });
  });
  it('only moderators read the queue; one decision settles every report on the item', async () => {
    await add(a, b); await add(b, a);
    const m = await mk(); await add(a, m);
    const d = (await draft(a))!; const card = Number((await publish(a, d)).rows[0].id);
    for (const u of [b, m]) await asUser(api, u, (c) => c.query("SELECT app.report('CARD',$1,'SPAM','')", [card]));
    await expect(asUser(api, b, (c) => c.query('SELECT * FROM app.mod_queue(NULL, 50)'))).rejects.toThrow(/moderators only/);
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [m]);
    const id = Number((await owner.query('SELECT report_id FROM app.reports WHERE card_id=$1 AND reporter_id=$2', [card, b])).rows[0].report_id);
    await expect(asUser(api, m, (c) => c.query("SELECT app.mod_resolve($1,'BAN','')", [id]))).rejects.toThrow(/unknown action/);
    await asUser(api, m, (c) => c.query("SELECT app.mod_resolve($1,'DISMISS','not spam')", [id]));
    expect((await owner.query('SELECT DISTINCT status FROM app.reports WHERE card_id=$1', [card])).rows).toEqual([{ status: 'DISMISSED' }]);
    expect((await owner.query('SELECT 1 FROM app.published_cards WHERE card_id=$1', [card])).rowCount).toBe(1);
  });
});

describe('wave 2A: storage', () => {
  const month = (d: Date) => `user_behavior_events_y${d.getUTCFullYear()}m${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  it('events land in their month, a resend is stored once whatever its time, and old months are dropped whole', async () => {
    const id = randomUUID(), now = new Date();
    expect(await ev(a, { event_id: id })).toBe(1);
    expect(await ev(a, { event_id: id, occurred_at: new Date(Date.now() - 86_400_000 * 3) })).toBe(0);
    expect((await owner.query(`SELECT tableoid::regclass::text t FROM app.user_behavior_events WHERE user_id=$1`, [a])).rows).toEqual([{ t: `app.${month(now)}` }]);
    const old = new Date(Date.UTC(now.getUTCFullYear() - 2, 0, 15));
    expect((await owner.query('SELECT app.ensure_event_partition($1) t', [old])).rows[0].t).toBe(month(old));
    expect(await owner.query('SELECT app.drop_old_event_partitions() n')).toMatchObject({ rows: [{ n: 1 }] });
    expect((await owner.query('SELECT to_regclass($1) r', [`app.${month(old)}`])).rows[0].r).toBeNull();
  });
  it('a new month moves rows out of the default partition before attaching', async () => {
    const far = new Date(Date.UTC(new Date().getUTCFullYear() + 3, 5, 10));
    await owner.query(`INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, sensitive, ads_eligible, occurred_at) VALUES ($1, gen_random_uuid(), 'TAP', 'feed', 'APP', false, false, $2)`, [a, far]);
    await owner.query('SELECT app.ensure_event_partition($1)', [far]);
    expect((await owner.query(`SELECT tableoid::regclass::text t FROM app.user_behavior_events WHERE user_id=$1 AND occurred_at=$2`, [a, far])).rows).toEqual([{ t: `app.${month(far)}` }]);
    const r = await owner.query('SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname=$1', [month(far)]);
    expect(r.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  });
  it('the retention purge deletes only old rows, even where two partitions reuse the same row position', async () => {
    const lastMonth = new Date(); lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
    const ins = (at: Date, received: string) => owner.query(`INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, sensitive, ads_eligible, occurred_at, received_at)
      VALUES ($1, gen_random_uuid(), 'TAP', 'feed', 'APP', false, false, $2, ${received})`, [a, at]);
    await owner.query(`TRUNCATE app.${month(lastMonth)}, app.${month(new Date())}`);
    await ins(lastMonth, "now() - interval '14 months'"); await ins(new Date(), 'now()');
    const pos = await owner.query(`SELECT ctid::text c FROM app.user_behavior_events WHERE user_id=$1`, [a]);
    expect(new Set(pos.rows.map((x) => x.c)).size).toBe(1); // the same ctid in both partitions: the case a ctid-only delete gets wrong
    await owner.query("UPDATE app.jobs SET next_run = now() + interval '1 day'"); await owner.query("UPDATE app.jobs SET next_run = now() WHERE name='PURGE_EVENTS'");
    expect(await runOneJob(api)).toBe('PURGE_EVENTS');
    expect((await owner.query('SELECT tableoid::regclass::text t FROM app.user_behavior_events WHERE user_id=$1', [a])).rows).toEqual([{ t: `app.${month(new Date())}` }]);
  });
  it('sessions rebuild in order from client session ids', async () => {
    const s1 = randomUUID(), s2 = randomUUID(), t = Date.now() - 600_000;
    for (const [i, [s, type]] of ([[s1, 'SESSION_START'], [s1, 'TAP'], [s1, 'SESSION_END'], [s2, 'SESSION_START']] as const).entries())
      await ev(a, { session_id: s, type, occurred_at: new Date(t + i * 60_000) });
    const r = (await asUser(api, a, (c) => c.query('SELECT * FROM app.my_sessions(10)'))).rows;
    expect(r.map((x) => [x.client_session, x.types])).toEqual([[s2, ['SESSION_START']], [s1, ['SESSION_START', 'TAP', 'SESSION_END']]]);
    expect((await asUser(api, b, (c) => c.query('SELECT * FROM app.my_sessions(10)'))).rows).toEqual([]);
  });
  it('unlinking a device keeps the events but drops the link, and only for its owner', async () => {
    await ev(a);
    const dev = '11111111-1111-4111-8111-111111111111';
    expect((await asUser(api, b, (c) => c.query('SELECT app.unlink_device($1) ok', [dev]))).rows[0].ok).toBe(false);
    expect((await asUser(api, a, (c) => c.query('SELECT app.unlink_device($1) ok', [dev]))).rows[0].ok).toBe(true);
    expect((await events(a)).map((e) => e.device_id)).toEqual([null]);
    expect((await owner.query('SELECT 1 FROM app.devices WHERE user_id=$1', [a])).rowCount).toBe(0);
  });
  it('hot tables update in place (HOT), thanks to fill factor 80', async () => {
    expect((await owner.query("SELECT reloptions FROM pg_class WHERE relname='user_anomaly_baselines'")).rows[0].reloptions).toEqual(['fillfactor=80']);
    await owner.query("INSERT INTO app.user_anomaly_baselines VALUES ($1,'MUSIC',0,0,0,0,0)", [a]);
    for (let i = 0; i < 50; i++) await owner.query("UPDATE app.user_anomaly_baselines SET sample_count = sample_count + 1 WHERE user_id=$1 AND domain='MUSIC'", [a]);
    await owner.query('SELECT pg_stat_force_next_flush()');
    expect((await owner.query("SELECT n_tup_hot_upd FROM pg_stat_user_tables WHERE relname='user_anomaly_baselines'")).rows[0].n_tup_hot_upd).toMatch(/^[1-9]\d*$/); // bigint arrives as text
  });
  it('a slow per-person query is cancelled after 3 seconds', async () => {
    const t = Date.now();
    await expect(asUser(api, a, (c) => c.query('SELECT pg_sleep(5)'))).rejects.toMatchObject({ code: '57014' });
    expect(Date.now() - t).toBeLessThan(4500);
    const roleSettings = (await owner.query("SELECT setconfig FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole WHERE r.rolname='echo_api'")).rows[0].setconfig;
    expect(roleSettings).toContain('statement_timeout=15s'); expect(roleSettings).toContain('jit=off');
  }, 10_000);
  it('nothing leaks from one transaction to the next on a shared connection (pooler-safe)', async () => {
    const one = db.pool('echo_api', 1);
    try {
      await asUser(one, a, (c) => c.query('SELECT 1'), new Date('2026-01-01T00:00:00Z'));
      const r = (await one.query("SELECT current_user u, current_setting('app.current_user_id', true) id, current_setting('app.now', true) at, current_setting('statement_timeout') t")).rows[0];
      expect(r).toEqual({ u: 'echo_api', id: '', at: '', t: '15s' });
      await expect(asUser(one, a, async (c) => { await c.query('SELECT 1'); throw new Error('boom'); })).rejects.toThrow('boom');
      expect((await one.query("SELECT current_setting('app.current_user_id', true) id")).rows[0].id).toBe('');
    } finally { await one.end(); }
  });
});

describe('wave 2A: outbox and push', () => {
  const token = (s: string) => `ExponentPushToken[${s.padEnd(12, 'x')}]`;
  /** Registers a token the way the API does: under a live session of the person's own. */
  const session = async (u: number, live = true) => Number((await owner.query("INSERT INTO app.sessions (token_hash, user_id, expires_at, kind) VALUES (sha256(gen_random_uuid()::text::bytea), $1, now() + $2::interval, 'MOBILE') RETURNING session_id",
    [u, live ? '1 day' : '-1 minute'])).rows[0].session_id);
  const reg = async (u: number, t: string, sid?: number) => { const s = sid ?? await session(u); await asUser(api, u, (c) => c.query("SELECT app.register_push_token($1,'ios',$2)", [t, s])); return s; };
  const pending = async () => (await owner.query('SELECT outbox_id, topic, user_id FROM app.outbox_events WHERE delivered_at IS NULL ORDER BY outbox_id')).rows;
  beforeEach(async () => { await owner.query('UPDATE app.outbox_events SET delivered_at = now() WHERE delivered_at IS NULL'); });
  it('is written in the same transaction: a rolled-back publish leaves no outbox row', async () => {
    const d = (await draft(a))!;
    await expect(asUser(api, a, async (c) => { await c.query("SELECT app.publish_draft($1,'x','rings')", [d]); throw new Error('crash after publish'); })).rejects.toThrow('crash');
    expect(await pending()).toEqual([]);
    await publish(a, d);
    expect((await pending()).map((r) => r.topic)).toEqual(['CARD_PUBLISHED']);
  });
  it('tells friends who can see the card, never the author, a muter or a blocker, and drops dead tokens', async () => {
    const c = await mk(), m = await mk(), stranger = await mk();
    for (const u of [b, c, m]) await add(a, u);
    for (const [u, t] of [[a, 'author'], [b, 'friend'], [c, 'dead'], [m, 'muter'], [stranger, 'stranger']] as const) await reg(u, token(t));
    await asUser(api, m, (x) => x.query('SELECT app.mute_user($1)', [a]));
    await publish(a, (await draft(a))!);
    const push = memoryPush(new Set([token('dead')]));
    expect(await deliverOutbox(api, push)).toBe(1);
    expect(push.sent.map((x) => x.token)).toEqual([token('friend')]);
    expect(push.sent[0]!.body).toBe(`@${await handle(a)} posted today's card`);
    expect((await owner.query('SELECT 1 FROM app.push_tokens WHERE token=$1', [token('dead')])).rowCount).toBe(0);
    expect(await pending()).toEqual([]);
  });
  it('survives a crash mid-delivery: the event is delivered on the next run, not lost', async () => {
    await add(a, b); await reg(b, token('crash'));
    await publish(a, (await draft(a))!);
    const one = db.pool('echo_api', 1), c = await one.connect();
    const pid = (await c.query('SELECT pg_backend_pid() p')).rows[0].p as number;
    await c.query('BEGIN'); await c.query('SELECT * FROM app.claim_outbox(10)');
    c.release(new Error('process died')); // the connection is destroyed before COMMIT
    await one.end();
    // Postgres ends the dead session (and frees its row locks) a moment after the socket closes; until then
    // SKIP LOCKED rightly skips the row. Wait for the session to be gone, as a restarted worker would find it.
    await expect.poll(async () => (await owner.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1', [pid])).rowCount, { timeout: 10_000 }).toBe(0);
    const push = memoryPush();
    expect(await deliverOutbox(api, push)).toBe(1);
    expect(push.sent.map((x) => x.token)).toEqual([token('crash')]);
  });
  it('two workers running at once deliver each event exactly once (SKIP LOCKED)', async () => {
    await add(a, b); await reg(b, token('race'));
    for (let i = 0; i < 6; i++) { const u = await mk(); await consent(u); await add(u, b); await publish(u, (await draft(u))!); }
    const p1 = memoryPush(), p2 = memoryPush();
    const [n1, n2] = await Promise.all([deliverOutbox(api, p1), deliverOutbox(api, p2)]);
    expect(n1 + n2).toBe(6);
    expect(p1.sent.length + p2.sent.length).toBe(6);
  });
  it('a failed push is retried later with backoff, and the outbox is private', async () => {
    await add(a, b); await reg(b, token('flaky'));
    await publish(a, (await draft(a))!);
    const failing = { async send() { return [{ ok: false as const, reason: 'FAILED' as const }]; } };
    expect(await deliverOutbox(api, failing)).toBe(0);
    const r = (await owner.query('SELECT attempts, available_at > now() later, delivered_at FROM app.outbox_events WHERE user_id=$1 ORDER BY outbox_id DESC LIMIT 1', [a])).rows[0];
    expect(r).toEqual({ attempts: 1, later: true, delivered_at: null });
    await expect(asUser(api, a, (c) => c.query('SELECT * FROM app.outbox_events'))).rejects.toThrow(/permission/);
    await expect(asUser(api, a, (c) => c.query('SELECT * FROM app.claim_outbox(1)'))).rejects.toThrow(/permission/);
  });
  it('one event whose delivery throws is retried alone; the others are delivered', async () => {
    const c = await mk(); await consent(c);
    await add(a, b); await add(c, b); await reg(b, token('mixed'));
    await publish(a, (await draft(a))!); await publish(c, (await draft(c))!);
    let calls = 0;
    const flaky = { async send(m: readonly { token: string }[]) { if (calls++ === 0) throw new Error('network down'); return m.map(() => ({ ok: true as const })); } };
    expect(await deliverOutbox(api, flaky)).toBe(1);
    const left = (await owner.query('SELECT user_id, attempts, last_error FROM app.outbox_events WHERE delivered_at IS NULL')).rows;
    expect(left).toEqual([{ user_id: String(a), attempts: 1, last_error: 'network down' }]);
  });
  it('a push token belongs to whoever registered it last, ten at most per person', async () => {
    await reg(a, token('shared')); await reg(b, token('shared'));
    expect((await owner.query('SELECT user_id FROM app.push_tokens WHERE token=$1', [token('shared')])).rows[0].user_id).toBe(String(b));
    for (let i = 0; i < 12; i++) await reg(a, token(`many${i}`));
    expect((await owner.query('SELECT count(*)::int n FROM app.push_tokens WHERE user_id=$1', [a])).rows[0].n).toBe(10);
    await expect(reg(a, 'not-a-token')).rejects.toThrow(/check/);
  });
  it('a push token is tied to its session: another person\'s session or a dead one is refused', async () => {
    await expect(reg(a, token('theirs'), await session(b))).rejects.toThrow(/not your session/);
    await expect(reg(a, token('stale'), await session(a, false))).rejects.toThrow(/not your session/);
    await expect(asUser(api, a, (c) => c.query("SELECT app.register_push_token($1,'ios')", [token('old')]))).rejects.toThrow(/does not exist/);
  });
  it('a block stops pushes even if a circle row survived it (second layer, in case a bug ever left one)', async () => {
    const c = await mk(); await consent(c); await add(a, c); await reg(c, token('blockedfriend'));
    await asUser(api, a, (x) => x.query('SELECT app.block_user($1)', [c]));
    await owner.query('INSERT INTO app.inner_circle (owner_id, member_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [a, c]); // as a bug would
    await publish(a, (await draft(a))!);
    const push = memoryPush();
    await deliverOutbox(api, push);
    expect(push.sent.map((x) => x.token)).not.toContain(token('blockedfriend'));
  });
  it('review finding 1: when the session that registered a token ends, no push reaches that phone', async () => {
    const c = await mk(), d = await mk(), e = await mk(); await consent(c); await consent(d); await consent(e);
    await add(a, c); await add(a, d); await add(a, e); await reg(e, token('alive'));
    const expiring = await reg(c, token('expiring')), revoked = await reg(d, token('revoked'));
    // c's session expires (not yet purged); d's is ended (sign-out elsewhere, revocation): the row is deleted.
    await owner.query("UPDATE app.sessions SET expires_at = now() - interval '1 second' WHERE session_id=$1", [expiring]);
    await owner.query('DELETE FROM app.sessions WHERE session_id=$1', [revoked]);
    expect((await owner.query('SELECT 1 FROM app.push_tokens WHERE token=$1', [token('revoked')])).rowCount).toBe(0);
    await publish(a, (await draft(a))!);
    const push = memoryPush();
    await deliverOutbox(api, push);
    expect(push.sent.map((x) => x.token)).toEqual([token('alive')]); // the live session still gets it
  });
});

describe('wave 2A: replica seam and flags', () => {
  it('read-only work goes to the replica when one is configured, and cannot write there', async () => {
    const replica = new (api.constructor as typeof pg.Pool)({ host: db.dir, user: 'echo_api', database: 'postgres', application_name: 'replica' });
    try {
      const port = pgDatabase(api, replica), at = new Date();
      expect((await port.asUser(a, at, (c) => c.query("SELECT current_setting('application_name') n"), { readOnly: true })).rows[0].n).toBe('replica');
      expect((await port.asUser(a, at, (c) => c.query("SELECT current_setting('application_name') n"))).rows[0].n).not.toBe('replica');
      await expect(port.asUser(a, at, (c) => c.query('SELECT app.accept_terms(1)'), { readOnly: true })).rejects.toThrow(/read-only/);
      expect((await pgDatabase(api).asUser(a, at, (c) => c.query("SELECT current_setting('application_name') n"), { readOnly: true })).rows[0].n).not.toBe('replica');
    } finally { await replica.end(); }
  });
  it('flags default on (ADR 0015); only a moderator changes them, and each change is audited', async () => {
    expect((await asUser(api, a, (c) => c.query('SELECT * FROM app.flags()'))).rows.every((f) => f.enabled === true)).toBe(true);
    // A flag added later is on too, unless a moderator turns it off.
    expect((await owner.query("INSERT INTO app.feature_flags (name) VALUES ('FF_LATER_FEATURE') RETURNING enabled")).rows[0].enabled).toBe(true);
    await owner.query("DELETE FROM app.feature_flags WHERE name = 'FF_LATER_FEATURE'");
    await expect(asUser(api, a, (c) => c.query("SELECT app.set_flag('FF_TASTE_TWIN', false)"))).rejects.toThrow(/moderators only/);
    await owner.query('INSERT INTO app.moderators VALUES ($1)', [a]);
    await asUser(api, a, (c) => c.query("SELECT app.set_flag('FF_TASTE_TWIN', false)"));
    await expect(asUser(api, a, (c) => c.query("SELECT app.set_flag('FF_NOPE', false)"))).rejects.toThrow(/no such flag/);
    expect((await owner.query("SELECT enabled, updated_by FROM app.feature_flags WHERE name='FF_TASTE_TWIN'")).rows[0]).toEqual({ enabled: false, updated_by: String(a) });
    expect((await owner.query("SELECT action, payload FROM app.audit_chain WHERE stream='FLAGS' ORDER BY seq DESC LIMIT 1")).rows[0]).toEqual({ action: 'DISABLE', payload: { flag: 'FF_TASTE_TWIN' } });
    expect((await owner.query("SELECT app.audit_verify('FLAGS') ok")).rows[0].ok).toBe(true);
    await asUser(api, a, (c) => c.query("SELECT app.set_flag('FF_TASTE_TWIN', true)"));
  });
});
