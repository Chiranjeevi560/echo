/* The security log (ADR 0019, D13-12): which requests are security events, and how the identifying fields are sealed.

   CERT-In's FAQ Q37 asks for "both successful as well as unsuccessful events" of sign-in, web and application logs.
   Each finished request maps to at most one event from a closed list (the database CHECK holds the same list): a
   sign-in route's success or failure, an account change, a refusal (401, 403, 429) or a server error. Ordinary reads
   and writes are not events. The address and user agent are sealed with AES-256-GCM under the day's data key, bound
   to their field name, so a copy of the database without the key names no one and a value cannot be moved between
   columns or rows unnoticed (NIST SP 800-38D). */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const SECURITY_EVENT_TYPES = [
  'SIGN_IN', 'SIGN_IN_FAILED', 'SIGN_UP', 'SIGN_OUT', 'STEP_UP', 'STEP_UP_FAILED', 'PASSKEY_ADDED', 'PASSKEY_REMOVED',
  'RECOVERY_USED', 'RECOVERY_REGENERATED', 'SESSION_REVOKED', 'EXTENSION_TOKEN', 'ACCOUNT_DELETED', 'EXPORT',
  'RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED', 'IDEMPOTENCY_MISMATCH',
  'SSRF_BLOCKED', 'WEBHOOK_SIGNATURE_FAILED', 'STAFF_ACTION', 'FLAG_CHANGED', 'SERVER_ERROR',
] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];
/** What a handler may say its request was: an event, or NONE for a request that is no event. */
export type SecurityOutcome = SecurityEventType | 'NONE';
/** Refusals that a server aggregates per client and minute (review of slice 2, M1); the database CHECK in
 *  app.security_record allows a count above 1 for these only. */
export const AGGREGATED: ReadonlySet<SecurityEventType> = new Set(['RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED']);

/** Routes whose outcome is itself an event: [on success, on a 4xx]. A 4xx of a route with no failure event falls
 *  through to the general refusals below. */
const ROUTES: Record<string, [SecurityEventType, SecurityEventType | null]> = {
  'POST /v1/auth/passkey/register/verify': ['SIGN_UP', 'SIGN_IN_FAILED'],
  'POST /v1/auth/passkey/login/verify': ['SIGN_IN', 'SIGN_IN_FAILED'],
  'POST /v1/auth/recovery/use': ['RECOVERY_USED', 'SIGN_IN_FAILED'],
  'GET /v1/auth/oauth/callback': ['SIGN_IN', 'SIGN_IN_FAILED'],
  'POST /v1/auth/oauth/finish': ['SIGN_UP', 'SIGN_IN_FAILED'],
  'POST /v1/dev/session': ['SIGN_IN', 'SIGN_IN_FAILED'],
  'POST /v1/auth/stepup/passkey': ['STEP_UP', 'STEP_UP_FAILED'],
  'POST /v1/dev/stepup': ['STEP_UP', 'STEP_UP_FAILED'],
  'POST /v1/auth/passkey/add/verify': ['PASSKEY_ADDED', null],
  'POST /v1/auth/recovery': ['RECOVERY_REGENERATED', null],
  'POST /v1/auth/logout': ['SIGN_OUT', null],
  // ID-01: ending sign-in sessions. Unlinking an analytics device (DELETE /v1/devices/:id) ends no session, so it is
  // not logged as one; it stays in the audit chain (DEVICES, UNLINK).
  'DELETE /v1/auth/sessions/:id': ['SESSION_REVOKED', null],
  'POST /v1/auth/sessions/revoke-others': ['SESSION_REVOKED', null],
  'POST /v1/extension/token': ['EXTENSION_TOKEN', null],
  'DELETE /v1/me': ['ACCOUNT_DELETED', null],
  'GET /v1/export': ['EXPORT', null],
  'POST /v1/ops/reports/:id': ['STAFF_ACTION', null],
  'PUT /v1/ops/flags/:name': ['FLAG_CHANGED', null],
};
/** Error codes that name their own event, whatever the route. */
const CODES: Record<string, SecurityEventType> = { BAD_ORIGIN: 'BAD_ORIGIN', IDEMPOTENCY_REUSED: 'IDEMPOTENCY_MISMATCH' };

/** The event a finished request is, or null. `route` is the route template (never the raw URL); `code` the error code
 *  sent, if any; `plainHttp` when the request was refused for arriving over plain HTTP; `outcome` what the route's
 *  handler said it was (a route whose status alone cannot tell, such as the OAuth callback's redirects). */
export function securityEvent(method: string, route: string | undefined, status: number, code?: string | null, plainHttp = false, outcome: SecurityOutcome | null = null): SecurityEventType | null {
  if (status >= 500) return 'SERVER_ERROR';
  if (status === 429) return 'RATE_LIMITED';
  if (outcome) return outcome === 'NONE' ? null : outcome;
  if (plainHttp && status === 403) return 'PLAIN_HTTP_REFUSED';
  if (code && CODES[code]) return CODES[code];
  const r = route ? ROUTES[`${method} ${route}`] : undefined;
  if (r && status < 400) return r[0];
  if (r?.[1] && status < 500) return r[1];
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  return null;
}

/** The UTC day an instant belongs to, as YYYY-MM-DD: each day's sealed fields share one key. */
export const utcDay = (t: Date): string => t.toISOString().slice(0, 10);

/** Seals one field: 12-byte nonce, 16-byte tag, then the ciphertext. The field name is the associated data. */
export function seal(key: Buffer, field: 'ip' | 'agent', value: string): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(`echo.security.${field}`));
  const body = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
/** Opens a sealed field; throws if the key, the field name or any byte is wrong. */
export function unseal(key: Buffer, field: 'ip' | 'agent', sealed: Buffer): string {
  const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
  d.setAAD(Buffer.from(`echo.security.${field}`));
  d.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([d.update(sealed.subarray(28)), d.final()]).toString('utf8');
}
/** The user agent as stored: at most 512 characters, control characters removed. */
export const agentOf = (ua: string | undefined): string => (ua ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 512);
