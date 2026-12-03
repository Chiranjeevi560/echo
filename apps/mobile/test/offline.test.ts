/* The offline store and outbox (D02-08, D02-09), run against Node's own SQLite rather than a mock. On the phone the
   same SQL runs inside SQLCipher; the encryption itself is checked by the CI native check (SQLCipher on in both
   builds) and by the fail-closed test below, and on a device by the Maestro offline flow. */
import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import { migrate, readSnapshot, saveSnapshot, SCHEMA, SCHEMA_VERSION, serialize, wipe, type LocalDb, type Query } from '../src/offline/db';
import { keyPragma, requireCipher } from '../src/offline/cipher';
import { backoff, HELD_LIMIT_MS, HELD_WARN_MS, KEY_LIFETIME_MS, Outbox, retryable, type Method, type Send } from '../src/offline/outbox';

/** Node's SQLite behind the same serialize() the phone uses; `raw` is the bare connection, for tests to inspect. */
const rawOf = (d: DatabaseSync): Query => ({
  exec: async (sql) => { d.exec(sql); },
  run: async (sql, p = []) => ({ changes: Number(d.prepare(sql).run(...p).changes) }),
  all: async <T,>(sql: string, p: (string | number | null)[] = []) => d.prepare(sql).all(...p) as T[],
});
function nodeDb(): LocalDb {
  const d = new DatabaseSync(':memory:');
  d.exec(SCHEMA); d.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return serialize(rawOf(d));
}
const A = '101', B = '202';
/** An outbox used by one signed-in person, A (most tests are about one person). */
function box(db: LocalDb, newKey: () => string, now?: () => number) {
  const o = new Outbox(db, newKey, now);
  return { db, enqueue: (m: Method, p: string, b: unknown, l?: string) => o.enqueue(A, m, p, b, l), replay: (s: Send) => o.replay(s, () => A), pending: () => o.pending() };
}
let n = 0;
const key = () => `k${String(++n).padStart(20, '0')}`;
const err = (status: number) => Object.assign(new Error(`E${status}`), { status });
/** A server that applies each idempotency key once, like apps/api (idempotency.ts). */
function server() {
  const applied = new Map<string, string>(), calls: { path: string; key: string }[] = [];
  return { applied, calls, send: async (_m: Method, path: string, _b: unknown, h: Record<string, string>) => { calls.push({ path, key: h['idempotency-key']! }); if (!applied.has(h['idempotency-key']!)) applied.set(h['idempotency-key']!, path); } };
}

