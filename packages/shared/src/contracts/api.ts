// The HTTP contract between the API and both clients (web and phone). Change it here, and the compiler
// shows every client and route that must follow.

export interface Privacy { ghost: boolean; taste: boolean; ads: boolean; partner: boolean; sensitive: boolean }
export interface Me { userId: number; handle: string; privacy: Privacy; needsChoice: boolean; needsTerms: boolean; moderator: boolean; gpc: boolean; fresh: boolean;
  /** Present only on a local demo server (apps/api/src/domain/demo.ts): every screen then says "Demo data". */ demo?: { at: DemoAt } }
/** The local demo's "Before 9 PM / At 9 PM" switch. */
export type DemoAt = 'before' | 'at';
export const DEMO_LABEL = 'Demo data';
export const DEMO_TIMES: readonly (readonly [DemoAt, string])[] = [['before', 'Before 9 PM'], ['at', 'At 9 PM']];

/** Bump when the terms or community guidelines change; everyone is asked to accept again. */
export const TERMS_VERSION = 1;
/** Handles: the same rule the database enforces. Capitals are lowered as people type, so they are never an error. */
export const HANDLE_PATTERN = '^[a-z0-9_]{3,20}$';
export const HANDLE_HINT = '3 to 20 characters: lowercase letters, numbers and underscores.';
export const COUNTRY_HINT = 'Two letters, like IN or US.';
/** What is wrong with a handle, in words a person can act on, or null when it is fine. `done` says the person has
 *  finished typing (left the field or pressed the button), so "too short" waits until then. Nothing is changed for
 *  the person: capitals get a message with the handle to use instead of being lowered behind their back (owner,
 *  Wave 2C). */
export function handleProblem(v: string, done = false): string | null {
  if (v.includes(' ')) return 'Spaces cannot be used. Try an underscore instead.';
  const bad = [...v].find((ch) => !/[a-zA-Z0-9_]/.test(ch));
  if (bad) return `“${bad}” cannot be used. Use letters, numbers or underscores.`;
  // Length comes before capitals, so a handle offered as the fix is always one the database accepts (review of Wave
  // 2C, finding 3: "AB" used to be offered "ab", which is too short).
  const caps = /[A-Z]/.test(v), lower = caps ? ', in lowercase letters' : '';
  if (v.length > 20) return `Use 20 characters or fewer${lower}.`;
  if (done && v.length < 3) return v.length ? `Use at least 3 characters${lower}. You have ${v.length}.` : 'Choose a handle.';
  if (caps) return `Use lowercase letters: ${v.toLowerCase()}`;
  return null;
}
export const countryProblem = (v: string, done = false): string | null =>
  /[^A-Za-z]/.test(v) ? 'Use letters only, like IN.' : done && v.length !== 2 ? 'Use the two-letter code, like IN.' : null;
export interface ModReport { id: number; kind: 'CARD' | 'MESSAGE' | 'USER'; reason: string; note: string | null; snapshot: string | null; target: string | null; at: string }
export interface Explanation { count: number; usual: number; unit: string; z?: number }
export interface Draft { id: number; type: string; proof: 'LOGGED' | 'VERIFIED'; explanation: Explanation; title: string; domain: string }
export interface DraftsResponse { open: boolean; posted: boolean; drafts: Draft[] }
export interface FeedCard { cardId: number; userId: number; who: string; mine: boolean; title: string; domain: string; take: string | null; theme: CardTheme; proof: 'LOGGED' | 'VERIFIED'; explanation: Explanation }
export interface FeedItem { kind: 'SINGLE_CARD' | 'COLLISION_STACK'; entityId: number; cards: FeedCard[] }
export interface FeedResponse { items: FeedItem[]; nextCursor: string | null }
export interface Message { id: number; userId: number; who: string; body: string }
export interface LogItem { id: number; title: string; proof: 'LOGGED' | 'VERIFIED'; sensitive: boolean; domain: string }
/** One place the person is signed in (ID-01): a coarse device label, never the User-Agent or the address. */
export interface SignedInSession { id: number; kind: 'WEB' | 'EXTENSION' | 'MOBILE'; label: string | null; createdAt: string; lastUsedAt: string; expiresAt: string; current: boolean }
export interface SignedInSessions { sessions: SignedInSession[] }
/** What /v1/auth/recovery/use answers (ID-02): the ten new codes, shown once, and on the phone its session token. */
export interface RecoveryUsed { ok?: true; token?: string; codes: string[] }
export interface Person { id: number; handle: string; seesMe: boolean; iSee: boolean }
export interface SafetyLists { blocked: { id: number; handle: string }[]; muted: { id: number; handle: string }[] }

export const CARD_THEMES = ['rings', 'stub', 'type'] as const;
export type CardTheme = (typeof CARD_THEMES)[number];

export const EVENT_TYPES = ['IMPRESSION', 'DWELL', 'SCROLL', 'SEARCH', 'TAP', 'REPLAY', 'PAUSE', 'SAVE', 'SHARE', 'HIDE', 'MUTE',
  'PROFILE_VISIT', 'SESSION_START', 'SESSION_END', 'CAPTURE', 'DRAFT_OPEN', 'DRAFT_DELETE', 'PUBLISH'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export interface TrackEvent { type: EventType; surface: string; entity_id?: number; card_id?: number; dwell_ms?: number; scroll_pct?: number; query?: string }

export const REPORT_KINDS = ['CARD', 'MESSAGE', 'USER'] as const;
export const REPORT_REASONS = ['SPAM', 'HARASSMENT', 'HATE', 'SEXUAL', 'VIOLENCE', 'SELF_HARM', 'IMPERSONATION', 'PRIVACY', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam', HARASSMENT: 'Harassment or bullying', HATE: 'Hate', SEXUAL: 'Sexual content', VIOLENCE: 'Violence or threats',
  SELF_HARM: 'Self-harm', IMPERSONATION: 'Pretending to be someone', PRIVACY: 'Shares my private information', OTHER: 'Something else',
};

/** Consent purposes, in the order both clients show them. */
export const PURPOSES: readonly (readonly [keyof Privacy, string, string])[] = [
  ['taste', 'Personalization', 'Records what you view, tap, search, replay and save in Echo, on all your signed-in devices, to make drafts and rank your feed.'],
  ['ads', 'Personalized ads', 'Uses that activity to choose ads in Echo. Extension and sensitive items are never used.'],
  ['partner', 'Partner sharing', 'Lets ad partners match and measure across other apps and sites.'],
  ['sensitive', 'Sensitive items', 'Stores things about health, beliefs, sexuality or politics. Never used for ads or drafts.'],
];

/** Error codes the API returns, with the words people see: one list in `errors.ts` (D01-08). */
export { ERRORS as ERROR_TEXT, type ErrorCode } from './errors.ts';
import { ERRORS as ERROR_TEXT } from './errors.ts';
export const BLOCKED_TEXT: Readonly<Record<string, string>> = { FINANCE: 'a banking or payment page', MEDICAL_RECORD: 'a medical record', CREDENTIAL: 'a password, code or card number', PRIVATE_HOST: 'a private address' };
export function errorText(code: string, reason?: string): string {
  if (code === 'BLOCKED') { const b = BLOCKED_TEXT[reason ?? '']; return b ? `Blocked: this looks like ${b}. Nothing was stored.` : 'Enter a full https link and a title.'; }
  return (ERROR_TEXT as Readonly<Record<string, string>>)[code] ?? ERROR_TEXT.INTERNAL;
}
