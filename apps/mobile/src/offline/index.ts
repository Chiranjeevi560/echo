/* The app's single offline store and outbox, opened once. Where no encrypted store exists (Expo Go, the web test
   build), changes go straight to the server, still with an idempotency key. */
import * as Crypto from 'expo-crypto';
import { api, ApiError } from '../api';
import { FULL_WIPE, readSnapshot, saveSnapshot, wipe, type LocalDb, type WipeScope } from './db';
import { Outbox, type HeldSummary, type Method, type ReplayResult } from './outbox';
import { openOfflineDb } from './sqlite';

let opening: Promise<{ db: LocalDb; outbox: Outbox } | null> | null = null;
export function offline(): Promise<{ db: LocalDb; outbox: Outbox } | null> {
  opening ??= openOfflineDb().then((db) => (db ? { db, outbox: new Outbox(db, () => Crypto.randomUUID().replace(/-/g, '')) } : null));
  return opening;
}

/* Whose store this is right now: the signed-in person's user id, set once /v1/me answers and cleared first thing when
   a session ends. Nothing is queued, sent, saved or shown from the store while it is null. */
let current: string | null = null;
export const setOwner = (userId: number | null): void => { current = userId === null ? null : String(userId); };
export const owner = (): string | null => current;

const send = (method: Method, path: string, body: unknown, headers: Record<string, string>) => api(method, path, body, headers);
let listeners: ((r: ReplayResult) => void)[] = [];
/** Called after each replay, so screens can show what is still waiting and what the server refused. */
export const onReplay = (fn: (r: ReplayResult) => void): (() => void) => { listeners.push(fn); return () => { listeners = listeners.filter((l) => l !== fn); }; };

/** Sends what is queued; called on start, when the app becomes active, after each queued write, and on a timer. */
export async function replay(): Promise<ReplayResult | null> {
  const o = await offline();
  if (!o) return null;
  const r = await o.outbox.replay(send, owner);
  for (const l of listeners) l(r);
  return r;
}

/** Writes now and sends when it can (optimistic). Returns 'QUEUED' or 'SENT'. */
export async function queue(method: Method, path: string, body: unknown, label?: string): Promise<'QUEUED' | 'SENT'> {
  const o = await offline(), who = owner();
  if (!o) { await api(method, path, body); return 'SENT'; }
  if (who === null) throw new ApiError(401, 'SIGN_IN'); // a session is ending: queue nothing under it
  await o.outbox.enqueue(who, method, path, body, label);
  void replay().catch(() => undefined);
  return 'QUEUED';
}

/** Loads fresh data and keeps a copy; offline, returns the last copy instead (drafts and the feed in airplane mode). */
export async function loadWithSnapshot<T>(name: string, load: () => Promise<T>): Promise<{ data: T; savedAt: number | null }> {
  const o = await offline(), who = owner();
  try {
    const data = await load();
    // Saved only if the same person is still signed in once the data arrives.
    if (o && who !== null && owner() === who) await saveSnapshot(o.db, who, name, data).catch(() => undefined);
    return { data, savedAt: null };
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 0) || !o || who === null) throw e;
    const s = await readSnapshot<T>(o.db, who, name);
    if (!s) throw e;
    return { data: s.data, savedAt: s.savedAt };
  }
}

/** Ending a session: see wipe() in db.ts for what goes and what an expired session keeps (one transaction). */
export async function wipeOffline(scope: WipeScope = FULL_WIPE): Promise<void> { const o = await offline(); if (o) await wipe(o.db, scope); }
/** Captures kept on this phone for someone other than the signed-in person (for the sign-in screen). */
export async function heldCaptures(): Promise<HeldSummary> { const o = await offline(); return o ? o.outbox.heldCaptures(owner()) : { count: 0, endingSoon: 0, nextRemovalAt: null }; }
/** Discards them (the sign-in screen's Discard, after its confirm step). */
export async function discardHeldCaptures(): Promise<number> { const o = await offline(); return o ? o.outbox.discardHeld(owner()) : 0; }
