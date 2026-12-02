import type { FastifyInstance } from 'fastify';
import { body, SESSION_COOKIE, setCookie, type Deps } from '../../infrastructure/http/context.ts';
import { isGpc, privacyOf as privacy, runner, self } from '../../infrastructure/http/kit.ts';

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

  app.get('/v1/export', { config: { stepUp: true, rate: 'account' } }, async (req) => run(req, async (c) => (await c.query('SELECT app.export_me() e')).rows[0].e));
  app.delete('/v1/me', { config: { stepUp: true, rate: 'account' } }, async (req, rep) => {
    await run(req, (c) => c.query('SELECT app.delete_me()'));
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
}