describe('outbox', () => {
  it('a local write takes well under a frame (16 ms)', async () => {
    const o = box(nodeDb(), key), times: number[] = [];
    for (let i = 0; i < 300; i++) { const t = performance.now(); await o.enqueue('POST', '/v1/capture', { url: `https://a.co/${i}`, title: 't' }); times.push(performance.now() - t); }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(16);
  });
  it('replays in order, each with the key it was given when queued', async () => {
    const o = box(nodeDb(), key), s = server();
    const a = await o.enqueue('POST', '/v1/capture', { n: 1 }), b = await o.enqueue('DELETE', '/v1/captures/9', undefined);
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 2, waiting: 0 });
    expect(s.calls).toEqual([{ path: '/v1/capture', key: a.idem_key }, { path: '/v1/captures/9', key: b.idem_key }]);
  });
  it('offline: keeps the item, backs off, and later sends it with the same key', async () => {
    let now = 1_000_000; const o = box(nodeDb(), key, () => now), s = server();
    const a = await o.enqueue('POST', '/v1/capture', { n: 1 });
    await expect(o.replay(async () => { throw err(0); })).resolves.toMatchObject({ sent: 0, waiting: 1 });
    const [p] = await o.pending();
    expect(p).toMatchObject({ attempts: 1, next_at: now + backoff(1), last_error: 'E0' });
    await o.replay(s.send); expect(s.calls).toHaveLength(0); // not due yet
    now += backoff(1);
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 1, waiting: 0 });
    expect(s.calls).toEqual([{ path: '/v1/capture', key: a.idem_key }]);
  });
  it('a lost response is harmless: the retry carries the same key, so the server applies it once', async () => {
    const o = box(nodeDb(), key), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    await o.replay(async (...args) => { await s.send(...args); throw err(0); }); // applied, but the phone never heard back
    let now = Date.now() + 10 * 60_000; const later = box(o.db, key, () => now);
    await later.replay(s.send);
    expect(s.calls).toHaveLength(2); expect(new Set(s.calls.map((c) => c.key)).size).toBe(1); expect(s.applied.size).toBe(1);
    now += 1;
  });
  it('stops at the first failure, so a later change never overtakes an earlier one', async () => {
    const o = box(nodeDb(), key), seen: string[] = [];
    await o.enqueue('POST', '/v1/capture', { n: 1 }); await o.enqueue('DELETE', '/v1/captures/1', undefined);
    await o.replay(async (_m, path) => { seen.push(path); throw err(503); });
    expect(seen).toEqual(['/v1/capture']);
  });
  it('drops what the server refuses for good (4xx), reports it, and carries on', async () => {
    const o = box(nodeDb(), key), s = server();
    await o.enqueue('POST', '/v1/capture', { bad: true }, 'Bad link'); await o.enqueue('POST', '/v1/capture', { n: 2 });
    const r = await o.replay(async (m, p, b, h) => { if ((b as { bad?: boolean }).bad) throw err(422); return s.send(m, p, b, h); });
    expect(r.rejected.map((i) => i.label)).toEqual(['Bad link']); expect(r.sent).toBe(1); expect(r.waiting).toBe(0);
  });
  it.each([[0, true], [401, true], [408, true], [409, true], [429, true], [500, true], [503, true], [400, false], [403, false], [404, false], [422, false]])('status %i is retried: %s', (s, want) => expect(retryable(s)).toBe(want));
  it('two replays at once share one run: nothing is sent twice', async () => {
    const o = box(nodeDb(), key), s = server();
    for (let i = 0; i < 5; i++) await o.enqueue('POST', '/v1/capture', { i });
    await Promise.all([o.replay(s.send), o.replay(s.send), o.replay(s.send)]);
    expect(s.calls).toHaveLength(5);
  });
  it.each([408, 409, 500, 503])('23 hours after the server may have applied it (status %i), an item is given up, never sent again', async (status) => {
    let now = 0; const o = box(nodeDb(), key, () => now), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 }, 'Old');
    now = 5 * 3_600_000; await o.replay(async () => { throw err(status); });
    expect((await o.pending())[0]!.reached_at).toBe(now);
    now += 23 * 3_600_000; await expect(o.replay(async () => { throw err(status); })).resolves.toMatchObject({ expired: [] }); // exactly 23 h: kept
    now += 1;
    const r = await o.replay(s.send);
    expect(r.expired.map((i) => i.label)).toEqual(['Old']); expect(s.calls).toHaveLength(0); expect(r.waiting).toBe(0);
  });
  it.each([0, 401, 429, 425])('status %i proves nothing reached the server: the 23-hour clock does not start', async (status) => {
    let now = 0; const o = box(nodeDb(), key, () => now), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    await o.replay(async () => { throw err(status); });
    expect((await o.pending())[0]!.reached_at).toBeNull();
    now = 3 * KEY_LIFETIME_MS;
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 1, expired: [] });
  });
  it('the clock starts when the server may first have applied it, not when it was queued offline', async () => {
    let now = 0; const o = box(nodeDb(), key, () => now);
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    now = 3 * 86_400_000; await o.replay(async () => { throw err(503); }); // back online after 3 days, server busy
    now += 60 * 60_000;
    await expect(o.replay(async () => undefined)).resolves.toMatchObject({ sent: 1, expired: [] });
  });
  it('an item never sent waits as long as it needs: it cannot have reached the server', async () => {
    let now = 0; const o = box(nodeDb(), key, () => now), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    now = 3 * KEY_LIFETIME_MS;
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 1, expired: [] });
  });
  it('the store refuses anything that is not an API change', async () => {
    const db = nodeDb();
    await expect(db.run("INSERT INTO outbox (owner, idem_key, method, path, created_at) VALUES ('1', 'kkkkkkkkkkkkkkkkkk', 'GET', '/v1/me', 0)")).rejects.toThrow(/CHECK/);
    await expect(db.run("INSERT INTO outbox (owner, idem_key, method, path, created_at) VALUES ('1', 'kkkkkkkkkkkkkkkkkk', 'POST', 'https://evil.example/x', 0)")).rejects.toThrow(/CHECK/);
    await expect(box(db, () => 'short').enqueue('POST', '/v1/capture', {})).rejects.toThrow(/idempotency key/);
  });
  it('property: under any mix of outcomes each change is sent at most once per key, in order, or still waiting', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('ok', 'offline', 'busy', 'refuse', 'lost'), { minLength: 1, maxLength: 40 }), fc.integer({ min: 1, max: 8 }), async (outcomes, items) => {
      let now = 0, i = 0; const o = box(nodeDb(), key, () => now), s = server(), refused = new Set<string>();
      const queued = []; for (let k = 0; k < items; k++) queued.push((await o.enqueue('POST', '/v1/capture', { k })).idem_key);
      const send = async (m: Method, p: string, b: unknown, h: Record<string, string>) => {
        const out = outcomes[i++ % outcomes.length];
        if (out === 'offline') throw err(0); if (out === 'busy') throw err(503); if (out === 'refuse') { refused.add(h['idempotency-key']!); throw err(400); }
        await s.send(m, p, b, h); if (out === 'lost') throw err(0);
      };
      for (let round = 0; round < 60; round++) { await o.replay(send); now += 6 * 60_000; }
      const left = (await o.pending()).map((x) => x.idem_key), applied = [...s.applied.keys()];
      for (const k of queued) expect([s.applied.has(k), refused.has(k) && !s.applied.has(k), left.includes(k)].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      expect(applied).toEqual(queued.filter((k) => s.applied.has(k))); // applied in the order queued
    }), { numRuns: 60 });
  });
});

