/* Optimistic writes with an outbox (D02-09). A change is written to the phone first (well under a frame), then sent;
   if the phone is offline or the server is busy it stays queued and is sent again later, in order, with the same
   Idempotency-Key every time, so the server applies it exactly once (D01-09).

   Once-only has one limit: the server keeps keys for 24 hours (PURGE_IDEMPOTENCY). An item that was already tried
   once may have reached the server, so after 23 hours it is given up rather than risk applying it twice. An item
   that was never sent has no such risk and waits as long as it needs. */
import type { LocalDb } from './db';

export type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Sends one request; throws an error with a numeric `status` (0 when the network failed) unless it succeeded. */
export type Send = (method: Method, path: string, body: unknown, headers: Record<string, string>) => Promise<unknown>;
export interface Item { id: number; idem_key: string; method: Method; path: string; body: string | null; label: string | null; created_at: number; attempts: number; next_at: number; last_error: string | null }
export interface ReplayResult { sent: number; waiting: number; rejected: Item[]; expired: Item[] }

export const KEY_LIFETIME_MS = 23 * 3600_000;
const BACKOFF_MAX_MS = 5 * 60_000;
/** Worth trying again later: no network, timeouts, rate limits, a request still in flight, server errors, signed out. */
export const retryable = (status: number): boolean => status === 0 || status === 401 || status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
export const backoff = (attempts: number): number => Math.min(BACKOFF_MAX_MS, 1000 * 2 ** Math.max(0, attempts - 1));

export class Outbox {
  private flight: Promise<ReplayResult> | null = null;
  constructor(private readonly db: LocalDb, private readonly newKey: () => string, private readonly now: () => number = Date.now) {}

  /** Queues a change and returns at once; the caller shows it as done and calls replay(). */
  async enqueue(method: Method, path: string, body: unknown, label?: string): Promise<Item> {
    const key = this.newKey();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw new Error('bad idempotency key');
    await this.db.run('INSERT INTO outbox (idem_key, method, path, body, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [key, method, path, body === undefined ? null : JSON.stringify(body), label ?? null, this.now()]);
    return (await this.db.all<Item>('SELECT * FROM outbox WHERE idem_key = ?', [key]))[0]!;
  }

  pending(): Promise<Item[]> { return this.db.all<Item>('SELECT * FROM outbox ORDER BY id'); }

  /** Sends what is due, oldest first. Only one replay runs at a time; a second caller shares the running one. */
  replay(send: Send): Promise<ReplayResult> {
    this.flight ??= this.drain(send).finally(() => { this.flight = null; });
    return this.flight;
  }

  private async drain(send: Send): Promise<ReplayResult> {
    const out: ReplayResult = { sent: 0, waiting: 0, rejected: [], expired: [] };
    for (const item of await this.pending()) {
      const now = this.now();
      if (item.attempts > 0 && now - item.created_at > KEY_LIFETIME_MS) {
        await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.expired.push(item); continue;
      }
      // Order matters (a delete after its capture): stop at the first item that is not due yet.
      if (item.next_at > now) break;
      try {
        await send(item.method, item.path, item.body === null ? undefined : JSON.parse(item.body), { 'idempotency-key': item.idem_key });
        await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.sent++;
      } catch (e) {
        const status = typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 0;
        if (!retryable(status)) { await this.db.run('DELETE FROM outbox WHERE id = ?', [item.id]); out.rejected.push({ ...item, last_error: String((e as Error).message) }); continue; }
        await this.db.run('UPDATE outbox SET attempts = attempts + 1, next_at = ?, last_error = ? WHERE id = ?', [now + backoff(item.attempts + 1), String((e as Error).message).slice(0, 200), item.id]);
        break;
      }
    }
    out.waiting = (await this.pending()).length;
    return out;
  }
}
