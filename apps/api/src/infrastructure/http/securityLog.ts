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
  /** Writes the count of every minute that is over (or of all minutes, `all`), as the timer and shutdown do. */ flush(all?: boolean): void;
  /** Events shed into counts since start because the queue was full (N2-L2), and events lost at a shutdown past its deadline. */
  stats(): { shed: number; lost: number } }
interface Seen { type: SecurityEventType; minute: number; more: number; last: Fields }
interface Fields { requestId: string; route: string | null; status: number; user: number | null; ip: string; agent: string }
/** At most this many (client, type) pairs are held per server; past it, every count is written and the map starts again. */
export const AGGREGATE_KEYS = 10_000;
/** The most one row may count (the CHECK on app.security_events.repeats). */
export const MAX_REPEATS = 1_000_000;
/** At most this many security-log writes run at once, each on one of the pool's connections (N-L3). */
export const WRITERS = 4;
/** At most this many first rows of one refusal type a minute per server (re-review round 2, N2-L1). Past it, a new
    client's refusal joins one overflow count for the type, so the log's write rate is bounded whatever the number of
    addresses (a routed /48 is 65,536 /64s), and every refusal is still counted. */
export const FIRST_ROWS = 1_000;
/** At most this many writes wait (re-review round 2, N2-L2). Past it, an event is folded into one count per type, written
    when the queue has drained, so memory is bounded and nothing is dropped without being counted. */
export const QUEUE_MAX = 50_000;
/** Shutdown waits at most this long for the queue, then folds what is left into one count row per type and waits once
    more; whatever is still unwritten is logged with its number (N2-L2), so a rolling deploy never hangs on the log. */
