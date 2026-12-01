import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { startPg } from '../../../db/test/pg.ts';
import { buildServer } from '../src/server.ts';

const NINE = new Date('2026-12-02T15:30:00Z'), EARLY = new Date('2026-12-02T10:00:00Z');
let clock = NINE;
let db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, app: ReturnType<typeof buildServer>, n = 0;
beforeAll(async () => { db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner'); app = buildServer({ pool, now: () => clock, devAuth: true }); }, 60_000);
afterAll(async () => { await app?.close(); await pool?.end(); await owner?.end(); db?.stop(); });
const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, token?: string, payload?: object, headers: Record<string, string> = {}) => {
  const r = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
  return { status: r.statusCode, headers: r.headers, body: r.body ? r.json() : null };
};
const user = async (consent = true) => {
  const u = (await call('POST', '/v1/dev/session', undefined, { handle: `t_${++n}`, country: 'IN' })).body as { userId: number; token: string };
  if (consent) await call('PUT', '/v1/privacy', u.token, { taste: true });
  return u;
};
const cap = (t: string, track = 'husn', title = 'Husn') => call('POST', '/v1/capture', t, { url: `https://open.spotify.com/track/${track}`, title });
const obsess = async (t: string) => { for (let i = 0; i < 6; i++) await cap(t, `warm${i}`, `Warm ${i}`); for (let i = 0; i < 7; i++) await cap(t); };
const drafts = async (t: string) => (await call('GET', '/v1/drafts', t)).body as { open: boolean; drafts: { draft_id: string; title: string }[] };

describe('daily loop', () => {
  it('capture to draft to collision', async () => {
    const a = await user(), b = await user();
    for (const u of [a, b]) {
      await obsess(u.token);
      const d = (await drafts(u.token)).drafts;
      expect(d.map((x) => x.title)).toEqual(['Husn']);
      expect((await call('POST', `/v1/drafts/${d[0]!.draft_id}/publish`, u.token, { theme: 'rings', take: '<b>x</b>' })).status).toBe(200);
    }
    expect((await call('GET', '/v1/feed', a.token)).body.items[0].kind).toBe('SINGLE_CARD');
    await call('PUT', `/v1/circle/${a.userId}`, b.token);
    const f = (await call('GET', '/v1/feed', a.token)).body.items;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: 'COLLISION_STACK', title: 'Husn' });
    expect(f[0].cards[0].proof).toBe('LOGGED');
  });
  it('routine sharing makes no draft', async () => {
    const a = await user();
    for (let i = 0; i < 15; i++) await cap(a.token, `r${i}`, `R ${i}`);
    expect((await drafts(a.token)).drafts).toEqual([]);
  });
  it('drafts stay closed before 9 PM local', async () => {
    const a = await user(); await obsess(a.token);
    const d = (await drafts(a.token)).drafts[0]!;
    clock = EARLY;
    expect(await drafts(a.token)).toEqual({ open: false, drafts: [] });
    expect((await call('POST', `/v1/drafts/${d.draft_id}/publish`, a.token, { theme: 'rings' })).body.error).toBe('OPENS_AT_9PM');
    clock = NINE;
  });
  it('concurrent captures keep the baseline consistent', async () => {
    const a = await user();
    const r = await Promise.all(Array.from({ length: 12 }, (_, i) => cap(a.token, `z${i}`, `Z ${i}`)));
    expect(new Set(r.map((x) => x.status))).toEqual(new Set([200]));
    expect((await owner.query('SELECT sample_count s FROM app.user_anomaly_baselines WHERE user_id=$1', [a.userId])).rows[0].s).toBe(12);
  });
});
describe('privacy', () => {
  it('blocked captures leave no row anywhere', async () => {
    const a = await user();
    const count = async () => (await owner.query('SELECT (SELECT count(*) FROM app.captures)+(SELECT count(*) FROM app.cultural_entities) n')).rows[0].n;
    const before = await count();
    for (const [url, title] of [['https://mybank.com/x', 'Statement'], ['https://tinder.com/a', 'X'], ['https://open.spotify.com/episode/1', 'Pod'], ['https://youtu.be/abcdef1', 'My therapy']])
      expect((await call('POST', '/v1/capture', a.token, { url, title })).status).toBe(422);
    expect(await count()).toBe(before);
  });
  it('needs consent and respects Ghost Mode', async () => {
    const a = await user(false);
    expect((await cap(a.token)).body.error).toBe('CONSENT_NEEDED');
    await call('PUT', '/v1/privacy', a.token, { taste: true, ghost: true });
    expect((await cap(a.token)).body.error).toBe('GHOST_MODE');
  });
  it('GPC overrides an ads opt-in', async () => {
    const a = await user();
    const r = await call('PUT', '/v1/privacy', a.token, { ads: true }, { 'sec-gpc': '1' });
    expect(r.body.ads).toBe(false);
    expect(r.headers['x-gpc-honored']).toBe('1');
  });
  it('another user cannot touch a draft', async () => {
    const a = await user(), b = await user(); await obsess(a.token);
    const d = (await drafts(a.token)).drafts[0]!.draft_id;
    expect((await call('DELETE', `/v1/drafts/${d}`, b.token)).status).toBe(404);
    expect((await call('POST', `/v1/drafts/${d}/publish`, b.token, { theme: 'rings' })).status).toBe(404);
    expect((await drafts(a.token)).drafts).toHaveLength(1);
  });
  it('nobody else chooses the title on my card', async () => {
    const x = await user(), a = await user();
    await cap(x.token, 'shared1', 'Rude title');
    for (let i = 0; i < 6; i++) await cap(a.token, `wt${i}`, `W ${i}`);
    for (let i = 0; i < 7; i++) await cap(a.token, 'shared1', 'Real title');
    expect((await drafts(a.token)).drafts[0]!.title).toBe('Real title');
  });
  it('export holds only my rows; deletion ends the session', async () => {
    const a = await user(), b = await user(); await obsess(a.token); await cap(b.token, 'bsecret', 'B only');
    const e = (await call('GET', '/v1/export', a.token)).body;
    expect(e.captures).toHaveLength(13);
    expect(JSON.stringify(e)).not.toContain('B only');
    expect((await call('DELETE', '/v1/me', a.token)).status).toBe(204);
    expect((await call('GET', '/v1/export', a.token)).status).toBe(401);
  });
});
describe('edge', () => {
  it('rejects bad tokens, bodies and ids', async () => {
    const a = await user();
    for (const t of [undefined, 'x', 'A'.repeat(43)]) expect((await call('GET', '/v1/drafts', t)).status).toBe(401);
    expect((await call('POST', '/v1/capture', a.token, { url: 'https://x', title: 'a', category: 'MUSIC' })).status).toBe(400);
    expect((await call('DELETE', "/v1/drafts/1%20OR%201=1", a.token)).status).toBe(400);
    expect((await call('PUT', '/v1/circle/999999', a.token)).status).toBe(404);
  });
  it('has no dev sign-in unless enabled', async () => {
    const prod = buildServer({ pool });
    expect((await prod.inject({ method: 'POST', url: '/v1/dev/session', payload: { handle: 'abc', country: 'IN' } })).statusCode).toBe(404);
    await prod.close();
  });
});
