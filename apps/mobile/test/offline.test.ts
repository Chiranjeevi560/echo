/* The offline store and outbox (D02-08, D02-09), run against Node's own SQLite rather than a mock. On the phone the
   same SQL runs inside SQLCipher; the encryption itself is checked by the CI native check (SQLCipher on in both
   builds) and by the fail-closed test below, and on a device by the Maestro offline flow. */
import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import { readSnapshot, saveSnapshot, SCHEMA, wipe, type LocalDb } from '../src/offline/db';
import { keyPragma, requireCipher } from '../src/offline/cipher';
import { backoff, KEY_LIFETIME_MS, Outbox, retryable, type Method } from '../src/offline/outbox';

function nodeDb(): LocalDb {
  const d = new DatabaseSync(':memory:');
  d.exec(SCHEMA);
  let chain: Promise<unknown> = Promise.resolve();
  return {
    exec: async (sql) => { d.exec(sql); },
    run: async (sql, p = []) => ({ changes: Number(d.prepare(sql).run(...p).changes) }),
    all: async <T,>(sql: string, p: (string | number | null)[] = []) => d.prepare(sql).all(...p) as T[],
    tx: <T,>(fn: () => Promise<T>) => { const r = chain.then(async () => { d.exec('BEGIN'); try { const v = await fn(); d.exec('COMMIT'); return v; } catch (e) { d.exec('ROLLBACK'); throw e; } }); chain = r.catch(() => undefined); return r; },
  };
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
    const o = new Outbox(nodeDb(), key), times: number[] = [];
    for (let i = 0; i < 300; i++) { const t = performance.now(); await o.enqueue('POST', '/v1/capture', { url: `https://a.co/${i}`, title: 't' }); times.push(performance.now() - t); }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(16);
  });
  it('replays in order, each with the key it was given when queued', async () => {
    const o = new Outbox(nodeDb(), key), s = server();
    const a = await o.enqueue('POST', '/v1/capture', { n: 1 }), b = await o.enqueue('DELETE', '/v1/captures/9', undefined);
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 2, waiting: 0 });
    expect(s.calls).toEqual([{ path: '/v1/capture', key: a.idem_key }, { path: '/v1/captures/9', key: b.idem_key }]);
  });
  it('offline: keeps the item, backs off, and later sends it with the same key', async () => {
    let now = 1_000_000; const o = new Outbox(nodeDb(), key, () => now), s = server();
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
    const o = new Outbox(nodeDb(), key), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    await o.replay(async (...args) => { await s.send(...args); throw err(0); }); // applied, but the phone never heard back
    let now = Date.now() + 10 * 60_000; const later = new Outbox((o as unknown as { db: LocalDb }).db, key, () => now);
    await later.replay(s.send);
    expect(s.calls).toHaveLength(2); expect(new Set(s.calls.map((c) => c.key)).size).toBe(1); expect(s.applied.size).toBe(1);
    now += 1;
  });
  it('stops at the first failure, so a later change never overtakes an earlier one', async () => {
    const o = new Outbox(nodeDb(), key), seen: string[] = [];
    await o.enqueue('POST', '/v1/capture', { n: 1 }); await o.enqueue('DELETE', '/v1/captures/1', undefined);
    await o.replay(async (_m, path) => { seen.push(path); throw err(503); });
    expect(seen).toEqual(['/v1/capture']);
  });
  it('drops what the server refuses for good (4xx), reports it, and carries on', async () => {
    const o = new Outbox(nodeDb(), key), s = server();
    await o.enqueue('POST', '/v1/capture', { bad: true }, 'Bad link'); await o.enqueue('POST', '/v1/capture', { n: 2 });
    const r = await o.replay(async (m, p, b, h) => { if ((b as { bad?: boolean }).bad) throw err(422); return s.send(m, p, b, h); });
    expect(r.rejected.map((i) => i.label)).toEqual(['Bad link']); expect(r.sent).toBe(1); expect(r.waiting).toBe(0);
  });
  it.each([[0, true], [401, true], [408, true], [409, true], [429, true], [500, true], [503, true], [400, false], [403, false], [404, false], [422, false]])('status %i is retried: %s', (s, want) => expect(retryable(s)).toBe(want));
  it('two replays at once share one run: nothing is sent twice', async () => {
    const o = new Outbox(nodeDb(), key), s = server();
    for (let i = 0; i < 5; i++) await o.enqueue('POST', '/v1/capture', { i });
    await Promise.all([o.replay(s.send), o.replay(s.send), o.replay(s.send)]);
    expect(s.calls).toHaveLength(5);
  });
  it('after 23 hours an item that was already tried is given up, never sent again', async () => {
    let now = 0; const o = new Outbox(nodeDb(), key, () => now), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 }, 'Old');
    await o.replay(async () => { throw err(0); });
    now = KEY_LIFETIME_MS + 1;
    const r = await o.replay(s.send);
    expect(r.expired.map((i) => i.label)).toEqual(['Old']); expect(s.calls).toHaveLength(0); expect(r.waiting).toBe(0);
  });
  it('an item never sent waits as long as it needs: it cannot have reached the server', async () => {
    let now = 0; const o = new Outbox(nodeDb(), key, () => now), s = server();
    await o.enqueue('POST', '/v1/capture', { n: 1 });
    now = 3 * KEY_LIFETIME_MS;
    await expect(o.replay(s.send)).resolves.toMatchObject({ sent: 1, expired: [] });
  });
  it('the store refuses anything that is not an API change', async () => {
    const db = nodeDb();
    await expect(db.run("INSERT INTO outbox (idem_key, method, path, created_at) VALUES ('kkkkkkkkkkkkkkkkkk', 'GET', '/v1/me', 0)")).rejects.toThrow(/CHECK/);
    await expect(db.run("INSERT INTO outbox (idem_key, method, path, created_at) VALUES ('kkkkkkkkkkkkkkkkkk', 'POST', 'https://evil.example/x', 0)")).rejects.toThrow(/CHECK/);
    await expect(new Outbox(db, () => 'short').enqueue('POST', '/v1/capture', {})).rejects.toThrow(/idempotency key/);
  });
  it('property: under any mix of outcomes each change is sent at most once per key, in order, or still waiting', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('ok', 'offline', 'busy', 'refuse', 'lost'), { minLength: 1, maxLength: 40 }), fc.integer({ min: 1, max: 8 }), async (outcomes, items) => {
      let now = 0, i = 0; const o = new Outbox(nodeDb(), key, () => now), s = server(), refused = new Set<string>();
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
    const db = nodeDb(), o = new Outbox(db, key);
    await saveSnapshot(db, 'drafts', { drafts: [1] }, 5); await saveSnapshot(db, 'drafts', { drafts: [1, 2] }, 9);
    await expect(readSnapshot(db, 'drafts')).resolves.toEqual({ data: { drafts: [1, 2] }, savedAt: 9 });
    await o.enqueue('POST', '/v1/capture', {});
    await wipe(db);
    await expect(readSnapshot(db, 'drafts')).resolves.toBeNull(); await expect(o.pending()).resolves.toEqual([]);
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
