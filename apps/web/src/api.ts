export class ApiError extends Error {
  status: number; reason: string | undefined;
  constructor(status: number, code: string, reason?: string) { super(code); this.status = status; this.reason = reason; }
}
const store = (k: string, make: () => string): string => {
  try { const v = localStorage.getItem(k) ?? make(); localStorage.setItem(k, v); return v; } catch { return make(); }
};
export async function api<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, 'OFFLINE'); }
  const j = await r.json().catch(() => ({})) as { error?: string; reason?: string };
  if (!r.ok) throw new ApiError(r.status, j.error ?? 'INTERNAL', j.reason);
  return j as T;
}
const TEXT: Record<string, string> = {
  OFFLINE: 'You are offline. Try again when you have a connection.', SIGN_IN: 'Your session ended. Sign in again.', SLOW_DOWN: 'Too many tries. Wait a minute, then try again.',
  HANDLE_TAKEN: 'That handle is taken. Pick another.', CONFLICT: 'You already posted a card today.', OPENS_AT_9PM: 'Drafts open at 9 PM.', GHOST_MODE: 'Ghost Mode is on, so nothing was saved.',
  CONSENT_NEEDED: 'Turn on Personalization in You to save things.', SENSITIVE_CONSENT_NEEDED: 'This looks sensitive. Turn on Sensitive items in You to save it.',
  NO_SUCH_PERSON: 'No one has that handle.', CIRCLE_FULL: 'Your circle is full at 25 people.', DRAFT_NOT_FOUND: 'That draft is gone.', PASSKEY_REJECTED: 'That passkey did not work.',
  WRONG_PASSKEY: 'That passkey belongs to another account.', FLOW_EXPIRED: 'That took too long. Start again.', FORBIDDEN: 'You cannot do that.',
};
const BLOCKED: Record<string, string> = { FINANCE: 'a banking or payment page', MEDICAL_RECORD: 'a medical record', CREDENTIAL: 'a password, code or card number', PRIVATE_HOST: 'a private address' };
export const explain = (e: unknown): string => {
  if (!(e instanceof ApiError)) return 'Something went wrong. Try again.';
  if (e.message === 'BLOCKED') return BLOCKED[e.reason ?? ''] ? `Blocked: this looks like ${BLOCKED[e.reason ?? '']}. Nothing was stored.` : 'Enter a full https link and a title.';
  return TEXT[e.message] ?? 'Something went wrong. Try again.';
};

/* Telemetry. Nothing is queued until Personalization is on, and Ghost Mode stops it. */
interface Ev { type: string; surface: string; entity_id?: number; card_id?: number; dwell_ms?: number; scroll_pct?: number; query?: string }
let on = false, queue: object[] = [];
export function setTelemetry(enabled: boolean): void { if (!enabled) queue = []; on = enabled; }
export function track(e: Ev): void {
  if (!on) return;
  queue.push({ ...e, event_id: crypto.randomUUID(), occurred_at: new Date().toISOString() });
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
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { track({ type: 'SESSION_END', surface: 'app' }); void flush(); } else track({ type: 'SESSION_START', surface: 'app' }); });

/* Passkeys, using the browser's own JSON helpers. */
interface PkJson { parseCreationOptionsFromJSON(o: unknown): PublicKeyCredentialCreationOptions; parseRequestOptionsFromJSON(o: unknown): PublicKeyCredentialRequestOptions }
export const passkeysWork = (): boolean => typeof PublicKeyCredential !== 'undefined' && 'parseCreationOptionsFromJSON' in PublicKeyCredential;
const pk = () => PublicKeyCredential as unknown as PkJson;
export async function passkeyRegister(body: object): Promise<void> {
  const o = await api('POST', '/v1/auth/passkey/register/options', body);
  const c = await navigator.credentials.create({ publicKey: pk().parseCreationOptionsFromJSON(o) }) as unknown as { toJSON(): unknown };
  await api('POST', '/v1/auth/passkey/register/verify', c.toJSON());
}
export async function passkeyAssert(to: string): Promise<void> {
  const o = await api('POST', '/v1/auth/passkey/login/options', {});
  const c = await navigator.credentials.get({ publicKey: pk().parseRequestOptionsFromJSON(o) }) as unknown as { toJSON(): unknown };
  await api('POST', to, c.toJSON());
}