describe('snapshots: drafts and the feed readable in airplane mode', () => {
  it('keeps the last good copy and wipes everything on sign-out', async () => {
    const db = nodeDb(), o = box(db, key);
    await saveSnapshot(db, A, 'drafts', { drafts: [1] }, 5); await saveSnapshot(db, A, 'drafts', { drafts: [1, 2] }, 9);
    await expect(readSnapshot(db, A, 'drafts')).resolves.toEqual({ data: { drafts: [1, 2] }, savedAt: 9 });
    await o.enqueue('POST', '/v1/capture', {});
    await wipe(db);
    await expect(readSnapshot(db, A, 'drafts')).resolves.toBeNull(); await expect(o.pending()).resolves.toEqual([]);
  });
  it('one person\'s saved screens are never read as another\'s', async () => {
    const db = nodeDb();
    await saveSnapshot(db, A, 'drafts', { drafts: ['A private draft'] });
    await expect(readSnapshot(db, B, 'drafts')).resolves.toBeNull();
  });
});

describe('encryption fails closed', () => {
  it('the key is raw hex only, so nothing can be smuggled into the PRAGMA', () => {
    expect(keyPragma('a'.repeat(64))).toBe(`PRAGMA key = "x'${'a'.repeat(64)}'";`);
    for (const bad of ['a'.repeat(63), 'g'.repeat(64), `${'a'.repeat(62)}'"`, '']) expect(() => keyPragma(bad)).toThrow();
  });
  it('a build without SQLCipher (plain SQLite answers cipher_version with nothing) refuses to open', async () => {
    const plain = new DatabaseSync(':memory:');
    await expect(requireCipher(async (sql) => plain.prepare(sql).all() as Record<string, unknown>[])).rejects.toThrow(/SQLCipher/);
    await expect(requireCipher(async () => [{ cipher_version: '' }])).rejects.toThrow(/SQLCipher/); // a row with an empty version
    await expect(requireCipher(async () => [{ cipher_version: '4.6.1 community' }])).resolves.toBe('4.6.1 community');
  });
});

/* Review finding 1, reproduced with the reviewer's own steps: A's capture is queued while A's session has expired
   (401), then B signs in on the same phone and the outbox replays. Before that fix the server saw
   "B <- /v1/captures {A's capture}" and B, offline, saw A's cached drafts.
   Owner decision, 2026-12-04 (review of the fixes, finding 4): the expired person's captures are kept, tagged with
   their user id, and sent only once the same person signs in again; never under another account. */
