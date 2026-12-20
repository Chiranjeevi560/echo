import type pg from 'pg';
import type { PagerPort, PushMessage, PushNotificationPort } from '../../../application/ports.ts';
import { evaluate, LAG_PAGE_AFTER_MS, MAX_CLAIMS_PER_TICK, onCall, type Rota } from '../../../domain/detection.ts';

interface Log { info(o: object, m: string): void; error(o: object, m: string): void }
/** PURGE_ENTITIES reads this many entries a run (migration 0017). A page that was mostly deletions means more of the same
 *  behind it, so the job is due again at once (S7-L5); else it waits its minute. */
export const ENTITY_PAGE = 2000;
/** Claims one due job with SKIP LOCKED and runs it in the same transaction; a failure backs the job off (ADR 0005). */
export async function runOneJob(pool: pg.Pool, log?: Log): Promise<string | null> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const name = (await c.query('SELECT app.claim_job() j')).rows[0].j as string | null;
    if (name) {
      await c.query('SAVEPOINT job');
      try {
        const n = (await c.query('SELECT app.run_job($1) n', [name])).rows[0].n as number;
        if (name === 'PURGE_ENTITIES' && n * 2 >= ENTITY_PAGE) await c.query('SELECT app.job_again($1)', [name]);
        log?.info({ job: name, rows: n }, 'job ran');
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT job');
        await c.query('SELECT app.job_failed($1,$2)', [name, (e as Error).message]);
        log?.error({ job: name, err: e }, 'job failed');
      }
    }
    await c.query('COMMIT');
    return name;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}

const TEXT: Record<string, (author: string) => string> = {
  CARD_PUBLISHED: (a) => `@${a} posted today's card`, THREAD_MESSAGE: (a) => `@${a} replied in a thread`,
};
/** Events delivered at the same time by one server. */
export const LANES = 4;
/** What one pass did: messages the push service answered, and those it refused for what they are (S7-L3). */
export interface Tally { answered: number; refused: number }
/** A pass is paged when at least this many messages were refused and they are half or more of those answered. */
export const REFUSED_PAGE_MIN = 5;
export const mostlyRefused = (t: Tally): boolean => t.refused >= REFUSED_PAGE_MIN && t.refused * 2 >= t.answered;
/** Delivers the outbox until nothing is due (D01-10), one transaction per event, LANES events at a time. The row is
 *  claimed with SKIP LOCKED and stays locked until its COMMIT, so a crash before COMMIT leaves it for the next run: at
 *  least once, never lost. One event per transaction keeps a slow push from holding many rows, and from being undone by
 *  the server's idle-in-transaction limit together with deliveries that already succeeded. Tokens the push service
 *  rejects as unregistered are dropped. Only the phones that were not reached are tried again, and the database closes
 *  an event that keeps failing (migration 0017, candidates 21 and 46). It stops taking events after `forMs`, so a tick
 *  ends even when events come as fast as they go (candidate 11). Refused messages are counted in `tally`, logged, and
 *  noted on their event, never with a token. */
