/* The size of the API's database pool (re-review round 2, N2-L2). pg's default of 10 left the security log's WRITERS
   (4) at 40% of it; the size is now set on purpose through DATABASE_POOL_MAX, and refused when the log's writers would
   take more than half of it, so serving always keeps the larger share (Google SRE book, handling overload). */
export const POOL_DEFAULT = 20;
export const POOL_LIMIT = 200;
/** The pool size from the environment: an integer from 2 × writers to POOL_LIMIT, else the server does not start. */
export function poolDecision(env: Record<string, string | undefined>, writers: number): number {
  const raw = env.DATABASE_POOL_MAX;
  if (raw === undefined || raw === '') return POOL_DEFAULT;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || n < 2 * writers || n > POOL_LIMIT) throw new Error(`DATABASE_POOL_MAX must be a whole number from ${2 * writers} to ${POOL_LIMIT} (the security log's ${writers} writers take at most half of the pool)`);
  return n;
}
