import type { FastifyInstance } from 'fastify';
import type { FeedResponse, Message } from '../../../../../packages/shared/src/contracts/api.ts';
import { buildStackedFeed, feedCursor, type FriendCard } from '../../../../../packages/shared/src/math/collisionStacker.ts';
import { cleanText } from '../../../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
import { isDraftHour as isOpen } from '../../domain/draftHour.ts';
import { body, HttpError, type Deps } from '../../infrastructure/http/context.ts';
import { FEED_PAGE, idParam, runner, self } from '../../infrastructure/http/kit.ts';

/** Drafts, publishing, the friends feed and collision threads. */
export function feedRoutes(app: FastifyInstance, { now = () => new Date(), ...deps }: Deps): void {
  const run = runner({ now, ...deps });
  app.get('/v1/drafts', async (req) => run(req, async (c, _uid, at) => {
    const u = await self(c);
    await c.query('SELECT app.purge_expired_drafts()');
    const day = (await c.query('SELECT (app.clock() AT TIME ZONE $1)::date::text d', [u.zone])).rows[0].d;
    const posted = (await c.query('SELECT 1 FROM app.published_cards WHERE user_id=app.uid() AND publish_day=$1', [day])).rowCount! > 0;
    if (u.ghost_mode || !isOpen(u.zone, at)) return { open: false, posted, drafts: [] };
    const r = await c.query(`SELECT d.draft_id::int AS id, d.anomaly_type AS type, d.proof, d.explanation, d.title, e.domain
      FROM app.draft_inbox d JOIN app.cultural_entities e USING (entity_id) WHERE d.draft_day=$1 ORDER BY slot`, [day]);
    return { open: true, posted, drafts: r.rows };
  }));
  app.delete<{ Params: { id: number } }>('/v1/drafts/:id', { schema: { params: idParam } }, async (req) => run(req, async (c) => {
    if (!(await c.query('DELETE FROM app.draft_inbox WHERE draft_id=$1 AND user_id = app.uid()', [req.params.id])).rowCount) throw new HttpError(404, 'DRAFT_NOT_FOUND');
    return { ok: true };
  }));
  app.post<{ Params: { id: number }; Body: { take?: string; theme: string } }>('/v1/drafts/:id/publish', {
    config: { rate: 'publish' },
    schema: { params: idParam, body: body(['theme'], { take: { type: 'string', maxLength: 180 }, theme: { enum: ['rings', 'stub', 'type'] } }) },
  }, async (req) => run(req, async (c, _uid, at) => {
    if (!isOpen((await self(c)).zone, at)) throw new HttpError(409, 'OPENS_AT_9PM');
    const r = await c.query('SELECT app.publish_draft($1,$2,$3) id', [req.params.id, cleanText(req.body.take ?? '') || null, req.body.theme]);
    return { cardId: Number(r.rows[0].id) };
  }));
  app.get<{ Querystring: { limit: number; cursor?: string } }>('/v1/feed', { schema: { querystring: FEED_PAGE } }, async (req) => { const at = now(); return run(req, async (c, uid) => {
    // The 72-hour window and the circle cap (25 people, one card a day) bound this; the LIMIT is a backstop.
    const r = await c.query(`SELECT p.*, p.publish_day::text AS day, e.domain FROM app.published_cards p JOIN app.cultural_entities e USING (entity_id) WHERE p.created_at > app.clock() - interval '72 hours'
      AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = p.user_id) ORDER BY p.created_at DESC, p.card_id DESC LIMIT 2000`);
    const names = new Map<number, string>((await c.query('SELECT * FROM app.people()')).rows.map((x) => [Number(x.user_id), x.handle as string]));
    const cards = new Map(r.rows.map((x) => [Number(x.card_id), x]));
    const input: FriendCard[] = r.rows.map((x) => ({ cardId: Number(x.card_id), userId: Number(x.user_id), entityId: Number(x.entity_id), localDay: x.day, anomalyScore: x.anomaly_score, createdAtMs: x.created_at.getTime() }));
    const page = feedCursor(buildStackedFeed(input, at.getTime()), at.getTime(), req.query.cursor, req.query.limit);
    if (!page) throw new HttpError(400, 'BAD_REQUEST');
    return { nextCursor: page.nextCursor, items: page.items.map((i) => ({ kind: i.kind, entityId: i.entityId, cards: i.cardIds.map((k) => {
      const x = cards.get(k)!, u = Number(x.user_id);
      return { cardId: k, userId: u, who: u === uid ? 'You' : (names.get(u) ?? 'Friend'), mine: u === uid, title: x.title, domain: x.domain, take: x.take, theme: x.theme, proof: x.proof, explanation: x.explanation };
    }) })) } satisfies FeedResponse;
  }, at); });
  app.delete<{ Params: { id: number } }>('/v1/cards/:id', { schema: { params: idParam } }, async (req) => run(req, async (c) => {
    if (!(await c.query('DELETE FROM app.published_cards WHERE card_id=$1 AND user_id = app.uid()', [req.params.id])).rowCount) throw new HttpError(404, 'NOT_FOUND');
    return { ok: true };
  }));
  app.get<{ Params: { id: number } }>('/v1/threads/:id', { schema: { params: idParam } }, async (req) => run(req, async (c, uid) => {
    const names = new Map<number, string>((await c.query('SELECT * FROM app.people()')).rows.map((x) => [Number(x.user_id), x.handle as string]));
    const r = await c.query(`SELECT * FROM (SELECT * FROM app.thread_messages t WHERE entity_id=$1
      AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY message_id DESC LIMIT 100) m ORDER BY message_id`, [req.params.id]);
    return { messages: r.rows.map((x): Message => ({ id: Number(x.message_id), userId: Number(x.user_id), who: Number(x.user_id) === uid ? 'You' : (names.get(Number(x.user_id)) ?? 'Friend'), body: x.body })) };
  }));
  app.post<{ Params: { id: number }; Body: { body: string } }>('/v1/threads/:id', { config: { rate: 'message' }, schema: { params: idParam, body: body(['body'], { body: { type: 'string', minLength: 1, maxLength: 300 } }) } }, async (req) => run(req, async (c, uid) => {
    const text = cleanText(req.body.body);
    if (!text) throw new HttpError(400, 'BAD_REQUEST');
    await c.query('INSERT INTO app.thread_messages (entity_id, user_id, body) VALUES ($1,$2,$3)', [req.params.id, uid, text]);
    return { ok: true };
  }));

}
