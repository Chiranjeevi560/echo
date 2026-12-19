import type { PushMessage, PushNotificationPort, PushResult } from '../../../application/ports.ts';

/** Statuses that say the request itself is wrong, so the same request will be refused again. */
const REFUSED = new Set([400, 413, 422]);
/** Requests one chunk of 100 may cost while the message the service refuses is being found (halving finds one in 15). */
const TRIES = 30;
/** Expo's push service (it relays to APNs and FCM). Real credentials: EXPO_ACCESS_TOKEN. Sends in chunks of 100, the
 *  service's limit, with a 5-second timeout per request. A transport failure marks the whole chunk FAILED for retry. A
 *  chunk the service refuses outright is split in halves until the message at fault stands alone (candidate 46): that
 *  one is REFUSED and the others are sent, where before all 100 were repeated for ever. */
export function expoPush(opts: { url?: string; accessToken?: string; fetch?: typeof fetch } = {}): PushNotificationPort {
  const url = opts.url ?? 'https://exp.host/--/api/v2/push/send', f = opts.fetch ?? fetch;
  const post = async (chunk: readonly PushMessage[], left: { tries: number }): Promise<PushResult[]> => {
    const all = (reason: 'REFUSED' | 'RATE_LIMITED' | 'FAILED') => chunk.map((): PushResult => ({ ok: false, reason }));
    if (left.tries-- <= 0) return all('FAILED');
    const r = await f(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(opts.accessToken ? { authorization: `Bearer ${opts.accessToken}` } : {}) },
      body: JSON.stringify(chunk.map((m) => ({ to: m.token, title: m.title, body: m.body, data: m.data ?? {}, sound: 'default' }))) }).catch(() => null);
    if (r && REFUSED.has(r.status)) {
      if (chunk.length === 1) return all('REFUSED');
      const half = Math.ceil(chunk.length / 2);
      return [...await post(chunk.slice(0, half), left), ...await post(chunk.slice(half), left)];
    }
    const tickets = r?.ok ? ((await r.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null)?.data : null;
    if (!Array.isArray(tickets) || tickets.length !== chunk.length) return all(r?.status === 429 ? 'RATE_LIMITED' : 'FAILED');
    return tickets.map((t): PushResult => t.status === 'ok' ? { ok: true }
      : { ok: false, reason: t.details?.error === 'DeviceNotRegistered' ? 'INVALID_TOKEN' : t.details?.error === 'MessageRateExceeded' ? 'RATE_LIMITED' : t.details?.error === 'MessageTooBig' ? 'REFUSED' : 'FAILED' });
  };
  return {
    async send(messages) {
      const out: PushResult[] = [];
      for (let i = 0; i < messages.length; i += 100) out.push(...await post(messages.slice(i, i + 100), { tries: TRIES }));
      return out;
    },
  };
}
