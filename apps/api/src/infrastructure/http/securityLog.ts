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
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DatabasePort, KmsPort } from '../../application/ports.ts';
import { clientKey } from '../../domain/clientKey.ts';
import { AGGREGATED, agentOf, seal, securityEvent, utcDay, type SecurityEventType } from '../../domain/securityEvents.ts';

export const SUBJECT = 'security-subject';
/** The keyed hash that stands for a person in the security log, as the hex the database setting carries. */
export const subjectOf = async (kms: KmsPort, userId: number): Promise<Buffer> => kms.mac(SUBJECT, String(userId));

export interface SecurityLog { dayKey(): Promise<{ day: string; key: Buffer }>; idle(): Promise<void>;
  /** Writes the count of every minute that is over (or of all minutes, `all`), as the timer and shutdown do. */ flush(all?: boolean): void;
  /** Since start: refusals shed into counts because the queue was full (N2-L2), and events that were never written,
      by type (S6-H1): dropped past the bound, refused by the database, or still waiting at a shutdown past its deadline.
      Every event is a row (or part of a row's count) or is in `lost`. */
  stats(): { shed: number; lost: number; lostBy: Record<string, number> };
  /** The minute's summary (slice 6 recheck, S6R-L1): once a minute that is over, one log line with what was lost (by
      type), shed and refused by the database in it, and, when anything was lost, `onLoss` (the page to the person on
      call). One outage is one page, not one a minute (slice 6 recheck 2, S6R2-L3): the first loss pages at once, then at
      most one page every LOSS_PAGE_EVERY_MS, with everything lost since the last. The timer calls it; tests call it
      with their own clock. `final`, at shutdown: whatever has not been paged is paged now. */
  report(final?: boolean): Promise<void>;
  /** Where losses are sent: main.ts pages the person on call (D13). */
  onLoss(fn: (r: LossReport) => unknown): void }
export interface LossReport { lost: number; lostBy: Record<string, number>; from: Date; to: Date }
interface Seen { type: SecurityEventType; minute: number; more: number; last: Fields }
/** What one row says about who and where. A count of many clients' refusals (an overflow or shed count) carries none
    of it (S6-M1): no person, address, agent or request, so it is never pinned on someone who did not cause it. */
interface Fields { requestId: string | null; route: string | null; status: number | null; user: number | null; ip: string | null; agent: string | null }
const NOBODY: Fields = { requestId: null, route: null, status: null, user: null, ip: null, agent: null };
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
/** At most this many writes wait (re-review round 2, N2-L2; slice 6 review, S6-H1). Past it, a refusal is folded into
    one count per type, written when the queue has drained; a sign-in, account change, SSRF block, server error or other
    event that must be one row each takes the place of the newest waiting refusal (which is folded), so refusals are
    shed first and the events detection and CERT-In need last. Only when the whole queue holds such events is one
    dropped, and then it is counted in `lost` and logged by type: memory is bounded, and nothing is lost uncounted. */
export const QUEUE_MAX = 50_000;
/** Shutdown waits at most this long for the queue, then folds the waiting refusals into one count row per type and
    waits once more; whatever is still unwritten is counted in `lost` and logged by type (N2-L2, S6-H1), so a rolling
    deploy never hangs on the log. */
export const CLOSE_DEADLINE_MS = 10_000;
/** At most one loss page in this time per server, as detection's lag page (N-L4). Kept in this process, because the
    database that would hold a shared claim is what is down. */
