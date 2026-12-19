/* The one way a session ends on the phone (review finding 1). Sign out, an expired or revoked session (any 401) and
   account deletion all come here: no token, no cached screens, no waiting iOS shares, no queued telemetry, and no
   push token the server will use.

   The outbox is where they differ (owner decision, 2026-12-04; review of the fixes, finding 4). Sign out and account
   deletion remove everything of the person. An expired or revoked session keeps that person's unsent captures,
   tagged with their user id, and the outbox sends them only once the same person signs in again; the sign-in screen
   says they are waiting. They are never sent under another account (offline/outbox.ts).

   It is crash-safe rather than all-or-nothing across stores (the keychain, SQLite and files cannot share one
   transaction). A marker is written first and removed last, and the next start finishes whatever it says is left.
   The marker has two stages (review of the fixes, finding 9): TOKEN until the token is gone, then DATA. Finishing a
   DATA-stage wipe never touches the token, so a step that keeps failing cannot sign out whoever signs in next. */
import { api, ApiError, saveToken, setTelemetry, store, TOKEN } from './api';
import { forgetPushToken, unregisterPushToken } from './notifications';
import { owner, setOwner, wipeOffline } from './offline';
import { clearSharedFiles } from './shareInbox';

export const WIPE_PENDING = 'echo-wipe-pending';
/** The signed-in person's user id, kept with the token, so a 401 at start (before /v1/me answers) knows whose
    captures to keep. */
export const OWNER = 'echo-owner';
/** SIGN_OUT: the person signed out. EXPIRED: a 401 (expired or revoked session); their captures are kept for them.
    DELETED: a 401 that says the account was deleted elsewhere (final review of Wave 2B, finding 8): like a sign-out,
    everything of the person goes, captures kept from earlier included, and nothing is sent to the server. */
export type Ending = 'SIGN_OUT' | 'EXPIRED' | 'DELETED';
/** Which ending a 401 means: ACCOUNT_DELETED from the server (migration 0009), or an expiry. */
export const endingFor = (reason: string | undefined): Ending => (reason === 'ACCOUNT_DELETED' ? 'DELETED' : 'EXPIRED');
/** Tokens of sign-outs the server has not confirmed. The phone forgets a session at once, but the server keeps it, with its
    push token, until it is told; so the token is kept here, for nothing but telling it, until it answers (scan candidate 40). */
export const UNSENT = 'echo-ended-tokens';
/** The person whose shares are saved without asking; none right after a session ends (App.tsx, scan candidate 41). */
export const SHARES_OF = 'echo-shares-of';
interface Pending { how: Ending; who: string | null; stage: 'TOKEN' | 'DATA' }

/** Called once /v1/me names the signed-in person. */
export const rememberOwner = (userId: number): Promise<void> => store.set(OWNER, String(userId));

const unsent = async (): Promise<string[]> => { try { const t = JSON.parse((await store.get(UNSENT)) ?? '[]') as unknown; return Array.isArray(t) ? t.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const keepUnsent = (t: string[]) => store.set(UNSENT, t.length ? JSON.stringify(t) : null);
let telling: Promise<void> = Promise.resolve();
/** Tells the server of every sign-out it has not confirmed. 401 means the session is already gone. Anything else is tried
    again at the next start or return to the app. One pass at a time, so none is dropped from the list by another. */
export function sendLogouts(): Promise<void> {
  telling = telling.then(async () => {
    for (const t of await unsent()) {
      try { await api('POST', '/v1/auth/logout', {}, { authorization: `Bearer ${t}` }); } catch (e) { if (!(e instanceof ApiError && e.status === 401)) continue; }
      await keepUnsent((await unsent()).filter((x) => x !== t));
    }
  }).catch(() => undefined);
  return telling;
}

let ending: Promise<void> | null = null;
/** Ends the session. 'SIGN_OUT' also tells the server; 'EXPIRED' (a 401) cannot, and needs not: the server already
    ended the session and the push tokens tied to it. Two calls at once share one run. */
export function endSession(how: Ending): Promise<void> {
  ending ??= (async () => finish(how, owner() ?? (await store.get(OWNER))))().finally(() => { ending = null; });
  return ending;
}

const mark = (p: Pending | null) => store.set(WIPE_PENDING, p && JSON.stringify(p));

async function finish(how: Ending, who: string | null): Promise<void> {
  await mark({ how, who, stage: 'TOKEN' });
  setOwner(null); setTelemetry(false); // from here nothing is queued, sent, saved or shown as this person
  if (how === 'SIGN_OUT') {
    const t = await store.get(TOKEN), q = await unsent();
    if (t && !q.includes(t)) await keepUnsent([...q, t].slice(-10));
    await unregisterPushToken();
    await sendLogouts();
  } else forgetPushToken();
  await saveToken(null);
  await store.set(OWNER, null);
  await store.set(SHARES_OF, null);
  await mark({ how, who, stage: 'DATA' }); // the token is gone: finishing from here on never touches a newer one
  await wipeData(how, who);
  await mark(null); // only once every step above has succeeded
}

async function wipeData(how: Ending, who: string | null): Promise<void> {
  await wipeOffline({ owner: who, keepCaptures: how === 'EXPIRED' });
  await clearSharedFiles();
}

/** Run first at every start: finishes a wipe that a crash or a failed step interrupted. True if one was pending.
    A marker from before the two stages ('1') is finished as a full wipe, as it was written to be. */
export async function finishPendingWipe(): Promise<boolean> {
  const raw = await store.get(WIPE_PENDING);
  if (!raw) return false;
  const p = ((): Pending => {
    try { const j = JSON.parse(raw) as Partial<Pending> | null; if (j && (j.stage === 'TOKEN' || j.stage === 'DATA') && (j.how === 'SIGN_OUT' || j.how === 'EXPIRED' || j.how === 'DELETED')) return { how: j.how, who: typeof j.who === 'string' ? j.who : null, stage: j.stage }; } catch { /* the old marker */ }
    return { how: 'SIGN_OUT', who: null, stage: 'TOKEN' };
  })();
  // Not yet signed out: finish all of it, and a failure keeps this start signed out (the caller sees the error).
  if (p.stage === 'TOKEN') { ending ??= finish(p.how, p.who).finally(() => { ending = null; }); await ending; return true; }
  // Signed out already: retry the data steps, and if one fails again, leave the marker for the next start without
  // holding up sign-in. Nothing left behind can be sent or shown as anyone else's (owner checks in offline/).
  try { await wipeData(p.how, p.who); await mark(null); } catch { /* retried at the next start */ }
  return true;
}
