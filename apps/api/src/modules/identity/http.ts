import type { FastifyInstance } from 'fastify';
import { TERMS_VERSION } from '../../../../../packages/shared/src/contracts/api.ts';
import { body, session, type Deps } from '../../infrastructure/http/context.ts';
import { isGpc, privacyOf as privacy, runner, self } from '../../infrastructure/http/kit.ts';

/** The signed-in person and the terms they accepted. */
export function identityRoutes(app: FastifyInstance, deps: Deps): void {
  const run = runner(deps);
  app.get('/v1/me', async (req) => run(req, async (c) => {
    if (isGpc(req)) await c.query('SELECT app.apply_gpc()');
    const u = await self(c);
    const moderator = (await c.query('SELECT app.is_moderator() m')).rows[0].m as boolean;
    return { userId: Number(u.user_id), handle: u.handle, privacy: privacy(u), needsChoice: u.consent_choice_at === null, needsTerms: u.terms_version < TERMS_VERSION,
      moderator, gpc: isGpc(req), fresh: session(req).fresh };
  }));
  app.post<{ Body: { version: number } }>('/v1/terms', { schema: { body: body(['version'], { version: { const: TERMS_VERSION } }) } }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.accept_terms($1)', [req.body.version]);
    return { ok: true };
  }));

}
