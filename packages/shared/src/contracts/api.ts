// The HTTP contract between the API and both clients (web and phone). Change it here, and the compiler
// shows every client and route that must follow.

export interface Privacy { ghost: boolean; taste: boolean; ads: boolean; partner: boolean; sensitive: boolean }
export interface Me { userId: number; handle: string; privacy: Privacy; needsChoice: boolean; needsTerms: boolean; moderator: boolean; gpc: boolean; fresh: boolean }

/** Bump when the terms or community guidelines change; everyone is asked to accept again. */
export const TERMS_VERSION = 1;
/** Handles: the same rule the database enforces. Capitals are lowered as people type, so they are never an error. */
export const HANDLE_PATTERN = '^[a-z0-9_]{3,20}$';
export const HANDLE_HINT = '3 to 20 letters, numbers or underscores.';
export const COUNTRY_HINT = 'Two letters, like IN or US.';
/** What is wrong with a handle, in words a person can act on, or null when it is fine. `done` says the person has
 *  finished typing (left the field or pressed the button), so "too short" waits until then. */
export function handleProblem(raw: string, done = false): string | null {
  const v = raw.toLowerCase();
  if (v.includes(' ')) return 'Spaces cannot be used. Try an underscore instead.';
  const bad = [...v].find((ch) => !/[a-z0-9_]/.test(ch));
  if (bad) return `“${bad}” cannot be used. Use letters, numbers or underscores.`;
  if (v.length > 20) return 'Use 20 characters or fewer.';
  if (done && v.length < 3) return v.length ? `Use at least 3 characters. You have ${v.length}.` : 'Choose a handle.';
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

/** Error codes the API returns, with the words people see. */
export const ERROR_TEXT: Readonly<Record<string, string>> = {
  OFFLINE: 'Cannot reach Echo. Check your connection.', SIGN_IN: 'Your session ended. Sign in again.', SLOW_DOWN: 'Too many tries. Wait a minute, then try again.',
  HANDLE_TAKEN: 'That handle is taken. Pick another.', CONFLICT: 'You already posted a card today.', OPENS_AT_9PM: 'Drafts open at 9 PM.', GHOST_MODE: 'Ghost Mode is on, so nothing was saved.',
  CONSENT_NEEDED: 'Turn on Personalization in You to save things.', SENSITIVE_CONSENT_NEEDED: 'This looks sensitive. Turn on Sensitive items in You to save it.',
  NO_SUCH_PERSON: 'No one has that handle.', CIRCLE_FULL: 'Your circle is full at 25 people.', DRAFT_NOT_FOUND: 'That draft is gone.', PASSKEY_REJECTED: 'That passkey did not work.',
  WRONG_PASSKEY: 'That passkey belongs to another account.', FLOW_EXPIRED: 'That took too long. Start again.', FORBIDDEN: 'You cannot do that.', NOT_FOUND: 'That is gone.',
  STEP_UP: 'For your safety, confirm it is you, then try again.', RECOVERY_REJECTED: 'That handle and code do not match an unused recovery code.',
  TERMS: 'Accept the community guidelines and terms to continue.',
  PHONE_STEP_UP: 'To confirm it is you, sign out and sign in again, then try within five minutes.', BAD_REQUEST: 'Check what you entered and try again.',
};
export const BLOCKED_TEXT: Readonly<Record<string, string>> = { FINANCE: 'a banking or payment page', MEDICAL_RECORD: 'a medical record', CREDENTIAL: 'a password, code or card number', PRIVATE_HOST: 'a private address' };
export function errorText(code: string, reason?: string): string {
  if (code === 'BLOCKED') { const b = BLOCKED_TEXT[reason ?? '']; return b ? `Blocked: this looks like ${b}. Nothing was stored.` : 'Enter a full https link and a title.'; }
  return ERROR_TEXT[code] ?? 'Something went wrong. Try again.';
}
