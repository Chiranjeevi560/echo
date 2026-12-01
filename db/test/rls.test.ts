import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { startPg } from './pg.ts';
import { asUser } from '../../apps/api/src/rlsContext.ts';

let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool;
let a: number, b: number, n = 0;
beforeAll(async () => { db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api'); }, 60_000);
afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });
const mk = async () => Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata') id", [`u_${++n}`])).rows[0].id);
const consent = (u: number) => asUser(api, u, (c) => c.query('SELECT app.set_privacy(false,true,false)'));
const draft = (u: number, slug = 'x/1') => asUser(api, u, async (c) => {
  const e = (await c.query("SELECT app.upsert_entity('MUSIC',$1,'https://x') id", [slug])).rows[0].id;
  const r = (await c.query("SELECT app.create_draft($1,'OBSESSION_STREAK',3,'LOGGED','Husn','{}') id", [e])).rows[0].id;
  return r === null ? null : Number(r);
});
const publish = (u: number, d: number) => asUser(api, u, (c) => c.query("SELECT app.publish_draft($1,'hi','rings') id", [d]));
beforeEach(async () => { a = await mk(); b = await mk(); await consent(a); await consent(b); });

describe('roles', () => {
  it('neither request role can bypass RLS', async () => {
    const r = await owner.query("SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname LIKE 'echo_%'");
    expect(r.rows).toHaveLength(2);
    for (const x of r.rows) expect([x.rolsuper, x.rolbypassrls]).toEqual([false, false]);
  });
  it('every table has RLS forced', async () => {
    const r = await owner.query("SELECT relname FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='app' AND relkind='r' AND NOT (relrowsecurity AND relforcerowsecurity)");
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
    await asUser(api, b, (c) => c.query('INSERT INTO app.inner_circle VALUES ($1,$2)', [b, a]));
    expect(await see()).toBe(0);
    await asUser(api, a, (c) => c.query('INSERT INTO app.inner_circle VALUES ($1,$2)', [a, b]));
    expect(await see()).toBe(1);
    await expect(asUser(api, b, (c) => c.query('INSERT INTO app.inner_circle VALUES ($1,$2)', [a, n]))).rejects.toThrow(/row-level security/);
  });
});
describe('consent, ghost mode and erasure', () => {
  it('ghost mode and missing consent stop collection in the database', async () => {
    const c0 = await mk();
    expect(await draft(c0)).toBeNull();
    await asUser(api, a, (c) => c.query('SELECT app.set_privacy(true,null,null)'));
    expect(await draft(a)).toBeNull();
    const ent = (await owner.query('SELECT entity_id FROM app.cultural_entities LIMIT 1')).rows[0].entity_id;
    await expect(asUser(api, a, (c) => c.query("INSERT INTO app.captures(user_id,entity_id,proof,title,intensity) VALUES ($1,$2,'LOGGED','t',1)", [a, ent]))).rejects.toThrow(/row-level security/);
  });
  it('withdrawing consent deletes what it covered', async () => {
    await draft(a);
    await asUser(api, a, (c) => c.query('SELECT app.set_privacy(null,false,null)'));
    for (const t of ['draft_inbox', 'draft_seen', 'captures'])
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [a])).rowCount).toBe(0);
  });
  it('erasure removes every row for the user', async () => {
    await publish(a, (await draft(a, 'e/1'))!); await draft(a, 'e/2');
    await asUser(api, a, (c) => c.query('SELECT app.delete_me()'));
    for (const t of ['users', 'captures', 'draft_inbox', 'published_cards', 'publish_days', 'user_anomaly_baselines'])
      expect((await owner.query(`SELECT 1 FROM app.${t} WHERE user_id=$1`, [a])).rowCount).toBe(0);
    expect((await owner.query('SELECT 1 FROM app.users WHERE user_id=$1', [b])).rowCount).toBe(1);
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
