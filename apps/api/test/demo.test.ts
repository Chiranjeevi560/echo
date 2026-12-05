// Local demo mode (owner decision 2026-12-05, Wave 5A). Three rules, each tested here or in the browser tests:
// it runs only on the local development server; the production server refuses to start with it; every screen it
// fills says "Demo data" (the server marks /v1/me; e2e/web.spec.ts and apps/mobile/test check the label).
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPg } from '../../../db/test/pg.ts';
import { demoSeed } from '../../../db/demo.ts';
import { atLocal, DEMO_ZONE, demoClock, demoDecision } from '../src/domain/demo.ts';
import { isDraftHour } from '../src/domain/draftHour.ts';
import { buildServer } from '../src/infrastructure/http/server.ts';

const ORIGIN = 'http://localhost:3000';
describe('demo mode can never reach production', () => {
  it.each([
    [{}, false, false], [{}, true, false], [{ ECHO_DEMO: '0' }, true, false], [{ ECHO_DEMO: '1', NODE_ENV: 'development' }, true, true],
  ])('%o with development sign-in %s -> %s', (env, dev, on) => expect(demoDecision(env, dev)).toBe(on));
  it.each([
    [{ ECHO_DEMO: '1', NODE_ENV: 'development' }, false], [{ ECHO_DEMO: '1' }, false], [{ ECHO_DEMO: '1', NODE_ENV: 'production' }, true],
  ])('refuses %o with development sign-in %s', (env, dev) => expect(() => demoDecision(env, dev)).toThrow(/ECHO_DEMO needs development sign-in/));
  const start = (env: Record<string, string>) => spawnSync(process.execPath, ['apps/api/src/main.ts'], { encoding: 'utf8', timeout: 20_000,
    env: { PATH: process.env.PATH!, ECHO_ORIGIN: 'http://localhost:3998', DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none', PORT: '3998', ...env } });
  it.each([['production', {}], ['', {}], ['development', {}], ['production', { ECHO_DEV_AUTH: '0' }]])('the real server refuses to start with ECHO_DEMO=1, NODE_ENV=%s %o', (NODE_ENV, extra) => {
    const r = start({ NODE_ENV, ECHO_DEMO: '1', ...extra });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/ECHO_DEMO needs development sign-in/);
  });
  it('only main.ts loads the sample world, and only after demoDecision', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === 'node_modules' || f === 'dist') continue; if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx|js)$/.test(p)) files.push(p); } };
    for (const d of ['apps', 'packages']) walk(d);
    // Tests may load it; shipped code (everything outside test folders) may not, except main.ts.
    const users = files.filter((f) => !/\/test\//.test(f) && /db\/demo(\.ts)?['"]/.test(readFileSync(f, 'utf8')));
    expect(users).toEqual(['apps/api/src/main.ts']);
    const main = readFileSync('apps/api/src/main.ts', 'utf8');
    expect(main).toMatch(/const demo = demoDecision\(process\.env, devAuth\) \? \{ clock: demoClock\(\), seed: \(await import\('\.\.\/\.\.\/\.\.\/db\/demo\.ts'\)\)\.demoSeed \} : undefined;/);
  });
});

describe('the demo clock', () => {
  const real = new Date('2026-12-05T06:00:00Z');
  it('places a local time on the right instant', () => {
    expect(atLocal(DEMO_ZONE, real, 21, 5).toISOString()).toBe('2026-12-05T15:35:00.000Z');
    expect(atLocal(DEMO_ZONE, real, 12, 0, -1).toISOString()).toBe('2026-12-04T06:30:00.000Z');
    expect(atLocal('America/New_York', new Date('2026-07-01T12:00:00Z'), 21, 0).toISOString()).toBe('2026-07-02T01:00:00.000Z');
  });
  it('switches between before and at 9 PM, and runs at real speed', async () => {
    let t = real.getTime();
    const c = demoClock(() => new Date(t));
    expect(isDraftHour(DEMO_ZONE, c.now())).toBe(true);
    c.set('before');
    expect(isDraftHour(DEMO_ZONE, c.now())).toBe(false);
    t += 60_000;
    expect(c.now().toISOString()).toBe('2026-12-05T15:01:00.000Z');
    expect(await c.during(-1, 12, 0, async () => c.now().toISOString())).toBe('2026-12-04T06:30:00.000Z');
    expect(c.now().toISOString()).toBe('2026-12-05T15:01:00.000Z');
  });
});

