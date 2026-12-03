/* The one way a session ends on the phone (review finding 1). Sign out, an expired or revoked session (any 401) and
   account deletion all come here, so each leaves the same nothing behind: no token, no offline outbox or cached
   screens (one SQL transaction), no waiting iOS shares, no queued telemetry, and no push token the server will use.

   It is crash-safe rather than all-or-nothing across stores (the keychain, SQLite and files cannot share one
   transaction): a marker is written first and removed last, and the next start finishes any wipe the marker says
   was interrupted before anything else runs. Ownership checks in the outbox and snapshots (offline/) stop one
   person's data being sent or shown as another's even inside that window. */
import { api, saveToken, setTelemetry, store } from './api';
import { forgetPushToken, unregisterPushToken } from './notifications';
import { setOwner, wipeOffline } from './offline';
import { clearSharedFiles } from './shareInbox';

export const WIPE_PENDING = 'echo-wipe-pending';
export type Ending = 'SIGN_OUT' | 'EXPIRED';

let ending: Promise<void> | null = null;
/** Ends the session. 'SIGN_OUT' also tells the server; 'EXPIRED' (a 401) cannot, and needs not: the server already
    ended the session and the push tokens tied to it. Two calls at once share one run. */
export function endSession(how: Ending): Promise<void> {
  ending ??= finish(how).finally(() => { ending = null; });
  return ending;
}

async function finish(how: Ending): Promise<void> {
  await store.set(WIPE_PENDING, '1');
  setOwner(null); setTelemetry(false); // from here nothing is queued, sent, saved or shown as this person
  if (how === 'SIGN_OUT') {
    await unregisterPushToken();
    await api('POST', '/v1/auth/logout', {}).catch(() => undefined);
  } else forgetPushToken();
  await saveToken(null);
  await wipeOffline();
  await clearSharedFiles();
  await store.set(WIPE_PENDING, null); // only once every step above has succeeded
}

/** Run first at every start: finishes a wipe that a crash or a failed step interrupted. True if one was pending. */
export async function finishPendingWipe(): Promise<boolean> {
  if (!(await store.get(WIPE_PENDING))) return false;
  await endSession('EXPIRED');
  return true;
}
