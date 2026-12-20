import type { MailKeysPort } from '../../../application/ports.ts';

/** One answer serves every mail for this long, a failed one too, so a name that never answers costs one wait, not one a
 *  mail; and this many names are kept, the oldest forgotten first (S7-M2). */
export const SHARE_MS = 5 * 60_000, MAX_NAMES = 1000;
export function sharedMailKeys(keys: MailKeysPort, now: () => number = Date.now): MailKeysPort {
  const seen = new Map<string, { until: number; answer: Promise<string[][]> }>();
  return { txt(name) {
    const key = name.toLowerCase(), hit = seen.get(key);
    if (hit && hit.until > now()) return hit.answer;
    seen.delete(key);
    if (seen.size >= MAX_NAMES) seen.delete(seen.keys().next().value!);
    const answer = keys.txt(name);
    answer.catch(() => undefined);
    seen.set(key, { until: now() + SHARE_MS, answer });
    return answer;
  } };
}
