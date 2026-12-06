/* Writes the security log (ADR 0019, D13-12) from the server: after each response, the request becomes at most one
   event (domain/securityEvents.ts). The subject is the keyed hash of the person; the address and user agent are sealed
   under today's data key, which the first server of the day creates (app.security_day_key) and every server shares.
   Writing never delays or fails a response: it runs after the response is sent, and a failure is logged. */
import type { FastifyInstance } from 'fastify';
import type { DatabasePort, KmsPort } from '../../application/ports.ts';
import { agentOf, seal, securityEvent, utcDay } from '../../domain/securityEvents.ts';

export const SUBJECT = 'security-subject';
/** The keyed hash that stands for a person in the security log, as the hex the database setting carries. */
export const subjectOf = async (kms: KmsPort, userId: number): Promise<Buffer> => kms.mac(SUBJECT, String(userId));

export interface SecurityLog { dayKey(): Promise<{ day: string; key: Buffer }>; idle(): Promise<void> }
export function securityLog(app: FastifyInstance, db: DatabasePort, kms: KmsPort): SecurityLog {
  let cached: { day: string; key: Buffer } | null = null;
  const pending = new Set<Promise<void>>();
  // The kept key of today: a fresh key is offered, and whatever the database kept (ours or another server's) is used.
  const dayKey = async () => {
    if (cached && cached.day === utcDay(new Date())) return cached;
    const offer = await kms.newDataKey();
    const r = (await db.query('SELECT key_day::text AS day, key_wrapped AS wrapped FROM app.security_day_key($1)', [offer.wrapped])).rows[0] as { day: string; wrapped: Buffer };
    cached = { day: r.day, key: await kms.unwrap(r.wrapped) };
    return cached;
  };
  const write = async (type: string, requestId: string, route: string | null, status: number, user: number | null, ip: string, agent: string) => {
    const subject = user ? await subjectOf(kms, user) : null;
    for (let attempt = 0; ; attempt++) {
      const { day, key } = await dayKey();
      try {
        await db.query('SELECT app.security_record($1,$2,$3,$4,$5,$6,$7,$8)', [type, requestId, route, status, subject, day, seal(key, 'ip', ip), seal(key, 'agent', agent)]);
        return;
      } catch (e) {
        // Midnight (UTC) passed between taking the key and writing: seal again under the new day's key, once.
        if ((e as { code?: string }).code !== 'EC020' || attempt > 0) throw e;
        cached = null;
      }
    }
  };
  // A plain-HTTP refusal comes before the rate limiter, so a flood of them would be a flood of database writes: each
  // client's are written at most once a minute per server (the request log still has every one).
  const plainSeen = new Map<string, number>();
  app.addHook('onResponse', async (req, rep) => {
    const type = securityEvent(req.method, req.routeOptions.url, rep.statusCode, req.errorCode, req.plainHttp);
    if (!type) return;
    if (type === 'PLAIN_HTTP_REFUSED') {
      const minute = Math.floor(Date.now() / 60_000);
      if (plainSeen.get(req.ip) === minute) return;
      if (plainSeen.size >= 10_000) plainSeen.clear();
      plainSeen.set(req.ip, minute);
    }
    const p = write(type, req.id, req.routeOptions.url ?? null, rep.statusCode, req.securityUser ?? req.session?.userId ?? null, req.ip, agentOf(req.headers['user-agent']))
      .catch((e: Error) => req.log.error({ err: e, event: type }, 'security log write failed'))
      .finally(() => pending.delete(p));
    pending.add(p);
  });
  return { dayKey, async idle() { while (pending.size) await Promise.all([...pending]); } };
}
