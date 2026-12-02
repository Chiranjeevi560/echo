import type { FastifyInstance } from 'fastify';
import { body, SESSION_COOKIE, setCookie, type Deps } from '../../infrastructure/http/context.ts';
import { HttpError } from '../../infrastructure/http/context.ts';
import { isGpc, PAGE, privacyOf as privacy, runner, self, UUID } from '../../infrastructure/http/kit.ts';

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

  app.get('/v1/export', { config: { stepUp: true, rate: 'account' } }, async (req) => run(req, async (c) => (await c.query('SELECT app.export_me() e')).rows[0].e));
  app.delete('/v1/me', { config: { stepUp: true, rate: 'account' } }, async (req, rep) => {
    await run(req, (c) => c.query('SELECT app.delete_me()'));
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
}
