import type { FastifyInstance } from 'fastify';
import { body, SESSION_COOKIE, setCookie, type Deps } from '../../infrastructure/http/context.ts';
import { HttpError } from '../../infrastructure/http/context.ts';
import { isGpc, PAGE, privacyOf as privacy, runner, self, UUID } from '../../infrastructure/http/kit.ts';
import { session } from '../../infrastructure/http/context.ts';
import { subjectOf } from '../../infrastructure/http/securityLog.ts';
import type { Sql } from '../../application/ports.ts';
import type { FastifyRequest } from 'fastify';

/** Consent choices, the data export and account deletion (ADR 0003). */
export function privacyRoutes(app: FastifyInstance, deps: Deps): void {
  const run = runner(deps);
  app.put<{ Body: object }>('/v1/privacy', {
    config: { rate: 'privacy' },
    schema: { body: body([], Object.fromEntries(['ghost', 'taste', 'ads', 'partner', 'sensitive'].map((k) => [k, { type: 'boolean' }]))) },
  }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.set_privacy($1,$2)', [req.body, isGpc(req)]);
    return privacy(await self(c));
  }));

  // Signed-in devices (D05-08): listed, unlinked one at a time, and included in the export.
  app.get('/v1/devices', async (req) => run(req, async (c) => ({ devices: (await c.query(
    'SELECT device_id AS id, family, first_seen AS "firstSeen", last_seen AS "lastSeen" FROM app.devices WHERE user_id = app.uid() ORDER BY last_seen DESC LIMIT 100')).rows }), undefined, true));
  app.delete<{ Params: { id: string } }>('/v1/devices/:id', { config: { rate: 'privacy' }, schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID } } } } },
    async (req) => run(req, async (c) => {
      if (!(await c.query('SELECT app.unlink_device($1) ok', [req.params.id])).rows[0].ok) throw new HttpError(404, 'NOT_FOUND');
      return { ok: true };
    }));
  // Sessions rebuilt from the client's session ids, newest first (D05-07).
  app.get<{ Querystring: { limit: number } }>('/v1/sessions', { schema: { querystring: { ...PAGE, properties: { limit: PAGE.properties.limit } } } }, async (req) => run(req, async (c) => ({
    sessions: (await c.query('SELECT client_session AS id, started_at AS "startedAt", ended_at AS "endedAt", events::int, types FROM app.my_sessions($1)', [req.query.limit])).rows,
  }), undefined, true));

  // The person's own security events are found by the keyed hash that stands for them in the security log (ADR 0019).
  const asSubject = async (req: FastifyRequest, c: Sql) => c.query("SELECT set_config('app.security_subject', $1, true)", [(await subjectOf(deps.kms, session(req).userId)).toString('hex')]);
  app.get('/v1/export', { config: { stepUp: true, rate: 'account' } }, async (req) => run(req, async (c) => {
    await asSubject(req, c);
    return (await c.query('SELECT app.export_me() e')).rows[0].e;
  }));
  // Recent security activity (ADR 0019 decision 7): sign-ins, step-ups, new passkeys and refusals on this account, as
  // Apple, Google and Meta show them. Time, type and route only; the sealed address never leaves the log.
  app.get<{ Querystring: { limit: number } }>('/v1/me/security-activity', { schema: { querystring: { ...PAGE, properties: { limit: PAGE.properties.limit } } } }, async (req) => run(req, async (c) => {
    await asSubject(req, c);
    return { events: (await c.query('SELECT occurred_at AS at, event_type AS type, route FROM app.my_security_events($1)', [req.query.limit ?? 50])).rows };
  }, undefined, true));
  app.delete('/v1/me', { config: { stepUp: true, rate: 'account' } }, async (req, rep) => {
    await run(req, (c) => c.query('SELECT app.delete_me()'));
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
}
