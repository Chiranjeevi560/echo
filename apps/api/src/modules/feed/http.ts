import type { FastifyInstance } from 'fastify';
import type { FeedResponse, Message } from '../../../../../packages/shared/src/contracts/api.ts';
import { buildStackedFeed, feedCursor, type FriendCard } from '../../../../../packages/shared/src/math/collisionStacker.ts';
import { isDraftHour as isOpen } from '../../domain/draftHour.ts';
import { turns } from '../../domain/turns.ts';
import type { Sql } from '../../application/ports.ts';
import { body, HttpError, session, typed, type Deps } from '../../infrastructure/http/context.ts';
import { FEED_PAGE, idParam, runner, self } from '../../infrastructure/http/kit.ts';

/** Drafts, publishing, the friends feed and collision threads. */
/** The feed's cards, read by author (the viewer and the circles they are in) through UNIQUE (user_id, publish_day);
    db/test/plans.test.ts measures this exact text at scale. */
export const FEED_SQL = `SELECT p.*, p.publish_day::text AS day, (SELECT e.domain FROM app.cultural_entities e WHERE e.entity_id = p.entity_id) AS domain FROM (SELECT app.uid() AS author UNION SELECT i.owner_id FROM app.inner_circle i WHERE i.member_id = app.uid()) a
      JOIN app.published_cards p ON p.user_id = a.author AND p.created_at > app.clock() - interval '72 hours'
      WHERE NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = p.user_id) ORDER BY p.created_at DESC, p.card_id DESC LIMIT 2000`;