export const CLOSE_DEADLINE_MS = 10_000;
/** The rows a count is written as: none for 0, and never one above MAX_REPEATS, so the database refuses none. */
export function countRows(n: number, max = MAX_REPEATS): number[] {
  const out: number[] = [];
  for (let left = n; left > 0; left -= max) out.push(Math.min(left, max));
  return out;
}
export function securityLog(app: FastifyInstance, db: DatabasePort, kms: KmsPort, now: () => number = Date.now, perRow = MAX_REPEATS,
  limits: { queueMax?: number; closeDeadlineMs?: number; firstRows?: number } = {}): SecurityLog {
  const firstRows = limits.firstRows ?? FIRST_ROWS;
  const queueMax = limits.queueMax ?? QUEUE_MAX, closeDeadlineMs = limits.closeDeadlineMs ?? CLOSE_DEADLINE_MS;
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
  // The queue is bounded too (re-review round 2, N2-L2): past QUEUE_MAX an event is shed into one count per type, as
  // the SRE book's load shedding and Meta's Scribe do (drop with accounting, never grow without limit).
  interface Job { type: string; f: Fields; repeats: number; log: { error(o: object, m: string): void } }
  const queue: Job[] = [];
  const shed = new Map<string, { f: Fields; n: number }>();
  let running = 0, inFlight = 0, shedTotal = 0, lost = 0;
  const drained: (() => void)[] = [];
  // The shed counts go back into the queue once it has drained: a few rows, one per type (split at MAX_REPEATS).
  const release = () => {
    for (const [type, s] of shed) for (const n of countRows(s.n, perRow)) queue.push({ type, f: s.f, repeats: n, log: app.log });
    shed.clear();
  };
  const pump = () => {
    if (!queue.length && shed.size) release();
    while (running < WRITERS && queue.length) {
      running++;
      const j = queue.shift()!;
      inFlight += j.repeats;
      void write(j.type, j.f, j.repeats).catch((e: Error) => j.log.error({ err: e, event: j.type }, 'security log write failed'))
        .finally(() => { running--; inFlight -= j.repeats; pump(); if (!running && !queue.length) for (const d of drained.splice(0)) d(); });
    }
  };
  const idle = () => (running || queue.length ? new Promise<void>((r) => drained.push(r)) : Promise.resolve());
  const fold = (type: string, f: Fields, repeats: number) => {
    const s = shed.get(type);
    if (s) { s.n += repeats; s.f = f; } else shed.set(type, { f, n: repeats });
  };
  const send = (type: string, f: Fields, repeats = 1, log: { error(o: object, m: string): void } = app.log) => {
    if (queue.length >= queueMax) {
      if (!shed.size) app.log.warn({ queued: queue.length }, 'security log queue full; shedding events into counts');
      fold(type, f, repeats); shedTotal += repeats;
      return;
    }
    queue.push({ type, f, repeats, log });
    pump();
  };
  const within = (p: Promise<void>) => new Promise<boolean>((r) => {
    const t = setTimeout(() => r(false), closeDeadlineMs); t.unref();
    void p.then(() => { clearTimeout(t); r(true); });
  });
  // Shutdown (N2-L2): wait for the queue up to the deadline, then fold what is still waiting into one count per type
  // and wait once more; whatever is still unwritten after that is logged with its number, never silently lost.
  const close = async () => {
    if (await within(idle())) return;
    app.log.warn({ queued: queue.length }, 'security log: shutdown deadline passed; folding the queue into counts');
    for (const j of queue.splice(0)) fold(j.type, j.f, j.repeats);
    pump();
    if (await within(idle())) return;
    lost = queue.reduce((a, j) => a + j.repeats, 0) + [...shed.values()].reduce((a, s) => a + s.n, 0) + inFlight;
    app.log.error({ lost }, 'security log: shutdown deadline passed; events not written');
  };
  // One entry per (client or person, refusal type): the minute of its first row and how many came after it.
  const seen = new Map<string, Seen>();
  // First rows written per refusal type in the current minute (N2-L1).
  const budget = new Map<string, { minute: number; used: number }>();
  // A count above the column's bound (1,000,000 a row) is written as several rows, so none is refused and lost.
  const settle = (k: string, s: Seen) => { seen.delete(k); for (const n of countRows(s.more, perRow)) send(s.type, s.last, n); };
  const flush = (all = false) => { const m = Math.floor(now() / 60_000); for (const [k, s] of seen) if (all || s.minute < m) settle(k, s); };
  const timer = setInterval(() => flush(), 15_000);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); flush(true); await close(); });
  app.addHook('onResponse', async (req, rep) => {
    const type = securityEvent(req.method, req.routeOptions.url, rep.statusCode, req.errorCode, req.plainHttp, req.securityOutcome);
    if (!type) return;
    const user = req.securityUser ?? req.session?.userId ?? null;
    const f: Fields = { requestId: req.id, route: req.routeOptions.url ?? null, status: rep.statusCode, user, ip: req.ip, agent: agentOf(req.headers['user-agent']) };
    if (AGGREGATED.has(type)) {
      const k = `${type}|${user !== null ? `u${user}` : `i${clientKey(req.ip)}`}`, minute = Math.floor(now() / 60_000), s = seen.get(k);
      if (s && s.minute === minute) { s.more++; s.last = f; return; }
      if (s) settle(k, s);
      const b = budget.get(type), used = b && b.minute === minute ? b.used : 0;
      if (used >= firstRows) {
        // Over the type's budget: no first row; the event joins the type's one overflow count, written like any count.
        const ok = `${type}|*`, o = seen.get(ok);
        if (o && o.minute === minute) { o.more++; o.last = f; return; }
        if (o) settle(ok, o);
        seen.set(ok, { type, minute, more: 1, last: f });
        return;
      }
      budget.set(type, { minute, used: used + 1 });
      if (seen.size >= AGGREGATE_KEYS) flush(true);
      seen.set(k, { type, minute, more: 0, last: f });
    }
    send(type, f, 1, req.log);
  });
  return { dayKey, flush, idle, stats: () => ({ shed: shedTotal, lost }) };
}