describe('the demo server', () => {
  let db: ReturnType<typeof startPg>, pool: pg.Pool, off: ReturnType<typeof buildServer>, on: ReturnType<typeof buildServer>;
  const clock = demoClock();
  beforeAll(async () => {
    db = startPg(); await db.migrate(); pool = db.pool('echo_api');
    off = buildServer({ pool, origin: ORIGIN, devAuth: true });
    on = buildServer({ pool, origin: ORIGIN, devAuth: true, demo: { clock, seed: demoSeed }, now: clock.now });
  }, 60_000);
  afterAll(async () => { await off?.close(); await on?.close(); await pool?.end(); db?.stop(); });
  const signUp = async (app: ReturnType<typeof buildServer>, handle: string) =>
    (await app.inject({ method: 'POST', url: '/v1/dev/session', payload: { handle, country: 'IN', adult: true, terms: 1, client: 'mobile' } })).json().token as string;
  const get = async (app: ReturnType<typeof buildServer>, token: string, url: string) => (await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } })).json();

  it('without demo mode there is no sample data, no switch and no demo mark', async () => {
    const t = await signUp(off, 'plain_one');
    expect(await get(off, t, '/v1/me')).not.toHaveProperty('demo');
    expect((await get(off, t, '/v1/circle')).people).toEqual([]);
    expect((await get(off, t, '/v1/feed?limit=20')).items).toEqual([]);
    expect((await off.inject({ method: 'PUT', url: '/v1/demo/clock', headers: { authorization: `Bearer ${t}` }, payload: { at: 'before' } })).statusCode).toBe(404);
  });

  it('a new account on the demo server sees friends, a collision with its thread, Ghost Mode and drafts, and the switch works', async () => {
    const t = await signUp(on, 'owner_one');
    expect((await get(on, t, '/v1/me')).demo).toEqual({ at: 'at' });
    expect((await get(on, t, '/v1/circle')).people.map((p: { handle: string }) => p.handle)).toEqual(['ira', 'kabir', 'meera', 'zoya']);
    const feed = (await get(on, t, '/v1/feed?limit=20')).items as { kind: string; entityId: number; cards: { who: string }[] }[];
    const both = feed.find((i) => i.kind === 'COLLISION_STACK')!;
    expect(both.cards.map((c) => c.who).sort()).toEqual(['You', 'meera']);
    expect((await get(on, t, `/v1/threads/${both.entityId}`)).messages).toHaveLength(1);
    expect(feed.length).toBe(4);
    const drafts = await get(on, t, '/v1/drafts');
    expect(drafts.open).toBe(true);
    expect(drafts.drafts.length).toBe(2);
    expect((await get(on, t, '/v1/log')).items.length).toBeGreaterThan(20);
    // Zoya turned on Ghost Mode: what she posted stays, nothing new is recorded.
    const owner = db.pool('owner');
    expect((await owner.query("SELECT ghost_mode FROM app.users WHERE handle = 'zoya'")).rows[0].ghost_mode).toBe(true);
    await owner.end();
    const put = await on.inject({ method: 'PUT', url: '/v1/demo/clock', headers: { authorization: `Bearer ${t}` }, payload: { at: 'before' } });
    expect(put.json()).toEqual({ at: 'before' });
    expect(await get(on, t, '/v1/drafts')).toMatchObject({ open: false, drafts: [] });
    expect((await get(on, t, '/v1/me')).demo).toEqual({ at: 'before' });
    expect((await on.inject({ method: 'PUT', url: '/v1/demo/clock', headers: { authorization: `Bearer ${t}` }, payload: { at: 'noon' } })).statusCode).toBe(400);
    expect((await on.inject({ method: 'PUT', url: '/v1/demo/clock', payload: { at: 'at' } })).statusCode).toBe(401);
    clock.set('at');
    // A second account joins the same world: Meera does not say the same thing twice.
    const t2 = await signUp(on, 'owner_two');
    const both2 = ((await get(on, t2, '/v1/feed?limit=20')).items as { kind: string; entityId: number }[]).find((i) => i.kind === 'COLLISION_STACK')!;
    expect((await get(on, t2, `/v1/threads/${both2.entityId}`)).messages).toHaveLength(1);
  }, 60_000);
});
