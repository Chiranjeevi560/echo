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
      moderator, gpc: isGpc(req), fresh: session(req).fresh, ...(deps.demo ? { demo: { at: deps.demo.clock.at } } : {}) };
  }));
  app.post<{ Body: { version: number } }>('/v1/terms', { schema: { body: body(['version'], { version: { const: TERMS_VERSION } }) } }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.accept_terms($1)', [req.body.version]);
    return { ok: true };
  }));

  // Push tokens (D02-15): the phone registers one after the person allows notifications. The token is tied to the
  // session that registered it, so when that session ends (sign-out, expiry, revocation) pushes to it stop too.
  const TOKEN = { type: 'string', pattern: '^ExponentPushToken\\[[A-Za-z0-9_-]{10,200}\\]$' };
  app.post<{ Body: { token: string; platform: 'ios' | 'android' } }>('/v1/push/tokens', { schema: { body: body(['token', 'platform'], { token: TOKEN, platform: { enum: ['ios', 'android'] } }) } },
    async (req) => run(req, async (c) => { await c.query('SELECT app.register_push_token($1,$2,$3)', [req.body.token, req.body.platform, session(req).sessionId]); return { ok: true }; }));
  app.delete<{ Body: { token: string } }>('/v1/push/tokens', { schema: { body: body(['token'], { token: TOKEN }) } },
    async (req) => run(req, async (c) => { await c.query('DELETE FROM app.push_tokens WHERE token = $1 AND user_id = app.uid()', [req.body.token]); return { ok: true }; }));
}
