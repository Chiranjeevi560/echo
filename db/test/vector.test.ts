import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { exactTopK, LshIndex } from '../../packages/shared/src/math/vectorSearch.ts';
import { asUser } from '../../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg } from './pg.ts';

// Vector search (D04-09). 10,000 clustered unit vectors of 64 dimensions, like entity embeddings.
const N = 10_000, D = 64, K = 10, Q = 50;
const rand = (() => { let s = 7; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })();
const centres = Array.from({ length: 50 }, () => Float32Array.from({ length: D }, () => rand() * 2 - 1));
const data = new Float32Array(N * D);
for (let i = 0; i < N; i++) {
  const c = centres[i % 50]!, v = Float32Array.from({ length: D }, (_, j) => c[j]! + (rand() * 2 - 1) * 0.6), n = Math.hypot(...v);
  data.set(v.map((x) => x / n), i * D);
}
const row = (i: number) => data.subarray(i * D, (i + 1) * D);
const recall = (got: number[][], want: number[][]) => got.reduce((s, g, i) => s + g.filter((x) => want[i]!.includes(x)).length, 0) / (want.length * K);

describe('in-process vector search (fallback where pgvector is absent)', () => {
  const queries = Array.from({ length: Q }, (_, i) => i * 197);
  const exact = queries.map((q) => exactTopK(data, D, row(q), K, q).map((h) => h.index));
  it('exact search returns k results in descending similarity and never the query itself', () => {
    const h = exactTopK(data, D, row(0), K, 0);
    expect(h).toHaveLength(K);
    expect(h.every((x, i) => i === 0 || x.score <= h[i - 1]!.score)).toBe(true);
    expect(h.map((x) => x.index)).not.toContain(0);
  });
  it('the seeded LSH index finds at least 90% of the true 10 nearest, checking a fraction of the rows', () => {
    const lsh = new LshIndex(data, D);
    const t = performance.now();
    const got = queries.map((q) => lsh.query(row(q), K, q).map((h) => h.index));
    const ms = (performance.now() - t) / Q;
    expect(recall(got, exact)).toBeGreaterThanOrEqual(0.9);
    expect(ms).toBeLessThan(20);
    expect(new LshIndex(data, D).query(row(5), K, 5)).toEqual(lsh.query(row(5), K, 5)); // same seed, same answer
  });
});

describe('the optional migrations', () => {
  it('the runner applies them in the one committed order, wherever it runs (pgvector or not)', async () => {
    const applied: string[] = [], pg = startPg(); // its own server: the one below cannot even start on a wrong order
    try { await pg.migrateOptional(async (f, sql) => { applied.push(f); expect(sql.length).toBeGreaterThan(0); }); } finally { pg.stop(); }
    expect(applied).toEqual(['pgvector.sql', 'pgvector_definer_owner.sql', 'pgvector_definer_grants.sql']);
  }, 60_000);
});
describe('pgvector HNSW', () => {
  // pgvector: required in CI (which installs postgresql-17-pgvector), skipped elsewhere when the extension is missing.
  let db: ReturnType<typeof startPg>, owner: pg.Pool, api: pg.Pool, available = false;
  beforeAll(async () => {
    db = startPg(); await db.migrate(); owner = db.pool('owner'); api = db.pool('echo_api');
    available = (await owner.query("SELECT 1 FROM pg_available_extensions WHERE name = 'vector'")).rowCount === 1;
    if (!available && process.env.CI) throw new Error('CI must install postgresql-17-pgvector');
    if (!available) return;
    await db.migrateOptional(); // the order of db/migrations/optional/ORDER.json, the one list every runner reads
    await owner.query(`INSERT INTO app.cultural_entities (domain, slug, canonical_url) SELECT 'MUSIC', 'v/' || g, 'https://open.spotify.com/track/v' || g FROM generate_series(1, ${N}) g`);
    const ids = (await owner.query("SELECT entity_id FROM app.cultural_entities WHERE slug LIKE 'v/%' ORDER BY entity_id")).rows.map((r) => Number(r.entity_id));
    for (let i = 0; i < N; i += 1000) {
      const chunk = ids.slice(i, i + 1000);
      await owner.query(`INSERT INTO app.entity_embeddings (entity_id, embedding, model) SELECT * FROM unnest($1::bigint[], $2::text[]::vector[], $3::text[])`,
        [chunk, chunk.map((_, j) => `[${Array.from(row(i + j)).join(',')}]`), chunk.map(() => 'test')]);
    }
    await owner.query('ANALYZE app.entity_embeddings');
  }, 180_000);
  afterAll(async () => { await owner?.end(); await api?.end(); db?.stop(); });
  it('finds at least 95% of the true 10 nearest through the index, as a signed-in person', async (ctx) => {
    if (!available) ctx.skip('pgvector is not installed here; CI installs it and fails without it');
    const ids = (await owner.query("SELECT entity_id FROM app.cultural_entities WHERE slug LIKE 'v/%' ORDER BY entity_id")).rows.map((r) => Number(r.entity_id));
    const user = Number((await api.query("SELECT app.create_user('vec_user','IN','Asia/Kolkata',true,1) id")).rows[0].id);
    const queries = Array.from({ length: Q }, (_, i) => i * 197), got: number[][] = [];
    for (const q of queries) got.push((await asUser(api, user, (c) => c.query('SELECT entity_id FROM app.similar_entities($1, $2)', [ids[q], K]))).rows.map((r) => ids.indexOf(Number(r.entity_id))));
    const exact = queries.map((q) => exactTopK(data, D, row(q), K, q).map((h) => h.index));
    expect(recall(got, exact)).toBeGreaterThanOrEqual(0.95);
    const plan = (await owner.query(`EXPLAIN (FORMAT JSON) SELECT entity_id FROM app.entity_embeddings ORDER BY embedding <=> (SELECT embedding FROM app.entity_embeddings LIMIT 1) LIMIT 10`)).rows[0]['QUERY PLAN'];
    expect(JSON.stringify(plan)).toContain('entity_embeddings_hnsw');
  });
  it('runs as the dedicated definer owner, like every other app function (SW-01)', async (ctx) => {
    if (!available) ctx.skip('pgvector is not installed here; CI installs it and fails without it');
    const r = await owner.query(`SELECT pg_get_userbyid(p.proowner) fn, pg_get_userbyid(c.relowner) tbl FROM pg_proc p, pg_class c
      WHERE p.oid = 'app.similar_entities(bigint, integer)'::regprocedure AND c.oid = 'app.entity_embeddings'::regclass`);
    expect(r.rows).toEqual([{ fn: 'echo_definer', tbl: 'echo_definer' }]);
  });
});
