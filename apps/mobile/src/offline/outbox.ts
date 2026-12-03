/* Optimistic writes with an outbox (D02-09). A change is written to the phone first (well under a frame), then sent;
   if the phone is offline or the server is busy it stays queued and is sent again later, in order, with the same
   Idempotency-Key every time, so the server applies it exactly once (D01-09).

   Once-only has one limit: the server keeps keys for 24 hours (PURGE_IDEMPOTENCY). An item that may already have
   been applied is given up 23 hours after it first may have reached the server (`reached_at`), rather than risk
   applying it twice, and the person is told (`expired`, shown on the Log screen). Only an answer that proves the
   server saw the request starts that clock: a timeout, a request still in flight or a server error
   (`mayHaveApplied`). A failure with no answer at all (status 0) does not (final review of Wave 2B, finding 1: a
   capture made in airplane mode was tried once while offline, counted as an attempt, and dropped without a word a
   day later). The cost, recorded in ADR 0012: a request that did reach the server and lost its answer, followed by
   23 hours with no answer of any kind, is sent once more and shows twice in the Log, where it can be deleted.
   Nothing is lost silently.

   Each item belongs to the person who queued it. A replay sends only the signed-in person's items, checked again
   just before each send (review finding 1: a session that ended with a 401 left its items behind, and the next
   person's replay posted them into the next person's account). Anyone else's items are skipped and kept: an expired
   session's captures wait for the same person to sign in again (owner decision, 2026-12-04), and are never sent
   under another account. A 401 is not counted as an attempt: the server refused the request before applying it, so
   the 23-hour rule, which guards against applying twice, does not start (else a capture made offline would be
   dropped when its owner signed back in a day later). */
import type { LocalDb } from './db';

export type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Sends one request; throws an error with a numeric `status` (0 when the network failed) unless it succeeded. */
export type Send = (method: Method, path: string, body: unknown, headers: Record<string, string>) => Promise<unknown>;
export interface Item { id: number; owner: string; idem_key: string; method: Method; path: string; body: string | null; label: string | null; created_at: number; attempts: number; next_at: number; last_error: string | null; held_since: number | null; reached_at: number | null }
export interface ReplayResult { sent: number; waiting: number; rejected: Item[]; expired: Item[]; held: number }
/** Who is signed in right now, read before every send; null while nobody is. */
export type Owner = () => string | null;

export const KEY_LIFETIME_MS = 23 * 3600_000;
/* Captures kept for a person whose session expired (owner decisions, 2026-12-04): they wait at most 30 days from
   when they started waiting (`held_since`), and the sign-in screen warns once any is within 2 days of removal. Anyone
   at the sign-in screen may also discard them, after confirming. Neither ever touches the signed-in person's own. */
export const HELD_LIMIT_MS = 30 * 86_400_000, HELD_WARN_MS = 2 * 86_400_000;
export interface HeldSummary { count: number; endingSoon: number; nextRemovalAt: number | null }
const BACKOFF_MAX_MS = 5 * 60_000;
/** Worth trying again later: no network, timeouts, rate limits, a request still in flight, server errors, signed out. */
export const retryable = (status: number): boolean => status === 0 || status === 401 || status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
/** An answer that proves the server saw the request, so it may have applied it: the 23-hour clock starts. */
export const mayHaveApplied = (status: number): boolean => status === 408 || status === 409 || status >= 500;
export const backoff = (attempts: number): number => Math.min(BACKOFF_MAX_MS, 1000 * 2 ** Math.max(0, attempts - 1));

export class Outbox {
  private flight: Promise<ReplayResult> | null = null;
  constructor(private readonly db: LocalDb, private readonly newKey: () => string, private readonly now: () => number = Date.now) {}

