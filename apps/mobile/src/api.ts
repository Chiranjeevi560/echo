import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/* Where the API lives. On a phone in development it is the Mac running Expo, on port 3000. */
const fromMetro = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' ? '' : fromMetro ? `http://${fromMetro}:3000` : 'http://localhost:3000');

/* The sign-in token lives in the keychain (iOS) or keystore (Android). The web build is for testing only. */
const store = {
  async get(k: string): Promise<string | null> {
    if (Platform.OS === 'web') { try { return localStorage.getItem(k); } catch { return null; } }
    return SecureStore.getItemAsync(k);
  },
  async set(k: string, v: string | null): Promise<void> {
    if (Platform.OS === 'web') { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } return; }
    if (v === null) await SecureStore.deleteItemAsync(k); else await SecureStore.setItemAsync(k, v);
  },
};
let token: string | null = null;
export const loadToken = async (): Promise<boolean> => { token = await store.get('echo-token'); return token !== null; };
export const saveToken = async (t: string | null): Promise<void> => { token = t; await store.set('echo-token', t); };

export class ApiError extends Error {
  status: number; reason: string | undefined;
  constructor(status: number, code: string, reason?: string) { super(code); this.status = status; this.reason = reason; }
}
export async function api<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API_URL + path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, 'OFFLINE'); }
  const j = await r.json().catch(() => ({})) as { error?: string; reason?: string };
  if (!r.ok) throw new ApiError(r.status, j.error ?? 'INTERNAL', j.reason);
  return j as T;
}
const TEXT: Record<string, string> = {
  OFFLINE: 'Cannot reach Echo. Check your connection and that the server is running.', SIGN_IN: 'Your session ended. Sign in again.', SLOW_DOWN: 'Too many tries. Wait a minute, then try again.',
  HANDLE_TAKEN: 'That handle is taken. Pick another.', CONFLICT: 'You already posted a card today.', OPENS_AT_9PM: 'Drafts open at 9 PM.', GHOST_MODE: 'Ghost Mode is on, so nothing was saved.',
  CONSENT_NEEDED: 'Turn on Personalization in You to save things.', SENSITIVE_CONSENT_NEEDED: 'This looks sensitive. Turn on Sensitive items in You to save it.',
  NO_SUCH_PERSON: 'No one has that handle.', CIRCLE_FULL: 'Your circle is full at 25 people.', DRAFT_NOT_FOUND: 'That draft is gone.', FORBIDDEN: 'You cannot do that.',
  STEP_UP: 'For your safety, sign out and back in, then try again.', BAD_REQUEST: 'Check what you entered and try again.',
};
const BLOCKED: Record<string, string> = { FINANCE: 'a banking or payment page', MEDICAL_RECORD: 'a medical record', CREDENTIAL: 'a password, code or card number', PRIVATE_HOST: 'a private address' };
export function explain(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Try again.';
  if (e.message === 'BLOCKED') { const b = BLOCKED[e.reason ?? '']; return b ? `Blocked: this looks like ${b}. Nothing was stored.` : 'Enter a full https link and a title.'; }
  return TEXT[e.message] ?? 'Something went wrong. Try again.';
}

/* Telemetry. Nothing is queued until Personalization is on, and Ghost Mode stops it. */
export interface Ev { type: string; surface: string; entity_id?: number; card_id?: number; dwell_ms?: number; scroll_pct?: number; query?: string }
let on = false, queue: object[] = [], device: string | null = null;
export function setTelemetry(enabled: boolean): void { if (!enabled) queue = []; on = enabled; }
export function track(e: Ev): void {
  if (!on) return;
  queue.push({ ...e, event_id: Crypto.randomUUID(), occurred_at: new Date().toISOString() });
  if (queue.length >= 25) void flush();
}
export async function flush(): Promise<void> {
  if (!on || !queue.length || !token) return;
  const events = queue.splice(0, 50);
  device ??= (await store.get('echo-device')) ?? Crypto.randomUUID();
  await store.set('echo-device', device);
  try { await api('POST', '/v1/events', { events }, { 'x-echo-device': device }); } catch { if (on && queue.length < 200) queue.unshift(...events); }
}
setInterval(() => void flush(), 10_000);