describe('a session that ends with a 401: A\'s captures wait for A, and never go to B', () => {
  async function reviewerSteps(db: LocalDb, wipeOnExpiry: boolean) {
    let t = 1_000_000, token = 'A', who: string | null = A; const ob = new Outbox(db, key, () => t), saved: string[] = [];
    const send: Send = async (_m, path, body) => { if (token === 'expired') throw err(401); saved.push(`${token} <- ${path} ${JSON.stringify(body)}`); };
    await saveSnapshot(db, A, 'drafts', { drafts: ['A private draft'] });
    token = 'expired';
    await ob.enqueue(A, 'POST', '/v1/capture', { title: "A's capture", url: 'https://example.com/a' });
    await ob.replay(send, () => who);                                       // 401: the item stays, and is not an attempt
    who = null; if (wipeOnExpiry) await wipe(db, { owner: A, keepCaptures: true }, t); // what endSession('EXPIRED') does
    token = 'B'; who = B; t += 60_000;                                      // B signs in on the same phone
    const r = await ob.replay(send, () => who);
    const out = { saved: [...saved], r, drafts: await readSnapshot(db, B, 'drafts'), aDrafts: await readSnapshot(db, A, 'drafts'), left: await ob.pending(), heldForB: await ob.heldCaptures(B) };
    token = 'A'; who = A; t += 2 * 86_400_000;                              // two days later, A signs in again
    const back = await ob.replay(send, () => who);
    return { ...out, back, savedAfter: saved, leftAfter: await ob.pending() };
  }
  it('with the expiry wipe: nothing of A goes to B or is shown to B; A\'s capture waits, and is sent when A is back', async () => {
    const out = await reviewerSteps(nodeDb(), true);
    expect(out.saved).toEqual([]); expect(out.r).toMatchObject({ sent: 0, held: 1 }); expect(out.drafts).toBeNull(); expect(out.aDrafts).toBeNull();
    expect(out.left.map((i) => [i.owner, i.attempts])).toEqual([[A, 0]]); expect(out.heldForB).toMatchObject({ count: 1, endingSoon: 0 });
    expect(out.back).toMatchObject({ sent: 1, expired: [] }); // two days on, still sent: the 401 did not start the 23-hour clock
    expect(out.savedAfter).toEqual([`A <- /v1/capture {"title":"A's capture","url":"https://example.com/a"}`]); expect(out.leftAfter).toEqual([]);
  });
  it('even if the wipe never ran (a crash), A\'s items are never sent under B, and still reach A later', async () => {
    const out = await reviewerSteps(nodeDb(), false);
    expect(out.saved).toEqual([]); expect(out.r.held).toBe(1); expect(out.drafts).toBeNull();
    expect(out.savedAfter).toHaveLength(1); expect(out.savedAfter[0]).toMatch(/^A <- /);
  });
  it('property: whatever the order of people and sessions, no item is ever sent under anyone but its owner', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.record({ who: fc.constantFrom(A, B, null), queue: fc.boolean(), expire: fc.boolean() }), { minLength: 1, maxLength: 12 }), async (steps) => {
      const db = nodeDb(), ob = new Outbox(db, key), sent: { as: string; owner: string }[] = [];
      for (const s of steps) {
        const owners = new Map((await ob.pending()).map((i) => [i.idem_key, i.owner]));
        if (s.queue && s.who) await ob.enqueue(s.who, 'POST', '/v1/capture', { by: s.who });
        if (s.expire && s.who) await wipe(db, { owner: s.who, keepCaptures: true });
        await ob.replay(async (_m, _p, b, h) => { sent.push({ as: s.who!, owner: owners.get(h['idempotency-key']!) ?? (b as { by: string }).by }); }, () => s.who);
      }
      return sent.every((x) => x.as === x.owner);
    }), { numRuns: 60 });
  });
  it('Sign out removes the person\'s own items, and leaves another person\'s waiting captures alone', async () => {
    const db = nodeDb(), ob = new Outbox(db, key);
    await ob.enqueue(A, 'POST', '/v1/capture', { a: 1 }); await ob.enqueue(B, 'POST', '/v1/capture', { b: 1 }); await saveSnapshot(db, B, 'feed', {});
    await wipe(db, { owner: B, keepCaptures: false });
    expect((await ob.pending()).map((i) => i.owner)).toEqual([A]); expect(await db.all('SELECT 1 FROM snapshots')).toEqual([]);
    await wipe(db); // the full wipe (an old marker) removes everyone's
    expect(await ob.pending()).toEqual([]);
  });
  it('an expiry keeps only captures; anything else the person queued goes', async () => {
    const db = nodeDb(), ob = new Outbox(db, key);
    await ob.enqueue(A, 'POST', '/v1/capture', { a: 1 }); await ob.enqueue(A, 'DELETE', '/v1/captures/9', undefined);
    await wipe(db, { owner: A, keepCaptures: true });
    expect((await ob.pending()).map((i) => i.path)).toEqual(['/v1/capture']);
  });
  it('nobody signed in: nothing is sent at all', async () => {
    const db = nodeDb(), ob = new Outbox(db, key), s = server();
    await ob.enqueue(A, 'POST', '/v1/capture', {});
    await expect(ob.replay(s.send, () => null)).resolves.toMatchObject({ sent: 0 });
    expect(s.calls).toEqual([]); expect(await ob.pending()).toHaveLength(1);
  });
  it('a sign-out during a drain stops the old person\'s next item from going out; it stays theirs', async () => {
    const db = nodeDb(), ob = new Outbox(db, key), seen: string[] = []; let who: string | null = A;
    await ob.enqueue(A, 'POST', '/v1/capture', { n: 1 }); await ob.enqueue(A, 'POST', '/v1/capture', { n: 2 });
    await ob.replay(async (_m, _p, b) => { seen.push(JSON.stringify(b)); who = B; }, () => who); // B took over after the first send
    expect(seen).toEqual(['{"n":1}']); expect((await ob.pending()).map((i) => [i.owner, i.body])).toEqual([[A, '{"n":2}']]);
  });
  it('a 401 stops the drain without counting an attempt; a lost connection still counts', async () => {
    const db = nodeDb(), ob = new Outbox(db, key);
    await ob.enqueue(A, 'POST', '/v1/capture', {}); await ob.enqueue(A, 'POST', '/v1/capture', {});
    const calls: number[] = [];
    await ob.replay(async () => { calls.push(1); throw err(401); }, () => A);
    expect(calls).toHaveLength(1); expect((await ob.pending()).map((i) => [i.attempts, i.next_at])).toEqual([[0, 0], [0, 0]]);
    await ob.replay(async () => { throw err(0); }, () => A);
    expect((await ob.pending())[0]).toMatchObject({ attempts: 1, reached_at: null }); // backs off, but cannot have been applied
  });
});

