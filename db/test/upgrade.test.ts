import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg } from './pg.ts';

// Expand-and-contract gate (D04-02): a migration must apply to a database that already holds data from the version
// before it, keep every row, and leave the system working. Data goes in through the app's own functions.
// Run for the newest migration and for each listed one whose data step would otherwise go untested once a later
// migration exists (0007 backfills event_ids from the old events table; found by mutation, CI run 47129976674;
// 0010 turns on every flag no moderator set, and must keep a moderator's off, review of Wave 2C, finding 2).
const NEWEST = 'newest', FLAGS_ON = '0010_flags_default_on.sql';
for (const target of ['0007_platform.sql', FLAGS_ON, NEWEST]) {
  let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool, applied: string[];
  const counts = async () => Object.fromEntries((await owner.query(`SELECT t, n::int n FROM (SELECT 'users' t, count(*) n FROM app.users UNION ALL SELECT 'captures', count(*) FROM app.captures
    UNION ALL SELECT 'published_cards', count(*) FROM app.published_cards UNION ALL SELECT 'thread_messages', count(*) FROM app.thread_messages
    UNION ALL SELECT 'events', count(*) FROM app.user_behavior_events UNION ALL SELECT 'devices', count(*) FROM app.devices UNION ALL SELECT 'inner_circle', count(*) FROM app.inner_circle) x`)).rows.map((r) => [r.t, r.n]));
  let before: Record<string, number>;
  const ids: number[] = [], eventIds: string[] = [];

  describe(`upgrading a populated database to ${target === NEWEST ? 'the newest migration' : target}`, () => {
    beforeAll(async () => {
      db = startPg(); owner = db.pool('owner'); api = db.pool('echo_api');
      applied = await db.migrate((f, i, all) => f < (target === NEWEST ? all.at(-1)! : target));
      for (let k = 0; k < 3; k++) {
        const u = Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [`up_${k}`])).rows[0].id);
        ids.push(u);
        await asUser(api, u, (c) => c.query('SELECT app.set_privacy($1,false)', [{ taste: true }]));
      }
      for (const [i, u] of ids.entries()) {
        const evs = Array.from({ length: 25 }, (_, j) => ({ event_id: randomUUID(), type: 'TAP', surface: 'feed', sensitive: false, occurred_at: new Date(Date.now() - j * 3_600_000) }));
        eventIds.push(...evs.map((e) => e.event_id));
        await asUser(api, u, async (c) => {
          await c.query("SELECT app.ingest_events($1,1,'APP',$2::uuid,'Mac','IN')", [JSON.stringify(evs), `22222222-2222-4222-8222-22222222222${i}`]);
          const e = (await c.query("SELECT app.upsert_entity('MUSIC','track/up','https://open.spotify.com/track/up') id")).rows[0].id;
          await c.query("INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source) VALUES ($1,$2,'LOGGED','Up',1,false,'APP')", [u, e]);
          const d = (await c.query("SELECT app.create_draft($1,'OBSESSION_STREAK',3,'LOGGED','Up','{}') id", [e])).rows[0].id;
          await c.query("SELECT app.publish_draft($1,'x','rings')", [d]);
        }, new Date());
      }
      const h = async (u: number) => (await owner.query('SELECT handle FROM app.users WHERE user_id=$1', [u])).rows[0].handle;
      await asUser(api, ids[0]!, async (c) => c.query('SELECT app.add_to_circle($1)', [await h(ids[1]!)]));
      await asUser(api, ids[1]!, async (c) => c.query("INSERT INTO app.thread_messages (entity_id, user_id, body) SELECT entity_id, app.uid(), 'before' FROM app.published_cards LIMIT 1"));
      if (target !== '0007_platform.sql' && (target !== NEWEST || applied.some((f) => f >= FLAGS_ON))) {
        // A moderator pulls one kill switch, then erases their account, so the row's updated_by is cleared: the flag
        // must still read as set by a moderator (the audit stream keeps it) and stay off through 0010.
        const m = Number((await api.query("SELECT app.create_user('up_mod','IN','Asia/Kolkata',true,1) id")).rows[0].id);
        await owner.query('INSERT INTO app.moderators VALUES ($1)', [m]);
        await asUser(api, m, (c) => c.query("SELECT app.set_flag('FF_TASTE_TWIN', false)"));
        await asUser(api, m, (c) => c.query('SELECT app.delete_me()'));
        expect((await owner.query("SELECT enabled, updated_by FROM app.feature_flags WHERE name='FF_TASTE_TWIN'")).rows[0]).toEqual({ enabled: false, updated_by: null });
      }
      before = await counts();
      applied.push(...await db.migrate((f, i, all) => f === (target === NEWEST ? all.at(-1)! : target)));
    }, 120_000);
    afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });
    it('applies every migration, the newest last', () => expect(applied.at(-1)).toBe(target === NEWEST ? applied.at(-1) : target));
    it('keeps every row', async () => {
      expect(before.events).toBe(75);
      expect(await counts()).toEqual(before);
      expect((await owner.query('SELECT count(*)::int n FROM app.user_behavior_events WHERE event_id = ANY($1::uuid[])', [eventIds])).rows[0].n).toBe(75);
    });
    it('keeps working after the upgrade: resends stay deduplicated, new writes succeed, privacy still holds', async () => {
      const [a, b] = ids as [number, number];
      const again = [{ event_id: eventIds[0], type: 'TAP', surface: 'feed', sensitive: false, occurred_at: new Date() }];
      expect((await asUser(api, a, (c) => c.query("SELECT app.ingest_events($1,1,'APP',NULL,'Mac','IN') n", [JSON.stringify(again)]))).rows[0].n).toBe(0);
      expect((await asUser(api, a, (c) => c.query("SELECT app.ingest_events($1,1,'APP',NULL,'Mac','IN') n", [JSON.stringify([{ ...again[0], event_id: randomUUID() }])]))).rows[0].n).toBe(1);
      await asUser(api, b, async (c) => expect((await c.query('SELECT count(*)::int n FROM app.user_behavior_events')).rows[0].n).toBe(25));
      const exported = (await asUser(api, a, (c) => c.query('SELECT app.export_me() e'))).rows[0].e;
      expect(exported.user_behavior_events).toHaveLength(26);
      expect((await owner.query("SELECT app.audit_verify('ERASURE') ok")).rows[0].ok).toBe(true);
    });
    if (target === FLAGS_ON) it("turns on every flag no moderator set, keeps a moderator's off, and audits each change", async () => {
      expect(Object.fromEntries((await owner.query('SELECT name, enabled FROM app.feature_flags')).rows.map((r) => [r.name, r.enabled]))).toEqual({
        FF_ADS_SERVING: true, FF_ADS_AUDIENCES: true, FF_ADS_RETARGETING: true, FF_ADS_PARTNER_EXCHANGE: true, FF_TASTE_TWIN: false, FF_CULTURE_RADAR: true });
      const log = (await owner.query("SELECT action, payload FROM app.audit_chain WHERE stream='FLAGS' ORDER BY seq")).rows;
      expect(log).toEqual([{ action: 'DISABLE', payload: { flag: 'FF_TASTE_TWIN' } },
        ...['FF_ADS_AUDIENCES', 'FF_ADS_PARTNER_EXCHANGE', 'FF_ADS_RETARGETING', 'FF_ADS_SERVING', 'FF_CULTURE_RADAR']
          .map((flag) => ({ action: 'ENABLE', payload: { flag, by: 'migration 0010_flags_default_on' } }))]);
      expect((await owner.query("SELECT app.audit_verify('FLAGS') ok")).rows[0].ok).toBe(true);
    });
  });
}
