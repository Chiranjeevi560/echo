import type { PushMessage, PushNotificationPort, PushResult } from '../../../application/ports.ts';

/** Expo's push service (it relays to APNs and FCM). Real credentials: EXPO_ACCESS_TOKEN. Sends in chunks of 100, the
 *  service's limit, with a 5-second timeout per request. A transport failure marks the whole chunk FAILED for retry. */
export function expoPush(opts: { url?: string; accessToken?: string; fetch?: typeof fetch } = {}): PushNotificationPort {
  const url = opts.url ?? 'https://exp.host/--/api/v2/push/send', f = opts.fetch ?? fetch;
  return {
    async send(messages) {
      const out: PushResult[] = [];
      for (let i = 0; i < messages.length; i += 100) {
        const chunk = messages.slice(i, i + 100);
        const r = await f(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { 'content-type': 'application/json', accept: 'application/json', ...(opts.accessToken ? { authorization: `Bearer ${opts.accessToken}` } : {}) },
          body: JSON.stringify(chunk.map((m: PushMessage) => ({ to: m.token, title: m.title, body: m.body, data: m.data ?? {}, sound: 'default' }))) }).catch(() => null);
        const tickets = r?.ok ? ((await r.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null)?.data : null;
        if (!Array.isArray(tickets) || tickets.length !== chunk.length) { out.push(...chunk.map((): PushResult => ({ ok: false, reason: r?.status === 429 ? 'RATE_LIMITED' : 'FAILED' }))); continue; }
        out.push(...tickets.map((t): PushResult => t.status === 'ok' ? { ok: true }
          : { ok: false, reason: t.details?.error === 'DeviceNotRegistered' ? 'INVALID_TOKEN' : t.details?.error === 'MessageRateExceeded' ? 'RATE_LIMITED' : 'FAILED' }));
      }
      return out;
    },
  };
}
