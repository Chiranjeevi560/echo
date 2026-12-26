import { errorText, type TrackEvent } from '@echo/shared/contracts';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/* Where the API lives. On a phone in development it is the Mac running Expo, on port 3000. */
const fromMetro = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' ? '' : fromMetro ? `http://${fromMetro}:3000` : 'http://localhost:3000');

/* The sign-in token lives in the keychain (iOS) or keystore (Android). The web build is for testing only. */
export const store = {
  async get(k: string): Promise<string | null> {
    if (Platform.OS === 'web') { try { return localStorage.getItem(k); } catch { return null; } }
    return SecureStore.getItemAsync(k);
  },
  async set(k: string, v: string | null): Promise<void> {
    if (Platform.OS === 'web') { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } return; }
    if (v === null) await SecureStore.deleteItemAsync(k); else await SecureStore.setItemAsync(k, v);
  },
};
/** The stored token's key. */
export const TOKEN = 'echo-token';
let token: string | null = null;
export const loadToken = async (): Promise<boolean> => { token = await store.get(TOKEN); return token !== null; };
export const saveToken = async (t: string | null): Promise<void> => { token = t; await store.set(TOKEN, t); };

export class ApiError extends Error {
  status: number; reason: string | undefined;
  constructor(status: number, code: string, reason?: string) { super(code); this.status = status; this.reason = reason; }
}
/** Every signed-in change carries a fresh Idempotency-Key, so a retried request is applied once (D01-09). */
const idem = (method: string, path: string): Record<string, string> =>
  method === 'GET' || /^\/v1\/(auth|dev)\//.test(path) ? {} : { 'idempotency-key': Crypto.randomUUID().replace(/-/g, '') };
export async function api<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API_URL + path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...idem(method, path), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, 'OFFLINE'); }
  const j = await r.json().catch(() => ({})) as { error?: string; reason?: string };
  if (!r.ok) throw new ApiError(r.status, j.error ?? 'INTERNAL', j.reason);
  return j as T;
}
/* Export, deletion and new recovery codes need a sign-in within five minutes. Development builds confirm with a
   development-only route; store builds have no passkeys yet (needs a domain), so people are asked to sign in again. */
export async function withStepUp<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (!(e instanceof ApiError) || e.message !== 'STEP_UP') throw e;
    const m = await api<{ dev: boolean }>('GET', '/v1/auth/methods');
    if (!m.dev) throw new ApiError(403, 'PHONE_STEP_UP');
    await api('POST', '/v1/dev/stepup', {});
    return fn();
  }
}
export const explain = (e: unknown): string => (e instanceof ApiError ? errorText(e.message, e.reason) : 'Something went wrong. Try again.');

/* Telemetry. Nothing is queued until Personalization is on, and Ghost Mode stops it. */
let on = false, era = 0, queue: object[] = [], device: string | null = null, session = Crypto.randomUUID(); // one id per foreground visit (D05-07)
/** Starts a new session id; called when the app comes to the foreground. */
export const newSession = (): void => { session = Crypto.randomUUID(); };
let timer: ReturnType<typeof setTimeout> | undefined;
/** Sends what waits in ten seconds, and again while anything is left. With nothing waiting no timer runs: the phone can
 *  sleep, and a test run can end (S7-L9). */
const soon = (): void => { timer ??= setTimeout(() => { timer = undefined; void flush().finally(() => { if (queue.length) soon(); }); }, 10_000); };
export function setTelemetry(enabled: boolean): void { if (!enabled) { queue = []; era++; clearTimeout(timer); timer = undefined; } on = enabled; }
export function track(e: TrackEvent): void {
  if (!on) return;
  queue.push({ ...e, event_id: Crypto.randomUUID(), occurred_at: new Date().toISOString(), session_id: session });
  soon();
  if (queue.length >= 25) void flush();
}
export async function flush(): Promise<void> {
  if (!on || !queue.length || !token) return;
  // A batch belongs to the session it was queued in: it goes out under that session's token, and is queued again only
  // while telemetry has stayed on since. Off and on again may be another person (scan candidate 47).
  const events = queue.splice(0, 50), mine = era, auth = `Bearer ${token}`;
  device ??= (await store.get('echo-device')) ?? Crypto.randomUUID();
  await store.set('echo-device', device);
  if (era !== mine) return;
  try { await api('POST', '/v1/events', { events }, { 'x-echo-device': device, authorization: auth }); } catch { if (on && era === mine && queue.length < 200) { queue.unshift(...events); soon(); } }
}