/* Final review of Wave 2B, finding 1, with the reviewer's own steps (offline-loss.ts): queue() replays at once, so a
   capture made in airplane mode is tried while offline. That try must not start the 23-hour rule. */
describe('captures made offline survive any wait (finding 1)', () => {
  const H = 3_600_000, offlineSend: Send = async () => { throw err(0); };
  it('offline for 30 hours, same session: the capture reaches the server', async () => {
    let t = 0; const db = nodeDb(), ob = new Outbox(db, key, () => t), saved: unknown[] = [];
    await ob.enqueue(A, 'POST', '/v1/capture', { title: 'trek link' }); await ob.replay(offlineSend, () => A);
    t = 30 * H; const r = await ob.replay(async (_m, _p, b) => { saved.push(b); }, () => A);
    expect({ sent: r.sent, expired: r.expired.length, left: (await ob.pending()).length, serverSaw: saved.length }).toEqual({ sent: 1, expired: 0, left: 0, serverSaw: 1 });
  });
  it('ADR 0011\'s own case: offline capture, session expires, the same person is back after 48 hours', async () => {
    let t = 0; const db = nodeDb(), ob = new Outbox(db, key, () => t), saved: unknown[] = [];
    await ob.enqueue(A, 'POST', '/v1/capture', { title: 'kept for me' }); await ob.replay(offlineSend, () => A);
    t = 20 * H; await ob.replay(async () => { throw err(401); }, () => A);
    await wipe(db, { owner: A, keepCaptures: true }, t);
    t = 48 * H; const r = await ob.replay(async (_m, _p, b) => { saved.push(b); }, () => A);
    expect({ sent: r.sent, expired: r.expired.length, left: (await ob.pending()).length, serverSaw: saved.length }).toEqual({ sent: 1, expired: 0, left: 0, serverSaw: 1 });
  });
  it('property: an item whose every failure was status 0 or 401 is never given up, however long it waits', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.tuple(fc.constantFrom(0, 401), fc.integer({ min: 1, max: 72 })), { minLength: 1, maxLength: 10 }), async (steps) => {
      let t = 0; const ob = new Outbox(nodeDb(), key, () => t);
      await ob.enqueue(A, 'POST', '/v1/capture', {});
      for (const [status, hours] of steps) { t += hours * H; const r = await ob.replay(async () => { throw err(status); }, () => A); if (r.expired.length) return false; }
      t += 100 * H; const r = await ob.replay(async () => undefined, () => A);
      return r.sent === 1 && r.expired.length === 0;
    }), { numRuns: 60 });
  });
});