export async function deliverOutbox(pool: pg.Pool, push: PushNotificationPort, log?: Log, forMs = 50_000, tally: Tally = { answered: 0, refused: 0 }): Promise<number> {
  const until = performance.now() + forMs;
  let done = 0;
  const lane = async () => {
    while (performance.now() < until) {
      const r = await deliverOne(pool, push, log, tally);
      if (r === null) return;
      if (r) done++;
    }
  };
  const failed = (await Promise.allSettled(Array.from({ length: LANES }, lane))).find((e) => e.status === 'rejected');
  if (failed) throw failed.reason;
  return done;
}
/** One event: true when every phone is settled, false when it will be tried again, null when nothing is due. */
async function deliverOne(pool: pg.Pool, push: PushNotificationPort, log: Log | undefined, tally: Tally): Promise<boolean | null> {
  const c = await pool.connect();
  let broken: Error | undefined, out: boolean | null = null;
  try {
    await c.query('BEGIN');
    const o = (await c.query('SELECT * FROM app.claim_outbox(1)')).rows[0] as { outbox_id: string; topic: string; payload: Record<string, unknown> } | undefined;
    if (o) {
      out = false;
      const again = async (why: string, settled: string[]) => {
        const more = (await c.query('SELECT app.outbox_retry($1, $2, $3) again', [o.outbox_id, why, settled])).rows[0].again as boolean;
        if (!more) log?.error({ outbox: o.outbox_id }, 'outbox event given up after its last try');
      };
      await c.query('SAVEPOINT outbox');
      try {
        const targets = (await c.query('SELECT * FROM app.push_targets($1)', [o.outbox_id])).rows as { token: string; author: string }[];
        const messages: PushMessage[] = targets.map((t) => ({ token: t.token, title: 'Echo', body: TEXT[o.topic]!(t.author),
          data: { kind: o.topic, entityId: String(o.payload.entity_id ?? '') } }));
        const results = messages.length ? await push.send(messages) : [];
        for (const [j, r] of results.entries()) if (!r.ok && r.reason === 'INVALID_TOKEN') await c.query('SELECT app.drop_push_token($1)', [messages[j]!.token]);
        const refused = results.filter((r) => !r.ok && r.reason === 'REFUSED').length;
        tally.answered += results.length; tally.refused += refused;
        const note = refused ? `refused by the push service: ${refused} of ${messages.length}` : null;
        if (refused) log?.error({ outbox: o.outbox_id, topic: o.topic, refused, of: messages.length }, 'the push service refused messages; they are not tried again');
        // Settled: sent, dropped, or refused for what it is. Anything else, and a message with no answer, is tried again.
        const settled = messages.filter((_, j) => { const r = results[j]; return r !== undefined && (r.ok || r.reason === 'INVALID_TOKEN' || r.reason === 'REFUSED'); }).map((m) => m.token);
        if (settled.length < messages.length) await again(note ? `push failed for some recipients; ${note}` : 'push failed for some recipients', settled);
        else { await c.query('SELECT app.outbox_done($1, $2)', [o.outbox_id, note]); out = true; }
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT outbox');
        await again((e as Error).message, []);
        log?.error({ outbox: o.outbox_id, err: e }, 'outbox delivery failed');
      }
    }
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}

export const RUNBOOK = 'docs/runbooks/cert-in-incident.md', PUSH_RUNBOOK = 'docs/runbooks/push-refused.md';
/** One outage, one page: a server pages refused pushes at most this often. */
export const PUSH_PAGE_EVERY_MS = 15 * 60_000;
/** Judges the security log's next window with the detection rules (LR-03) and pages the person on call for each rule
 *  that fires. The window is claimed in the same transaction as the pages are sent: a page that fails rolls the claim
 *  back, so the window is judged again on the next tick (at least once, never lost). Returns the pages sent. */
export async function detectOnce(pool: pg.Pool, pager: PagerPort, rota: Rota, at: () => Date = () => new Date()): Promise<number> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const rows = (await c.query('SELECT * FROM app.security_detect_claim()')).rows as { window_from: Date; window_to: Date; event_type: string; subject: Buffer | null; n: number }[];
    let sent = 0;
    if (rows.length) {
      const firing = evaluate(rows.map((r) => ({ type: r.event_type, subject: r.subject ? r.subject.toString('hex') : null, n: r.n })));
      const who = onCall(rota, at());
      for (const f of firing) {
        await pager.page({ rule: f.rule.id, severity: f.rule.severity, count: f.count, from: rows[0]!.window_from, to: rows[0]!.window_to, onCall: who.primary, runbook: RUNBOOK,
          summary: `${f.rule.summary}: ${f.count} in the window${f.subject ? ` for subject ${f.subject.slice(0, 12)}` : f.others ? ` across ${f.others} more subjects` : ''}` });
        sent++;
      }
    }
    await c.query('COMMIT');
    return sent;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}
/** Pages DETECTION_LAG when detection is more than 15 minutes behind, from one server only and at most once every 15
 *  minutes while it stays behind (re-review of slice 5, N-L4: one outage, one page). The page is sent while this server
 *  holds the detection row (app.security_lag_claim), and the time of the page is committed only if it was sent, so a
 *  failed page is tried again on the next tick. Returns whether a page was sent. */