/** Live thread streams one server holds open, and how many of their reads run at a time. */
export const MAX_OPEN_STREAMS = 2000, STREAM_READS = 4;
/** Bytes a stream may hold for a client that does not read; past it, the connection is dropped and the client starts again from Last-Event-ID. */
export const MAX_BACKLOG = 256 * 1024;
export function feedRoutes(app: FastifyInstance, { now = () => new Date(), ...deps }: Deps): void {
  const run = runner({ now, ...deps });
  const db = deps.db;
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
    const r = await c.query('SELECT app.publish_draft($1,$2,$3) id', [req.params.id, typed(req.body.take ?? '', 180) || null, req.body.theme]);
    return { cardId: Number(r.rows[0].id) };
  }));
  app.get<{ Querystring: { limit: number; cursor?: string } }>('/v1/feed', { schema: { querystring: FEED_PAGE } }, async (req) => { const at = now(); return run(req, async (c, uid) => {
    // The 72-hour window and the circle cap (25 people, one card a day) bound this; the LIMIT is a backstop.
    const r = await c.query(FEED_SQL);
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
  // Live thread (D04-05): server-sent events. Postgres NOTIFY carries only ids; each new message is re-read as this
  // person, so row-level security and mutes apply exactly as on GET. Last-Event-ID resumes after a reconnect.
  const newer = (c: Sql, entity: number, after: number, uid: number) => c.query(`SELECT t.message_id, t.user_id, t.body, p.handle FROM app.thread_messages t
      LEFT JOIN app.people() p ON p.user_id = t.user_id WHERE t.entity_id = $1 AND t.message_id > $2
      AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY t.message_id LIMIT 100`, [entity, after])
    .then((r) => r.rows.map((x): Message => ({ id: Number(x.message_id), userId: Number(x.user_id), who: Number(x.user_id) === uid ? 'You' : (x.handle ?? 'Friend'), body: x.body })));
  // At most five open streams per person on this server: each message re-reads once per stream, so an unbounded number
  // would let one person multiply the database work of every message.
  // The whole server has a bound too, and reads for streams take turns, STREAM_READS at a time: a message in a busy
  // thread must not take every database connection from everyone else (candidate 9).
  const open = new Map<number, number>(), MAX_STREAMS = 5, maxOpen = deps.maxStreams ?? MAX_OPEN_STREAMS, turn = turns(STREAM_READS);
  let total = 0;
  const full = (uid: number) => (open.get(uid) ?? 0) >= MAX_STREAMS || total >= maxOpen;
  app.get<{ Params: { id: number } }>('/v1/threads/:id/stream', { schema: { params: idParam } }, async (req, rep) => {
    const { userId: uid, tokenHash } = session(req), entity = req.params.id;
    if (full(uid)) throw new HttpError(429, 'SLOW_DOWN');
    const last = Number(/^\d{1,15}$/.exec(String(req.headers['last-event-id'] ?? ''))?.[0] ?? 0);
    // Refuse before streaming if this person cannot see the thread at all.
    const visible = await run(req, async (c) => (await c.query('SELECT 1 FROM app.published_cards WHERE entity_id = $1 LIMIT 1', [entity])).rowCount, undefined, true);
    if (!visible) throw new HttpError(404, 'NOT_FOUND');
    if (full(uid)) throw new HttpError(429, 'SLOW_DOWN'); // checked again after the await above
    total++;
    open.set(uid, (open.get(uid) ?? 0) + 1);
    rep.hijack();
    const res = rep.raw, stop = new AbortController();
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no',
      'x-content-type-options': 'nosniff', 'x-request-id': req.id });
    let cursor = last, busy: Promise<void> = Promise.resolve(), waiting = false;
    // A session that was ended ends its streams: asked before every read and at every heartbeat (candidate 31).
    const live = async () => {
      const s = (await db.query('SELECT user_id FROM app.find_session($1)', [tokenHash])).rows[0];
      if (!s) stop.abort();
      return !stop.signal.aborted;
    };
    // Messages that arrive while a read waits its turn are in that read: one read is enough for all of them.
    const send = () => {
      if (waiting) return;
      waiting = true;
      busy = busy.then(() => turn(async () => {
        waiting = false;
        if (stop.signal.aborted || !(await live())) return;
        const found = await db.asUser(uid, now(), (c) => newer(c, entity, cursor, uid), { readOnly: true });
        if (stop.signal.aborted) return; // the client left during the read (candidate 20)
        for (const m of found) {
          cursor = m.id;
          res.write(`id: ${m.id}\nevent: message\ndata: ${JSON.stringify(m)}\n\n`);
        }
        if (res.writableLength > MAX_BACKLOG) { stop.abort(); res.destroy(); }
      })).catch(() => stop.abort());
    };
    res.on('error', () => stop.abort());
    res.write(': open\n\n');
    send(); // anything missed since Last-Event-ID
    const beat = setInterval(() => { void turn(live).then((ok) => { if (ok) res.write(': ping\n\n'); }).catch(() => stop.abort()); }, deps.streamBeatMs ?? 25_000);
    const limit = setTimeout(() => stop.abort(), 15 * 60_000); // clients reconnect with Last-Event-ID
    req.raw.on('close', () => stop.abort());
    stop.signal.addEventListener('abort', () => { clearInterval(beat); clearTimeout(limit); res.end(); setTimeout(() => res.destroy(), deps.streamCutMs ?? 10_000).unref(); total--; const n = (open.get(uid) ?? 1) - 1; if (n) open.set(uid, n); else open.delete(uid); }, { once: true });
    void db.listen('thread_messages', (p) => { if ((JSON.parse(p) as { entity_id: number }).entity_id === entity) send(); }, stop.signal).catch(() => stop.abort());
  });
  app.post<{ Params: { id: number }; Body: { body: string } }>('/v1/threads/:id', { config: { rate: 'message' }, schema: { params: idParam, body: body(['body'], { body: { type: 'string', minLength: 1, maxLength: 300 } }) } }, async (req) => run(req, async (c, uid) => {
    const text = typed(req.body.body, 300);
    if (!text) throw new HttpError(400, 'BAD_REQUEST');
    await c.query('INSERT INTO app.thread_messages (entity_id, user_id, body) VALUES ($1,$2,$3)', [req.params.id, uid, text]);
    return { ok: true };
  }));

}