/* Owner decisions, 2026-12-04: kept captures wait at most 30 days from when they started waiting, with a warning in
   the last 2; anyone at the sign-in screen may discard them. Neither touches the signed-in person's own. */
describe('waiting captures: the 30-day limit and Discard', () => {
  const DAY = 86_400_000;
  async function kept() {
    let t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    await ob.enqueue(A, 'POST', '/v1/capture', { a: 1 }); t += 5 * DAY; // made five days before the session expired
    await wipe(db, { owner: A, keepCaptures: true }, t);                  // expiry: waiting starts now
    return { db, ob, at: (d: number) => { t = d; }, start: t };
  }
  it('the limits are the owner\'s: 30 days, with a warning in the last 2', () => {
    expect([HELD_LIMIT_MS / DAY, HELD_WARN_MS / DAY]).toEqual([30, 2]);
  });
  it('counts from when they started waiting, warns in the last 2 days, and removes them at 30', async () => {
    const { ob, at, start } = await kept();
    at(start + 28 * DAY - 1); await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 1, endingSoon: 0 });
    at(start + 28 * DAY); await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 1, endingSoon: 1 });
    at(start + 30 * DAY - 1); await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 1 });
    at(start + HELD_LIMIT_MS - HELD_WARN_MS - 1); await expect(ob.heldCaptures(null)).resolves.toEqual({ count: 1, endingSoon: 0, nextRemovalAt: start + HELD_LIMIT_MS });
    at(start + HELD_LIMIT_MS - HELD_WARN_MS); await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 1, endingSoon: 1 });
    at(start + HELD_LIMIT_MS - 1); await expect(ob.heldCaptures(B)).resolves.toMatchObject({ count: 1 });
    at(start + HELD_LIMIT_MS); await expect(ob.heldCaptures(null)).resolves.toEqual({ count: 0, endingSoon: 0, nextRemovalAt: null });
    expect(await ob.pending()).toEqual([]);
  });
  it('a replay under someone else removes them at 30 days too, and never removes the signed-in person\'s own', async () => {
    const { ob, at, start } = await kept();
    await ob.enqueue(B, 'POST', '/v1/capture', { b: 1 });
    at(start + 40 * DAY);
    await ob.replay(async () => { throw err(0); }, () => B);
    expect((await ob.pending()).map((i) => i.owner)).toEqual([B]);
  });
  it('once the owner is back they are no longer waiting: a send that fails keeps them, with no 30-day clock', async () => {
    const { ob, at, start } = await kept();
    at(start + 10 * DAY); await ob.replay(async () => { throw err(0); }, () => A);
    expect((await ob.pending()).map((i) => i.held_since)).toEqual([null]);
    at(start + 60 * DAY); await ob.pruneHeld(null);
    expect(await ob.pending()).toHaveLength(1);
  });
  it('a person back after more than 30 days still gets their own captures sent; only others\' are removed', async () => {
    let t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t), sent: unknown[] = [];
    await ob.enqueue(A, 'POST', '/v1/capture', { a: 1 }); await wipe(db, { owner: A, keepCaptures: true }, t);
    await ob.enqueue(B, 'POST', '/v1/capture', { b: 1 }); await wipe(db, { owner: B, keepCaptures: true }, t);
    t += 40 * DAY;
    await expect(ob.heldCaptures(B)).resolves.toMatchObject({ count: 0 });
    await ob.replay(async (_m, _p, b) => { sent.push(b); }, () => B);
    expect(sent).toEqual([{ b: 1 }]); expect(await ob.pending()).toEqual([]);
  });
  it('if the expiry wipe never ran (a crash), the clock starts when a replay first skips them', async () => {
    let t = 5_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    await ob.enqueue(A, 'POST', '/v1/capture', {});
    t = 9_000; await ob.replay(async () => undefined, () => B);
    expect((await ob.pending()).map((i) => i.held_since)).toEqual([9_000]);
  });
  it('Discard removes every waiting capture except the signed-in person\'s', async () => {
    const { ob } = await kept();
    await ob.enqueue(B, 'POST', '/v1/capture', {}); await ob.enqueue('303', 'POST', '/v1/capture', {});
    await expect(ob.discardHeld(B)).resolves.toBe(2);
    expect((await ob.pending()).map((i) => i.owner)).toEqual([B]);
    await expect(ob.discardHeld(null)).resolves.toBe(1); expect(await ob.pending()).toEqual([]);
  });
  it('finding 2: every one of the owner\'s captures stops waiting once they are back, even those a replay never reached', async () => {
    let t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    for (const i of [1, 2, 3]) await ob.enqueue(A, 'POST', '/v1/capture', { i });
    await wipe(db, { owner: A, keepCaptures: true }, t);               // day 0: A's session expires, 3 kept
    t += 29 * DAY; await ob.replay(async () => { throw err(0); }, () => A); // day 29: A back, but offline
    expect((await ob.pending()).map((i) => i.held_since)).toEqual([null, null, null]);
    t += 2 * DAY; await wipe(db, { owner: A, keepCaptures: true }, t); // day 31: revoked before reconnecting
    await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 3, endingSoon: 0 });
    expect(await ob.pending()).toHaveLength(3);
  });
  it('finding 2: an expiry restarts the clock for all of that person\'s captures, and never moves anyone else\'s', async () => {
    let t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    await ob.enqueue(A, 'POST', '/v1/capture', { a: 1 }); await ob.enqueue(B, 'POST', '/v1/capture', { b: 1 });
    await wipe(db, { owner: A, keepCaptures: true }, t); await wipe(db, { owner: B, keepCaptures: true }, t);
    const start = t; t += 10 * DAY;
    await db.run('UPDATE outbox SET held_since = ? WHERE owner = ?', [start - 20 * DAY, A]); // an old wait left behind
    await wipe(db, { owner: A, keepCaptures: true }, t);
    expect((await ob.pending()).map((i) => [i.owner, i.held_since])).toEqual([[A, t], [B, start]]);
  });
  it('finding 9: captures with no clock (a store from version 2) start waiting, are warned about and removed', async () => {
    let t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    await db.run("INSERT INTO outbox (owner, idem_key, method, path, created_at) VALUES (?, 'kkkkkkkkkkkkkkkkkkkk', 'POST', '/v1/capture', 0)", [A]);
    await expect(ob.heldCaptures(B)).resolves.toMatchObject({ count: 1, endingSoon: 0, nextRemovalAt: t + HELD_LIMIT_MS });
    t += 28 * DAY; await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 1, endingSoon: 1 });
    t += 2 * DAY; await expect(ob.heldCaptures(null)).resolves.toMatchObject({ count: 0 });
    expect(await ob.pending()).toEqual([]);
  });
  it('finding 9: the signed-in person\'s own captures are never put on the clock', async () => {
    const t = 1_000_000_000; const db = nodeDb(), ob = new Outbox(db, key, () => t);
    await ob.enqueue(A, 'POST', '/v1/capture', {});
    await ob.heldCaptures(A); await ob.pruneHeld(A);
    expect((await ob.pending()).map((i) => i.held_since)).toEqual([null]);
  });
  it('a store from version 3 gains the reached_at column and keeps everything', async () => {
    const d = new DatabaseSync(':memory:');
    d.exec(SCHEMA.replace(',\n  reached_at INTEGER', '')); d.exec('PRAGMA user_version = 3');
    d.exec("INSERT INTO outbox (owner, idem_key, method, path, created_at, attempts, held_since) VALUES ('101', 'kkkkkkkkkkkkkkkkkk', 'POST', '/v1/capture', 0, 2, 7)");
    const db = serialize(rawOf(d)); await migrate(db);
    expect(await db.all('SELECT owner, attempts, held_since, reached_at FROM outbox')).toEqual([{ owner: '101', attempts: 2, held_since: 7, reached_at: null }]);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: SCHEMA_VERSION }]);
  });
  it('a store from the previous version keeps its waiting captures on upgrade', async () => {
    const d = new DatabaseSync(':memory:');
    d.exec(SCHEMA.replace(',\n  held_since INTEGER,\n  reached_at INTEGER', '')); d.exec('PRAGMA user_version = 2');
    d.exec("INSERT INTO outbox (owner, idem_key, method, path, created_at) VALUES ('101', 'kkkkkkkkkkkkkkkkkk', 'POST', '/v1/capture', 0)");
    const db = serialize(rawOf(d)); await migrate(db);
    expect(await db.all('SELECT owner, held_since, reached_at FROM outbox')).toEqual([{ owner: '101', held_since: null, reached_at: null }]);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: SCHEMA_VERSION }]);
  });
});

