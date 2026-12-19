import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DatabasePort } from '../../application/ports.ts';
import { HttpError } from './context.ts';

/** Idempotency keys (D01-09). A signed-in mutation that carries `Idempotency-Key` is claimed for (person, route, key):
 *  - the first request runs and its response is kept for 24 hours;
 *  - the same key with the same request replays that response (marked `idempotent-replayed: true`);
 *  - the same key with a different request is refused (422 IDEMPOTENCY_REUSED);
 *  - while the first is still running, a second gets 409 IDEMPOTENCY_IN_PROGRESS.
 *  A 5xx frees the key so the client can retry. Routes whose responses hold secrets (new codes, tokens) opt out with
 *  config.idempotent = false, so a secret is never stored. The claim is an INSERT ... ON CONFLICT, so two racing
 *  requests cannot both run. */
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const STALE_MS = 60_000;
interface Claim { route: string; key: string; userId: number }
declare module 'fastify' { interface FastifyRequest { idem: Claim | null } }

export function idempotency(app: FastifyInstance, db: DatabasePort, now: () => Date): void {
  app.decorateRequest('idem', null);
  app.addHook('preHandler', async (req, rep) => {
    const raw = req.headers['idempotency-key'];
    if (raw === undefined || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || !req.session || req.routeOptions.config.idempotent === false) return;
    if (typeof raw !== 'string' || !KEY.test(raw)) throw new HttpError(400, 'BAD_REQUEST');
    const claim: Claim = { route: `${req.method} ${req.routeOptions.url}`, key: raw, userId: req.session.userId };
    const hash = createHash('sha256').update(`${claim.route}\n${req.url}\n${JSON.stringify(req.body ?? null)}`).digest();
    const at = now();
    const held = await db.asUser(claim.userId, at, async (c) => {
      const mine = await c.query('INSERT INTO app.idempotency_keys (user_id, route, key, request_hash, created_at) VALUES ($1,$2,$3,$4,app.clock()) ON CONFLICT DO NOTHING RETURNING 1',
        [claim.userId, claim.route, claim.key, hash]);
      if (mine.rowCount) return null;
      const r = (await c.query('SELECT request_hash, status, response, created_at FROM app.idempotency_keys WHERE user_id = app.uid() AND route = $1 AND key = $2 FOR UPDATE',
        [claim.route, claim.key])).rows[0];
      if (!r) return null; // purged between the two statements: treat as new
      if (!Buffer.from(r.request_hash).equals(hash)) return { reject: 'IDEMPOTENCY_REUSED' as const };
      if (r.status !== null) return { replay: { status: Number(r.status), response: r.response } };
      // A request that never finished (the process died) frees its key after a minute.
      if (at.getTime() - new Date(r.created_at).getTime() < STALE_MS) return { reject: 'IDEMPOTENCY_IN_PROGRESS' as const };
      await c.query('UPDATE app.idempotency_keys SET created_at = app.clock() WHERE user_id = app.uid() AND route = $1 AND key = $2', [claim.route, claim.key]);
      return null;
    });
    if (held && 'reject' in held) throw new HttpError(held.reject === 'IDEMPOTENCY_REUSED' ? 422 : 409, held.reject);
    // The event was logged when the request first ran; the stored answer is not another one (candidate 28).
    if (held) req.securityOutcome = 'NONE';
    if (held) return rep.code(held.replay.status).header('idempotent-replayed', 'true').send(held.replay.response);
    req.idem = claim;
  });
  app.addHook('onSend', async (req: FastifyRequest, rep, payload) => {
    const c = req.idem;
    if (!c) return payload;
    req.idem = null;
    const status = rep.statusCode;
    let body: unknown = null;
    try { body = typeof payload === 'string' && payload ? JSON.parse(payload) : null; } catch { body = null; }
    await db.asUser(c.userId, now(), (q) => status >= 500
      ? q.query('DELETE FROM app.idempotency_keys WHERE user_id = app.uid() AND route = $1 AND key = $2', [c.route, c.key])
      : q.query('UPDATE app.idempotency_keys SET status = $3, response = $4 WHERE user_id = app.uid() AND route = $1 AND key = $2', [c.route, c.key, status, JSON.stringify(body)]))
      .catch(() => undefined); // the account may have just been deleted; the row went with it
    return payload;
  });
}
