import { errorText, type TrackEvent } from '../../../packages/shared/src/contracts/api.ts';
export class ApiError extends Error {
  status: number; reason: string | undefined;
  constructor(status: number, code: string, reason?: string) { super(code); this.status = status; this.reason = reason; }
}
const store = (k: string, make: () => string): string => {
  try { const v = localStorage.getItem(k) ?? make(); localStorage.setItem(k, v); return v; } catch { return make(); }
};
/** Every signed-in change carries a fresh Idempotency-Key, so a retried request is applied once (D01-09). */
const idem = (method: string, path: string): Record<string, string> =>
  method === 'GET' || /^\/v1\/(auth|dev)\//.test(path) ? {} : { 'idempotency-key': crypto.randomUUID().replace(/-/g, '') };
export async function api<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...idem(method, path), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, 'OFFLINE'); }
  const j = await r.json().catch(() => ({})) as { error?: string; reason?: string };
  if (!r.ok) throw new ApiError(r.status, j.error ?? 'INTERNAL', j.reason);
  return j as T;
}
export const explain = (e: unknown): string => (e instanceof ApiError ? errorText(e.message, e.reason) : 'Something went wrong. Try again.');

/* Telemetry. Nothing is queued until Personalization is on, and Ghost Mode stops it. */
let on = false, queue: object[] = [], session = crypto.randomUUID(); // one id per visit in the foreground (D05-07)
export function setTelemetry(enabled: boolean): void { if (!enabled) queue = []; on = enabled; }
export function track(e: TrackEvent): void {
  if (!on) return;
  queue.push({ ...e, event_id: crypto.randomUUID(), occurred_at: new Date().toISOString(), session_id: session });
  if (queue.length >= 25) void flush();
}
export async function flush(): Promise<void> {
  if (!on || !queue.length) return;
  const events = queue.splice(0, 50);
  const device = store('echo-device', () => crypto.randomUUID());
  try {
    await fetch('/v1/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-echo-device': device }, body: JSON.stringify({ events }) });
  } catch { if (on && queue.length < 200) queue.unshift(...events); }
}
setInterval(() => void flush(), 10_000);
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { track({ type: 'SESSION_END', surface: 'app' }); void flush(); } else { session = crypto.randomUUID(); track({ type: 'SESSION_START', surface: 'app' }); } });

/* Passkeys, using the browser's own JSON helpers. */
interface PkJson { parseCreationOptionsFromJSON(o: unknown): PublicKeyCredentialCreationOptions; parseRequestOptionsFromJSON(o: unknown): PublicKeyCredentialRequestOptions }
export const passkeysWork = (): boolean => typeof PublicKeyCredential !== 'undefined' && 'parseCreationOptionsFromJSON' in PublicKeyCredential;
const pk = () => PublicKeyCredential as unknown as PkJson;
/** 'register' creates an account; 'add' adds a passkey to the signed-in one. */
export async function passkeyRegister(body: object, kind: 'register' | 'add' = 'register'): Promise<void> {
  const o = await api('POST', `/v1/auth/passkey/${kind}/options`, body);
  const c = await navigator.credentials.create({ publicKey: pk().parseCreationOptionsFromJSON(o) }) as unknown as { toJSON(): unknown };
  await api('POST', `/v1/auth/passkey/${kind}/verify`, c.toJSON());
}
export async function passkeyAssert(to: string): Promise<void> {
  const o = await api('POST', '/v1/auth/passkey/login/options', {});
  const c = await navigator.credentials.get({ publicKey: pk().parseRequestOptionsFromJSON(o) }) as unknown as { toJSON(): unknown };
  await api('POST', to, c.toJSON());
}
