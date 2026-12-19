/* Detection rules over the security log (LR-03, D12-14), and who is on call.

   Every 5 minutes or more, one server claims the next window of at most an hour after the last claim
   (app.security_detect_claim, so each event is judged once, and a backlog is drained, never skipped) and gets counts by event type and subject. A rule fires when its events in the window reach its
   threshold, over all subjects or for any one subject; a firing rule pages the person on call. The rules follow
   Google's SRE book (page on symptoms that need a person now; notify for the rest) and Meta's account-takeover
   signals: bursts of failed sign-ins or step-ups, probing of other people's data, floods, and server errors. */
import type { SecurityEventType } from './securityEvents.ts';

export interface Rule { id: string; types: SecurityEventType[]; threshold: number; perSubject: boolean; severity: 'page' | 'notify'; summary: string }
/** Thresholds per window of 5 to 6 minutes. */
export const RULES: readonly Rule[] = [
  { id: 'SIGN_IN_FAILURES', types: ['SIGN_IN_FAILED'], threshold: 50, perSubject: false, severity: 'page', summary: 'a burst of failed sign-ins (credential stuffing or a broken sign-in)' },
  { id: 'STEP_UP_FAILURES', types: ['STEP_UP_FAILED'], threshold: 5, perSubject: true, severity: 'page', summary: 'one account failing step-up again and again (a stolen session)' },
  { id: 'RECOVERY_BURST', types: ['RECOVERY_USED'], threshold: 10, perSubject: false, severity: 'page', summary: 'many recovery codes used at once (account takeover)' },
  { id: 'PROBING', types: ['FORBIDDEN', 'BAD_ORIGIN'], threshold: 30, perSubject: true, severity: 'page', summary: 'one account refused again and again (probing for other people\'s data)' },
  { id: 'RATE_FLOOD', types: ['RATE_LIMITED'], threshold: 500, perSubject: false, severity: 'page', summary: 'a flood of rate-limited requests (abuse or a denial of service)' },
  { id: 'SERVER_ERRORS', types: ['SERVER_ERROR'], threshold: 20, perSubject: false, severity: 'page', summary: 'server errors (an outage or an exploit attempt)' },
  { id: 'SSRF', types: ['SSRF_BLOCKED', 'WEBHOOK_SIGNATURE_FAILED'], threshold: 1, perSubject: false, severity: 'page', summary: 'a blocked server-side request or a forged webhook' },
  { id: 'PRIVILEGED_CHANGE', types: ['STAFF_ACTION', 'FLAG_CHANGED'], threshold: 1, perSubject: false, severity: 'notify', summary: 'a staff action or a feature flag change' },
];
/** Detection more than this far behind the clock pages DETECTION_LAG (review of slice 2, M4). */
export const LAG_PAGE_AFTER_MS = 15 * 60_000;
/** Claims of at most an hour each per tick: two days of backlog drained in one tick, and the rest on the next. */
export const MAX_CLAIMS_PER_TICK = 48;
export interface Count { type: string; subject: string | null; n: number }
export interface Firing { rule: Rule; count: number; subject: string | null; /** One firing for this many more subjects. */ others?: number }
/** A per-subject rule pages for at most this many subjects in a window, the worst first, and once for all the others
 *  (candidate 5): many accounts at once is one incident, and a thousand pages would bury it (Google's SRE book). */
export const SUBJECT_PAGES = 5;

/** The rules that fire on one window's counts: one firing per rule over all subjects, or per subject for per-subject
 *  rules. Events with no subject never count towards a per-subject rule. */
export function evaluate(counts: readonly Count[], rules: readonly Rule[] = RULES): Firing[] {
  const out: Firing[] = [];
  for (const rule of rules) {
    const hits = counts.filter((c) => (rule.types as readonly string[]).includes(c.type));
    if (!rule.perSubject) {
      const n = hits.reduce((s, c) => s + c.n, 0);
      if (n >= rule.threshold) out.push({ rule, count: n, subject: null });
      continue;
    }
    const by = new Map<string, number>();
    for (const c of hits) if (c.subject !== null) by.set(c.subject, (by.get(c.subject) ?? 0) + c.n);
    const over = [...by].filter(([, n]) => n >= rule.threshold).sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1));
    for (const [subject, n] of over.slice(0, SUBJECT_PAGES)) out.push({ rule, count: n, subject });
    const rest = over.slice(SUBJECT_PAGES);
    if (rest.length) out.push({ rule, count: rest.reduce((s, [, n]) => s + n, 0), subject: null, others: rest.length });
  }
  return out;
}

/** The on-call rota (docs/runbooks/on-call.json): people take turns a week each, handing over on Monday at 10:00
 *  India time; the next person in the list is the secondary. */
export interface Rota { start: string; handoverHourIst: number; people: { id: string; role: string }[] }
const IST_MS = 5.5 * 3600_000, WEEK_MS = 7 * 86_400_000;
export function onCall(rota: Rota, at: Date): { primary: string; secondary: string | null } {
  if (!rota.people.length) throw new Error('the on-call rota has no one on it');
  const start = Date.parse(`${rota.start}T${String(rota.handoverHourIst).padStart(2, '0')}:00:00+05:30`);
  if (Number.isNaN(start) || new Date(start + IST_MS).getUTCDay() !== 1) throw new Error('the rota must start on a Monday');
  if (at.getTime() < start) throw new Error('the rota starts after this time');
  const week = Math.floor((at.getTime() - start) / WEEK_MS), n = rota.people.length;
  return { primary: rota.people[week % n]!.id, secondary: n > 1 ? rota.people[(week + 1) % n]!.id : null };
}

/** The page for security events that could not be written since the last such page (slice 6 recheck, S6R-L1; D13): those events
 *  are missing from the log that detection reads, so no detection rule can see them. */
export function lossPage(r: { lost: number; lostBy: Record<string, number>; from: Date; to: Date }, rota: Rota, runbook: string, host: string) {
  return { rule: 'SECURITY_LOG_LOSS', severity: 'page' as const, count: r.lost, from: r.from, to: r.to, onCall: onCall(rota, r.to).primary, runbook, dedup: `SECURITY_LOG_LOSS:${host}`,
    summary: `${r.lost} security events could not be written to the security log (${Object.keys(r.lostBy).sort().join(', ')})` };
}
