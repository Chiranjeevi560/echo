import type { FastifyInstance } from 'fastify';
import { FLAGS, flagState } from '../../domain/flags.ts';
import { body, type Deps } from '../../infrastructure/http/context.ts';
import { runner } from '../../infrastructure/http/kit.ts';

/** Feature flags (D01-11): everyone signed in can read them; only moderators, freshly signed in, change them, and the
 *  database audits every change. */
export function releaseRoutes(app: FastifyInstance, deps: Deps): void {
  const run = runner(deps);
  app.get('/v1/flags', async (req) => run(req, async (c) => ({ flags: flagState((await c.query('SELECT * FROM app.flags()')).rows) }), undefined, true));
  app.put<{ Params: { name: string }; Body: { enabled: boolean } }>('/v1/ops/flags/:name', {
    config: { stepUp: true, rate: 'account' },
    schema: { params: { type: 'object', required: ['name'], properties: { name: { enum: [...FLAGS] } } }, body: body(['enabled'], { enabled: { type: 'boolean' } }) },
  }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.set_flag($1,$2)', [req.params.name, req.body.enabled]);
    return { flags: flagState((await c.query('SELECT * FROM app.flags()')).rows) };
  }));
}
