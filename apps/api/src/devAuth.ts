/**
 * Development sign-in creates accounts with no proof of identity, so it may only run on a developer's machine.
 * All three must hold: NODE_ENV is exactly "development", ECHO_DEV_AUTH is "1", and the site is localhost.
 * Asking for it in any other setup is an error, so a bad deployment refuses to start instead of opening up.
 */
export function devAuthDecision(env: Record<string, string | undefined>, origin: string): boolean {
  if (env.ECHO_DEV_AUTH !== '1') return false;
  if (env.NODE_ENV !== 'development') throw new Error('ECHO_DEV_AUTH needs NODE_ENV=development');
  if (new URL(origin).hostname !== 'localhost') throw new Error('ECHO_DEV_AUTH works only on localhost');
  return true;
}