export const LOSS_PAGE_EVERY_MS = 15 * 60_000;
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
        await db.query('SELECT app.security_record($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [type, requestId, route, status, subject, day, ip === null ? null : seal(key, 'ip', ip), agent === null ? null : seal(key, 'agent', agent), repeats]);
        return;
      } catch (e) {
        // Midnight (UTC) passed between taking the key and writing: seal again under the new day's key, once.
        if ((e as { code?: string }).code !== 'EC020' || attempt > 0) throw e;
        cached = null;
      }
    }
  };
  // Writes wait in two queues and at most WRITERS run at once (re-review of slice 5, N-L3): a sweep, cap or shutdown
  // flush of thousands of counts takes at most WRITERS of the pool's connections, never the pool, so serving goes on
  // (Google SRE book, handling overload: background work gets a bounded share and never starves serving).
  // Both queues together are bounded (N2-L2) and shed by criticality (S6-H1), as the SRE book's load shedding does:
  // refusals, which the database lets a row count, are folded into one count per type first; events that must be one
  // row each are written first and dropped last, and a drop is counted, as Meta's Scribe drops only with accounting.
  // `released`: a count row made of events already counted as shed, so shedding it again does not count them twice (nit 2).
  interface Job { type: string; f: Fields; repeats: number; log: { error(o: object, m: string): void }; released?: true }
  // A queue whose take is O(1) whatever its length (an array's shift() copies once it is large).
  const fifo = () => {
    let items: Job[] = [], head = 0;
    return {
      get length() { return items.length - head; },
      push(j: Job) { items.push(j); },
      take(): Job { const j = items[head++]!; if (head > 1024 && head * 2 > items.length) { items = items.slice(head); head = 0; } return j; },
      newest(): Job { const j = items.pop()!; if (head >= items.length) { items = []; head = 0; } return j; },
      drain(): Job[] { const out = items.slice(head); items = []; head = 0; return out; },
      sum() { let n = 0; for (let i = head; i < items.length; i++) n += items[i]!.repeats; return n; },
    };
  };
  const urgent = fifo(), refusals = fifo();
  const queued = () => urgent.length + refusals.length;
  const shed = new Map<string, number>();
  let running = 0, shedTotal = 0, lost = 0, closed = false, failed = 0;
  const failLogged = new Map<string, number>();
  const writing = new Set<Job>();
  const lostBy: Record<string, number> = {};
  const drained: (() => void)[] = [];
  const count = (type: string, n: number) => { lost += n; lostBy[type] = (lostBy[type] ?? 0) + n; };
  // A drop is logged once per type, not once per event, so a flood cannot flood the server's own log too.
  const lose = (type: string, n: number, log: { error(o: object, m: string): void }, why: string) => {
    if (!lostBy[type]) log.error({ event: type, why }, 'security log: events of this type lost');
    count(type, n);
  };
  // The shed counts go back into the queue once it has drained: a few rows, one per type (split at the row bound), each
  // a count of many clients, so it names none of them (S6-M1).
  const release = () => {
    for (const [type, n] of shed) for (const r of countRows(n, perRow)) refusals.push({ type, f: NOBODY, repeats: r, log: app.log, released: true });
    shed.clear();
  };
  const pump = () => {
    if (!queued() && shed.size) release();
    while (running < WRITERS && queued()) {
      running++;
      const j = urgent.length ? urgent.take() : refusals.take();
      writing.add(j);
      void write(j.type, j.f, j.repeats).catch((e: Error) => {
        // A write the database refused is lost, and counted (S6-H1); after a shutdown that already counted it, not twice.
        // Logged once per type and minute, so a database failing fast cannot flood the server's log (S6R-L1); the rest
        // are in the minute's summary.
        const m = Math.floor(now() / 60_000);
        if (failLogged.get(j.type) !== m) { failLogged.set(j.type, m); j.log.error({ err: e, event: j.type }, 'security log write failed'); }
        failed += j.repeats;
        if (!closed) count(j.type, j.repeats);
      }).finally(() => { running--; writing.delete(j); pump(); if (!running && !queued()) for (const d of drained.splice(0)) d(); });
    }
  };
  const idle = () => (running || queued() ? new Promise<void>((r) => drained.push(r)) : Promise.resolve());
  const fold = (type: string, repeats: number) => { shed.set(type, (shed.get(type) ?? 0) + repeats); };
  const shedOne = (type: string, repeats: number) => {
    if (!shed.size) app.log.warn({ queued: queued() }, 'security log queue full; shedding refusals into counts');
    fold(type, repeats); shedTotal += repeats;
  };
  const send = (type: SecurityEventType, f: Fields, repeats = 1, log: { error(o: object, m: string): void } = app.log) => {
    if (AGGREGATED.has(type)) {
      if (queued() >= queueMax) { shedOne(type, repeats); return; }
      refusals.push({ type, f, repeats, log });
    } else {
      if (queued() >= queueMax) {
        if (!refusals.length) { lose(type, repeats, log, 'the queue is full of events that cannot be folded'); return; }
        const r = refusals.newest();
        if (r.released) fold(r.type, r.repeats); else shedOne(r.type, r.repeats);
      }
      urgent.push({ type, f, repeats, log });
    }
    pump();
  };
  const within = (p: Promise<void>) => new Promise<boolean>((r) => {
    const t = setTimeout(() => r(false), closeDeadlineMs); t.unref();
    void p.then(() => { clearTimeout(t); r(true); });
  });
  // Shutdown (N2-L2, S6-H1): wait for the queue up to the deadline, then fold the waiting refusals into one count per
  // type and wait once more; whatever is still unwritten after that is counted in `lost` by type, never silently lost.
  const close = async () => {
    if (await within(idle())) return;
    app.log.warn({ queued: queued() }, "security log: shutdown deadline passed; folding the queue's refusals into counts");
    for (const j of refusals.drain()) fold(j.type, j.repeats);
    pump();
    if (await within(idle())) return;
    closed = true;
    for (const j of [...urgent.drain(), ...refusals.drain()]) lose(j.type, j.repeats, app.log, 'shutdown deadline passed');
    for (const [type, n] of shed) lose(type, n, app.log, 'shutdown deadline passed');
    shed.clear();
    // A write still running past both deadlines is counted too; if it lands later, the count errs high, never low.
    for (const j of writing) lose(j.type, j.repeats, app.log, 'shutdown deadline passed while writing');
    app.log.error({ lost }, 'security log: shutdown deadline passed; events not written');
  };
  // One entry per (client or person, refusal type): the minute of its first row and how many came after it.
  const seen = new Map<string, Seen>();
  // First rows written per refusal type in the current minute (N2-L1).
  const budget = new Map<string, { minute: number; used: number }>();
  // A count above the column's bound (1,000,000 a row) is written as several rows, so none is refused and lost.
  const settle = (k: string, s: Seen) => { seen.delete(k); for (const n of countRows(s.more, perRow)) send(s.type, s.last, n); };
  const flush = (all = false) => { const m = Math.floor(now() / 60_000); for (const [k, s] of seen) if (all || s.minute < m) settle(k, s); };
  // The minute's summary (S6R-L1): what changed since the last report, logged once and, with losses, sent to onLoss.
  let lossTo: ((r: LossReport) => unknown) | null = null;
  let last = { minute: Math.floor(now() / 60_000), lostBy: {} as Record<string, number>, shed: 0, failed: 0 };
  // What was lost and not yet paged, and when the last page went out.
  let unpaged: LossReport | null = null, pagedAt = -Infinity;
  const merge = (a: LossReport | null, b: LossReport): LossReport => {
    if (!a) return b;
    const by = { ...a.lostBy };
    for (const [t, n] of Object.entries(b.lostBy)) by[t] = (by[t] ?? 0) + n;
    return { lost: a.lost + b.lost, lostBy: by, from: a.from, to: b.to };
  };
  const report = async (final = false): Promise<void> => {
    const at = now(), minute = Math.floor(at / 60_000);
    if (!final && minute === last.minute) return;
    const by: Record<string, number> = {};
    for (const [t, n] of Object.entries(lostBy)) if (n > (last.lostBy[t] ?? 0)) by[t] = n - (last.lostBy[t] ?? 0);
    const n = Object.values(by).reduce((a, b) => a + b, 0), shedNew = shedTotal - last.shed, failedNew = failed - last.failed;
    const from = new Date(last.minute * 60_000), to = new Date(final ? at : minute * 60_000);
    last = { minute, lostBy: { ...lostBy }, shed: shedTotal, failed };
    if (n || shedNew || failedNew) (n ? app.log.error : app.log.warn).call(app.log, { lost: n, lostBy: by, shed: shedNew, failed: failedNew, from, to }, 'security log: summary of the last minutes');
    if (n) unpaged = merge(unpaged, { lost: n, lostBy: by, from, to });
    if (!unpaged || !lossTo || (!final && at - pagedAt < LOSS_PAGE_EVERY_MS)) return;
    const page = unpaged, before = pagedAt;
    unpaged = null; pagedAt = at;
    // A page that fails is kept and tried again at the next report, with whatever was lost since.
    try { await lossTo(page); } catch (e) {
      unpaged = unpaged ? merge(page, unpaged) : page; pagedAt = before;
      app.log.error({ err: e }, 'security log: the loss alert could not be sent');
    }
  };
  const timer = setInterval(() => { flush(); void report(); }, 15_000);
  timer.unref();
  // What shutdown itself lost is paged too, within the same deadline (S6R2-L3): a deploy is when it happens.
  app.addHook('onClose', async () => { clearInterval(timer); flush(true); await close(); await within(report(true)); });
  /* Fastify calls onResponse only once the response has been sent, so a client that hung up early left no trace: guesses at
     a sign-in could be made without one (candidate 10). A connection that closes first is recorded too, once its answer
     is known: at once when the status is already decided, else when the handler answers. */
  const known = new WeakSet<FastifyRequest>(), left = new WeakSet<FastifyRequest>(), logged = new WeakSet<FastifyRequest>();
  app.addHook('onRequest', async (req, rep) => { rep.raw.once('close', () => { left.add(req); if (known.has(req)) record(req, rep); }); });
  app.addHook('onSend', async (req, rep) => { known.add(req); if (left.has(req)) record(req, rep); });
  app.addHook('onResponse', async (req, rep) => { record(req, rep); });
  const record = (req: FastifyRequest, rep: FastifyReply): void => {
    if (logged.has(req)) return;
    logged.add(req);
    const type = securityEvent(req.method, req.routeOptions.url, rep.statusCode, req.errorCode, req.plainHttp, req.securityOutcome);
    if (!type) return;
    const user = req.securityUser ?? req.session?.userId ?? null;
    const f: Fields = { requestId: req.id, route: req.routeOptions.url ?? null, status: rep.statusCode, user, ip: req.ip, agent: agentOf(req.headers['user-agent']) };
    if (AGGREGATED.has(type)) {
      const k = `${type}|${user !== null ? `u${user}` : `i${clientKey(req.ip)}`}`, minute = Math.floor(now() / 60_000), s = seen.get(k);
      if (s && s.minute === minute) { s.more++; s.last = f; return; }
      if (s) settle(k, s);
      // The first-row budget bounds signed-out clients only (S6-M1): a signed-in person's refusals get their own rows
      // unless the queue is full (then they are shed into a count, like every refusal; nit 3), so per-person detection (PROBING) sees every one, and they are already bounded by the number of accounts
      // and each person's rate limits. Past the budget, a signed-out client's refusal joins its type's one overflow
      // count, which names no one: never the person or address that happened to come last.
      const b = budget.get(type), used = b && b.minute === minute ? b.used : 0;
      if (user === null && used >= firstRows) {
        const ok = `${type}|*`, o = seen.get(ok);
        if (o && o.minute === minute) { o.more++; return; }
        if (o) settle(ok, o);
        seen.set(ok, { type, minute, more: 1, last: NOBODY });
        return;
      }
      if (user === null) budget.set(type, { minute, used: used + 1 });
      if (seen.size >= AGGREGATE_KEYS) flush(true);
      seen.set(k, { type, minute, more: 0, last: f });
    }
    send(type, f, 1, req.log);
  };
  return { dayKey, flush, idle, report, onLoss: (fn) => { lossTo = fn; }, stats: () => ({ shed: shedTotal, lost, lostBy: { ...lostBy } }) };
}