  /** Queues a change and returns at once; the caller shows it as done and calls replay(). */
  async enqueue(owner: string, method: Method, path: string, body: unknown, label?: string): Promise<Item> {
    const key = this.newKey();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw new Error('bad idempotency key');
    await this.db.run('INSERT INTO outbox (owner, idem_key, method, path, body, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [owner, key, method, path, body === undefined ? null : JSON.stringify(body), label ?? null, this.now()]);
    return (await this.db.all<Item>('SELECT * FROM outbox WHERE idem_key = ?', [key]))[0]!;
  }

  /** Removes kept captures that have waited 30 days, other than `except`'s (the signed-in person). Returns how many. */
  async pruneHeld(except: string | null): Promise<number> {
    // A capture of someone else's with no clock yet (a wipe that never ran, or a store upgraded from version 2) starts
    // waiting now (final review of Wave 2B, finding 9: such captures were counted but never removed or warned about).
    await this.db.run("UPDATE outbox SET held_since = ? WHERE held_since IS NULL AND path = '/v1/capture' AND (? IS NULL OR owner <> ?)", [this.now(), except, except]);
    const r = await this.db.run('DELETE FROM outbox WHERE held_since IS NOT NULL AND held_since <= ? AND (? IS NULL OR owner <> ?)', [this.now() - HELD_LIMIT_MS, except, except]);
    return r.changes;
  }

  /** Captures waiting on this phone for people other than `except` (everyone's when null), after removing any past
      30 days: how many, how many are removed within 2 days, and when the next goes. For the sign-in screen. */
  async heldCaptures(except: string | null): Promise<HeldSummary> {
    await this.pruneHeld(except);
    const r = (await this.db.all<{ n: number; soon: number; first: number | null }>(
      "SELECT count(*) AS n, count(CASE WHEN held_since <= ? THEN 1 END) AS soon, min(held_since) AS first FROM outbox WHERE path = '/v1/capture' AND (? IS NULL OR owner <> ?)",
      [this.now() - HELD_LIMIT_MS + HELD_WARN_MS, except, except]))[0];
    return { count: Number(r?.n ?? 0), endingSoon: Number(r?.soon ?? 0), nextRemovalAt: r?.first == null ? null : Number(r.first) + HELD_LIMIT_MS };
  }

  /** The Discard button: removes every capture kept for someone other than `except`. Returns how many. */
  async discardHeld(except: string | null): Promise<number> {
    return (await this.db.run("DELETE FROM outbox WHERE path = '/v1/capture' AND (? IS NULL OR owner <> ?)", [except, except])).changes;
  }

  /** What is waiting: one person's items, or every item when no owner is given (tests and the wipe check). */
  pending(owner?: string): Promise<Item[]> {
    return owner === undefined ? this.db.all<Item>('SELECT * FROM outbox ORDER BY id') : this.db.all<Item>('SELECT * FROM outbox WHERE owner = ? ORDER BY id', [owner]);
  }

  /** Sends what is due, oldest first. Only one replay runs at a time; a second caller shares the running one. */
  replay(send: Send, owner: Owner): Promise<ReplayResult> {
    this.flight ??= this.drain(send, owner).finally(() => { this.flight = null; });
    return this.flight;
  }

  private async drain(send: Send, owner: Owner): Promise<ReplayResult> {
    const out: ReplayResult = { sent: 0, waiting: 0, rejected: [], expired: [], held: 0 };
    const first = owner();
    await this.pruneHeld(first);
    // The signed-in person's captures are no longer waiting, all of them at once (final review of Wave 2B, finding 2:
    // clearing them one by one inside the loop missed every item after the first that could not be sent).
    if (first !== null) await this.db.run('UPDATE outbox SET held_since = NULL WHERE owner = ? AND held_since IS NOT NULL', [first]);
    for (const item of await this.pending()) {
      // Checked per item, in the same tick as the send reads its token: a sign-out or a new sign-in mid-drain stops
      // the old person's items from going out under anyone else's session.
      const who = owner();
      if (who === null) break;
      if (item.owner !== who) { // someone else's: kept for them (its clock started in pruneHeld), never sent under this session
        out.held++; continue;
      }
      const now = this.now();
      if (item.reached_at !== null && now - item.reached_at > KEY_LIFETIME_MS) {
        await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.expired.push(item); continue;
      }
      // Order matters (a delete after its capture): stop at the first item that is not due yet.
      if (item.next_at > now) break;
      try {
        await send(item.method, item.path, item.body === null ? undefined : JSON.parse(item.body), { 'idempotency-key': item.idem_key });
        await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.sent++;
      } catch (e) {
        const status = typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 0;
        if (status === 401) break; // signed out: refused before anything was applied; not an attempt
        if (!retryable(status)) { await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.rejected.push({ ...item, last_error: String((e as Error).message) }); continue; }
        await this.db.run('UPDATE outbox SET attempts = attempts + 1, next_at = ?, last_error = ?, reached_at = coalesce(reached_at, ?) WHERE id = ?',
          [now + backoff(item.attempts + 1), String((e as Error).message).slice(0, 200), mayHaveApplied(status) ? now : null, item.id]);
        break;
      }
    }
    const who = owner();
    out.waiting = who === null ? 0 : (await this.pending(who)).length;
    return out;
  }
}
