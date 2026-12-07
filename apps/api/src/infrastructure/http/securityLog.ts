/* Writes the security log (ADR 0019, D13-12) from the server: after each response, the request becomes at most one
   event (domain/securityEvents.ts). The subject is the keyed hash of the person; the address and user agent are sealed
   under today's data key, which the first server of the day creates (app.security_day_key) and every server shares.
   Writing never delays or fails a response: it runs after the response is sent, and a failure is logged.

   Repeated refusals are aggregated (review of slice 2, M1; Google Cloud Audit Logs and Meta's integrity logging do the
   same): per client (or person) and refusal type, where a client is an IPv4 address or an IPv6 /64 (domain/clientKey.ts,
   re-review of slice 5, N-M1), a server writes the first event of each minute at once, counts the
   rest in memory, and writes one more row carrying that count when the minute is over (at the next such event, the
   next sweep, or shutdown). A flood of 1,000 refusals is two rows whose repeats add up to 1,000, not 1,000 rows, from one
   address or from a thousand addresses in one /64; the rate limiter, keyed the same way, bounds database writes, and detection still sees every refusal. */
import type { FastifyInstance } from 'fastify';
import type { DatabasePort, KmsPort } from '../../application/ports.ts';
import { clientKey } from '../../domain/clientKey.ts';
import { AGGREGATED, agentOf, seal, securityEvent, utcDay, type SecurityEventType } from '../../domain/securityEvents.ts';

export const SUBJECT = 'security-subject';
/** The keyed hash that stands for a person in the security log, as the hex the database setting carries. */
export const subjectOf = async (kms: KmsPort, userId: number): Promise<Buffer> => kms.mac(SUBJECT, String(userId));

export interface SecurityLog { dayKey(): Promise<{ day: string; key: Buffer }>; idle(): Promise<void>;
  /** Writes the count of every minute that is over (or of all minutes, `all`), as the timer and shutdown do. */ flush(all?: boolean): void }
interface Seen { type: SecurityEventType; minute: number; more: number; last: Fields }
interface Fields { requestId: string; route: string | null; status: number; user: number | null; ip: string; agent: string }
/** At most this many (client, type) pairs are held per server; past it, every count is written and the map starts again. */
export const AGGREGATE_KEYS = 10_000;
/** The most one row may count (the CHECK on app.security_events.repeats). */
export const MAX_REPEATS = 1_000_000;
/** At most this many security-log writes run at once, each on one of the pool's connections (N-L3). */
export const WRITERS = 4;
/** The rows a count is written as: none for 0, and never one above MAX_REPEATS, so the database refuses none. */
export function countRows(n: number, max = MAX_REPEATS): number[] {
  const out: number[] = [];
  for (let left = n; left > 0; left -= max) out.push(Math.min(left, max));
  return out;
}
export function securityLog(app: FastifyInstance, db: DatabasePort, kms: KmsPort, now: () => number = Date.now, perRow = MAX_REPEATS): SecurityLog {
  if (!Number.isInteger(perRow) || perRow < 1 || perRow > MAX_REPEATS) throw new Error(`securityRepeatsPerRow must be 1 to ${MAX_REPEATS}`);
  let cached: { day: string; key: Buffer } | null = null;
  // The kept key of today: a fresh key is offered, and whatever the database kept (ours or another server's) is used.
  const dayKey = async () => {
    if (cached && cached.day === utcDay(new Date())) return cached;
    const offer = await kms.newDataKey();
    const r = (await db.query('SELECT key_day::text AS day, key_wrapped AS wrapped FROM app.security_day_key($1)', [offer.wrapped])).rows[0] as { day: string; wrapped: Buffer };
    cached = { day: r.day, key: await kms.unwrap(r.wrapped) };
    return cached;
  };
  const write = async (type: string, { requestId, route, status, user, ip, agent }: Fields, repeats = 1) => {
    const subject = user ? await subjectOf(kms, user) : null;
    for (let attempt = 0; ; attempt++) {
      const { day, key } = await dayKey();
      try {
        await db.query('SELECT app.security_record($1,$2,$3,$4,$5,$6,$7,$8,$9)', [type, requestId, route, status, subject, day, seal(key, 'ip', ip), seal(key, 'agent', agent), repeats]);
        return;
      } catch (e) {
        // Midnight (UTC) passed between taking the key and writing: seal again under the new day's key, once.
        if ((e as { code?: string }).code !== 'EC020' || attempt > 0) throw e;
        cached = null;
      }
    }
  };
  // Writes wait in one queue and at most WRITERS run at once (re-review of slice 5, N-L3): a sweep, cap or shutdown
  // flush of thousands of counts takes at most WRITERS of the pool's connections, never the pool, so serving goes on
  // (Google SRE book, handling overload: background work gets a bounded share and never starves serving).
  const queue: (() => Promise<void>)[] = [];
  let running = 0;
  const drained: (() => void)[] = [];
  const pump = () => {
    while (running < WRITERS && queue.length) {
      running++;
      void queue.shift()!().finally(() => { running--; pump(); if (!running && !queue.length) for (const d of drained.splice(0)) d(); });
    }
  };
  const idle = () => (running || queue.length ? new Promise<void>((r) => drained.push(r)) : Promise.resolve());
  const send = (type: string, f: Fields, repeats = 1, log: { error(o: object, m: string): void } = app.log) => {
    queue.push(() => write(type, f, repeats).catch((e: Error) => log.error({ err: e, event: type }, 'security log write failed')));
    pump();
  };
  // One entry per (client or person, refusal type): the minute of its first row and how many came after it.
  const seen = new Map<string, Seen>();
  // A count above the column's bound (1,000,000 a row) is written as several rows, so none is refused and lost.
  const settle = (k: string, s: Seen) => { seen.delete(k); for (const n of countRows(s.more, perRow)) send(s.type, s.last, n); };
  const flush = (all = false) => { const m = Math.floor(now() / 60_000); for (const [k, s] of seen) if (all || s.minute < m) settle(k, s); };
  const timer = setInterval(() => flush(), 15_000);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); flush(true); await idle(); });
  app.addHook('onResponse', async (req, rep) => {
    const type = securityEvent(req.method, req.routeOptions.url, rep.statusCode, req.errorCode, req.plainHttp, req.securityOutcome);
    if (!type) return;
    const user = req.securityUser ?? req.session?.userId ?? null;
    const f: Fields = { requestId: req.id, route: req.routeOptions.url ?? null, status: rep.statusCode, user, ip: req.ip, agent: agentOf(req.headers['user-agent']) };
    if (AGGREGATED.has(type)) {
      const k = `${type}|${user !== null ? `u${user}` : `i${clientKey(req.ip)}`}`, minute = Math.floor(now() / 60_000), s = seen.get(k);
      if (s && s.minute === minute) { s.more++; s.last = f; return; }
      if (s) settle(k, s);
      if (seen.size >= AGGREGATE_KEYS) flush(true);
      seen.set(k, { type, minute, more: 0, last: f });
    }
    send(type, f, 1, req.log);
  });
  return { dayKey, flush, idle };
}
