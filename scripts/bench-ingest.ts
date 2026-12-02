/* Ingest throughput (D05-09): sustained events per second through app.ingest_events on a throwaway Postgres 17,
   with row-level security, consent checks, the dedupe table and monthly partitions all in the path. Runs twice:
   durable (fsync and synchronous commit on, as in production) and the fsync=off ceiling the tests use.
   node scripts/bench-ingest.ts [seconds=10] [workers=8]   prints one JSON line per mode */
import { randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { asUser } from '../apps/api/src/infrastructure/adapters/postgres/database.ts';
import { startPg } from '../db/test/pg.ts';

const seconds = Number(process.argv[2] ?? 10), workers = Number(process.argv[3] ?? 8), BATCH = 50;
for (const durable of [true, false]) {
const db = startPg({ durable });
await db.migrate();
const api = db.pool('echo_api', workers + 2), owner = db.pool('owner');
const users: number[] = [];
for (let i = 0; i < workers * 4; i++) {
  const u = Number((await api.query("SELECT app.create_user($1,'IN','Asia/Kolkata',true,1) id", [`bench_${i}`])).rows[0].id);
  await asUser(api, u, (c) => c.query('SELECT app.set_privacy($1,false)', [{ taste: true }]));
  users.push(u);
}
const batch = () => JSON.stringify(Array.from({ length: BATCH }, (_, i) => ({ event_id: randomUUID(), type: i % 3 ? 'IMPRESSION' : 'DWELL', surface: 'feed', sensitive: false,
  occurred_at: new Date(), dwell_ms: i % 3 ? null : 1200, session_id: randomUUID() })));
const until = Date.now() + seconds * 1000, lat: number[] = [];
let stored = 0;
await Promise.all(Array.from({ length: workers }, async (_, w) => {
  for (let k = 0; Date.now() < until; k++) {
    const u = users[(w * 4) + (k % 4)]!, t = performance.now();
    // Await first, then add: `stored += await x` reads stored before the await and loses other workers' counts.
    const n = (await asUser(api, u, (c) => c.query("SELECT app.ingest_events($1,1,'APP',NULL,'Mac','IN') n", [batch()]))).rows[0].n as number;
    stored += n;
    lat.push(performance.now() - t);
  }
}));
lat.sort((a, b) => a - b);
const q = (p: number) => Math.round(lat[Math.min(lat.length - 1, Math.floor(p * lat.length))]! * 10) / 10;
const rows = (await owner.query('SELECT count(*)::int n FROM app.user_behavior_events')).rows[0].n as number;
if (rows !== stored) throw new Error(`counted ${stored} but the table holds ${rows}`);
console.log(JSON.stringify({ mode: durable ? 'durable (fsync on)' : 'ceiling (fsync off)', seconds, workers, batch: BATCH, events: stored, rows, eventsPerSecond: Math.round(stored / seconds), batchP50ms: q(0.5), batchP99ms: q(0.99),
  postgres: (await owner.query('SHOW server_version')).rows[0].server_version, cpus: cpus().length, cpu: cpus()[0]?.model }));
await api.end(); await owner.end(); db.stop();
}