export async function pageLag(pool: pg.Pool, pager: PagerPort, rota: Rota, at: () => Date = () => new Date()): Promise<boolean> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const ms = (await c.query('SELECT extract(epoch FROM app.security_lag_claim(make_interval(secs => $1))) * 1000 AS ms', [LAG_PAGE_AFTER_MS / 1000])).rows[0].ms as number | null;
    if (ms !== null) {
      const behind = Number(ms), to = at(), who = onCall(rota, to);
      await pager.page({ rule: 'DETECTION_LAG', severity: 'page', count: Math.round(behind / 60_000), from: new Date(to.getTime() - behind), to, onCall: who.primary, runbook: RUNBOOK,
        summary: `detection is ${Math.round(behind / 60_000)} minutes behind (workers or the pager were down); catching up now` });
    }
    await c.query('COMMIT');
    return ms !== null;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}
/** Judges every window that is due, oldest first, until detection is caught up (review of slice 2, M4): each claim is
 *  at most an hour of events, so an outage of the workers or the pager delays judging but never skips it. When
 *  detection is more than 15 minutes behind, DETECTION_LAG is paged first (pageLag): a gap is itself an alert (Google
 *  SRE book, monitoring). Stops when a claim gets nothing new: caught up, or another server holds the claim. Returns
 *  pages sent. */
export async function detectAll(pool: pg.Pool, pager: PagerPort, rota: Rota, at: () => Date = () => new Date()): Promise<number> {
  const lag = async () => Number((await pool.query('SELECT extract(epoch FROM app.security_detection_lag()) * 1000 AS ms')).rows[0].ms);
  let sent = 0, behind = await lag(), lagFailed: unknown = null;
  // A failed lag page does not hold back the windows that need no page; it is thrown at the end, for the log.
  try { if (await pageLag(pool, pager, rota, at)) sent++; } catch (e) { lagFailed = e; }
  for (let i = 0; i < MAX_CLAIMS_PER_TICK; i++) {
    sent += await detectOnce(pool, pager, rota, at);
    const now = await lag();
    if (now >= behind) break;
    behind = now;
  }
  if (lagFailed) throw lagFailed;
  return sent;
}
/** Each tick: every due job, then detection, then the outbox. Each stage is on its own, so one that fails keeps none of the
 *  others from running (candidates 11 and 15), and detection, which watches for attacks, never waits for pushes. A tick
 *  still running when the next is due is left to finish. stop() waits for it. */
export function startWorker(pool: pg.Pool, log?: Log, everyMs = 60_000, push?: PushNotificationPort, detection?: { pager: PagerPort; rota: Rota }): { stop(): Promise<void> } {
  let current: Promise<void> = Promise.resolve(), stopped = false, running = false, pagedAt = -Infinity;
  const stage = async (name: string, work: () => Promise<unknown>) => {
    if (!stopped) await work().catch((e: Error) => log?.error({ err: e, stage: name }, 'a worker stage failed; it is tried again next tick'));
  };
  const tick = () => {
    if (running) return;
    running = true;
    current = (async () => {
      await stage('jobs', async () => { for (let i = 0; i < 50 && !stopped; i++) if (!(await runOneJob(pool, log))) break; });
      if (detection) await stage('detection', () => detectAll(pool, detection.pager, detection.rota));
      if (!push) return;
      const from = new Date(), tally: Tally = { answered: 0, refused: 0 };
      await stage('outbox', () => deliverOutbox(pool, push, log, undefined, tally));
      if (detection && mostlyRefused(tally) && performance.now() - pagedAt >= PUSH_PAGE_EVERY_MS) await stage('push page', async () => {
        const to = new Date();
        await detection.pager.page({ rule: 'PUSH_REFUSED', dedup: 'PUSH_REFUSED', severity: 'page', count: tally.refused, from, to, onCall: onCall(detection.rota, to).primary, runbook: PUSH_RUNBOOK,
          summary: `the push service refused ${tally.refused} of ${tally.answered} notifications; they are not tried again` });
        pagedAt = performance.now();
      });
    })().finally(() => { running = false; });
  };
  tick();
  const timer = setInterval(() => { if (!stopped) tick(); }, everyMs);
  timer.unref();
  return { async stop() { stopped = true; clearInterval(timer); await current; } };
}
