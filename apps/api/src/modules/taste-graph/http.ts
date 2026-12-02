import type { FastifyInstance } from 'fastify';
import type { Person } from '../../../../../packages/shared/src/contracts/api.ts';
import { body, type Deps } from '../../infrastructure/http/context.ts';
import { idParam, runner } from '../../infrastructure/http/kit.ts';

/** The inner circle: the people whose cards you see. */
export function circleRoutes(app: FastifyInstance, deps: Deps): void {
  const run = runner(deps);
  app.get('/v1/circle', async (req) => run(req, async (c) => ({ people: (await c.query('SELECT user_id::int AS id, handle, sees_me AS "seesMe", i_see AS "iSee" FROM app.people() ORDER BY handle')).rows as Person[] })));
  app.post<{ Body: { handle: string } }>('/v1/circle', { config: { rate: 'social' }, schema: { body: body(['handle'], { handle: { type: 'string', pattern: '^[a-z0-9_]{3,20}$' } }) } }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.add_to_circle($1)', [req.body.handle]);
    return { ok: true };
  }));
  app.delete<{ Params: { id: number } }>('/v1/circle/:id', { config: { rate: 'social' }, schema: { params: idParam } }, async (req) => run(req, async (c, uid) => {
    await c.query('DELETE FROM app.inner_circle WHERE ((owner_id=$1 AND member_id=$2) OR (owner_id=$2 AND member_id=$1)) AND $1 = app.uid()', [uid, req.params.id]);
    return { ok: true };
  }));
}
