import type { FastifyInstance } from 'fastify';
import { REPORT_KINDS, REPORT_REASONS, type SafetyLists } from '../../../../../packages/shared/src/contracts/api.ts';
import { cleanText } from '../../../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
import { body, type Deps } from '../../infrastructure/http/context.ts';
import { idParam, PAGE, runner } from '../../infrastructure/http/kit.ts';

/** Blocks, mutes, reports and the moderation queue (ADR 0005). */
export function safetyRoutes(app: FastifyInstance, deps: Deps): void {
  const run = runner(deps);

  // Moderation queue: the database refuses anyone not listed in app.moderators (ADR 0005).
  app.get<{ Querystring: { limit: number; cursor?: number } }>('/v1/ops/reports', { schema: { querystring: PAGE } }, async (req) => run(req, async (c) => {
    const rows = (await c.query('SELECT * FROM app.mod_queue($1,$2)', [req.query.cursor ?? null, req.query.limit])).rows;
    return { reports: rows.map((r) => ({ id: Number(r.report_id), kind: r.kind, reason: r.reason, note: r.note, snapshot: r.snapshot, target: r.target, at: r.reported_at })),
      nextCursor: rows.length === req.query.limit ? String(rows.at(-1).report_id) : null };
  }));
  app.post<{ Params: { id: number }; Body: { action: 'ACT' | 'DISMISS'; note?: string } }>('/v1/ops/reports/:id', { config: { stepUp: true }, schema: { params: idParam,
    body: body(['action'], { action: { enum: ['ACT', 'DISMISS'] }, note: { type: 'string', maxLength: 500 } }) } }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.mod_resolve($1,$2,$3)', [req.params.id, req.body.action, req.body.note ?? '']);
    return { ok: true };
  }));
  app.get('/v1/safety', async (req) => run(req, async (c) => {
    const rows = (await c.query('SELECT * FROM app.safety_lists()')).rows;
    const pick = (k: string) => rows.filter((x) => x.kind === k).map((x) => ({ id: Number(x.user_id), handle: x.handle as string }));
    return { blocked: pick('BLOCKED'), muted: pick('MUTED') } satisfies SafetyLists;
  }));
  for (const [path, fn] of [['blocks', 'block_user'], ['mutes', 'mute_user']] as const) {
    app.post<{ Body: { userId: number } }>(`/v1/${path}`, { config: { rate: 'social' }, schema: { body: body(['userId'], { userId: idParam.properties.id }) } }, async (req) => run(req, async (c) => {
      await c.query(`SELECT app.${fn}($1)`, [req.body.userId]);
      return { ok: true };
    }));
    app.delete<{ Params: { id: number } }>(`/v1/${path}/:id`, { config: { rate: 'social' }, schema: { params: idParam } }, async (req) => run(req, async (c) => {
      await c.query(path === 'blocks' ? 'DELETE FROM app.blocks WHERE blocked_id=$1 AND blocker_id = app.uid()' : 'DELETE FROM app.mutes WHERE muted_id=$1 AND muter_id = app.uid()', [req.params.id]);
      return { ok: true };
    }));
  }
  app.post<{ Body: { kind: string; id: number; reason: string; note?: string } }>('/v1/reports', {
    config: { rate: 'report' },
    schema: { body: body(['kind', 'id', 'reason'], { kind: { enum: REPORT_KINDS }, id: idParam.properties.id, reason: { enum: REPORT_REASONS }, note: { type: 'string', maxLength: 500 } }) },
  }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.report($1,$2,$3,$4)', [req.body.kind, req.body.id, req.body.reason, cleanText(req.body.note ?? '')]);
    return { ok: true };
  }));
}