/* Review finding 9: tx() must be a real transaction on the same connection. */
describe('the store\'s transactions (serialize)', () => {
  it('a failure inside a transaction rolls back every statement in it', async () => {
    const db = nodeDb();
    await saveSnapshot(db, A, 'feed', { x: 1 }); await new Outbox(db, key).enqueue(A, 'POST', '/v1/capture', {});
    await expect(db.tx(async (q) => { await q.run('DELETE FROM outbox'); await q.run('DELETE FROM snapshots'); throw new Error('crash mid-wipe'); })).rejects.toThrow('crash');
    expect(await db.all('SELECT 1 FROM outbox')).toHaveLength(1); expect(await db.all('SELECT 1 FROM snapshots')).toHaveLength(1);
  });
  it('no other statement interleaves with a transaction', async () => {
    const db = nodeDb(), order: string[] = [];
    let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
    const t = db.tx(async (q) => { order.push('tx start'); await gate; await q.run("INSERT INTO snapshots VALUES ('1','a','{}',0)"); order.push('tx end'); });
    const w = db.run("INSERT INTO snapshots VALUES ('1','b','{}',0)").then(() => order.push('other write'));
    await new Promise((r) => setTimeout(r, 20)); release(); await Promise.all([t, w]);
    expect(order).toEqual(['tx start', 'tx end', 'other write']);
  });
  it('the statements run on the connection that began the transaction', async () => {
    const d = new DatabaseSync(':memory:'), db = serialize(rawOf(d)); await migrate(db);
    await db.tx(async (q) => { await q.run("INSERT INTO snapshots VALUES ('1','a','{}',0)"); expect(d.isTransaction).toBe(true); });
    expect(d.isTransaction).toBe(false);
  });
  it('an old store (no owner column) is dropped, not guessed at, on upgrade', async () => {
    const d = new DatabaseSync(':memory:');
    d.exec("CREATE TABLE outbox (id INTEGER PRIMARY KEY, idem_key TEXT, method TEXT, path TEXT, body TEXT, label TEXT, created_at INTEGER, attempts INTEGER, next_at INTEGER, last_error TEXT); INSERT INTO outbox VALUES (1,'k','POST','/v1/capture',NULL,NULL,0,0,0,NULL); CREATE TABLE snapshots (name TEXT PRIMARY KEY, json TEXT, saved_at INTEGER); INSERT INTO snapshots VALUES ('drafts','{}',0);");
    const db = serialize(rawOf(d)); await migrate(db);
    expect(await db.all('SELECT * FROM outbox')).toEqual([]); expect(await db.all('SELECT * FROM snapshots')).toEqual([]);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: SCHEMA_VERSION }]);
    await migrate(db); // a second start changes nothing
    await new Outbox(db, key).enqueue(A, 'POST', '/v1/capture', {}); await migrate(db);
    expect(await db.all('SELECT 1 FROM outbox')).toHaveLength(1);
  });
});
