import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { evaluateBehavioralAnomaly } from '../../../packages/shared/src/math/anomalyCusumEwma.ts';
import { EVENT_TYPES, REPORT_KINDS, TERMS_VERSION, REPORT_REASONS, type FeedResponse, type Message, type Person, type SafetyLists } from '../../../packages/shared/src/contracts/api.ts';
import { buildStackedFeed, feedCursor, type FriendCard } from '../../../packages/shared/src/math/collisionStacker.ts';
import { localHour } from '../../../packages/shared/src/privacy/circadianZone.ts';
import { cleanText, guardCapture, isSecretText, isSpecialCategory } from '../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
import { body, HttpError, session, SESSION_COOKIE, setCookie, type Options } from './context.ts';
import { asUser } from './rlsContext.ts';

const idParam = { type: 'object', required: ['id'], properties: { id: { type: 'integer', minimum: 1, maximum: 9007199254740991 } } } as const;
const int = (maximum: number) => ({ type: 'integer', minimum: 0, maximum });
const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const TYPES = EVENT_TYPES;
/** Every list read is bounded: 50 by default, at most 100, continued with the cursor the last page returned. */
const PAGE = { type: 'object', additionalProperties: false, properties: { limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, cursor: { type: 'integer', minimum: 0, maximum: 9007199254740991 } } } as const;
const FEED_PAGE = { ...PAGE, properties: { ...PAGE.properties, cursor: { type: 'string', maxLength: 60, pattern: '^(-?[0-9]+(\\.[0-9]+)?|-Infinity)_[0-9]+$' } } } as const;
interface Ev { event_id: string; type: string; surface: string; occurred_at: string; entity_id?: number; card_id?: number; dwell_ms?: number; scroll_pct?: number; query?: string }
const self = async (c: pg.PoolClient) => (await c.query('SELECT * FROM app.users')).rows[0];
export const isGpc = (r: FastifyRequest): boolean => r.headers['sec-gpc'] === '1';
const family = (ua = '') => (/Firefox/.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other') + (/Mobile|Android|iPhone/.test(ua) ? ' mobile' : ' desktop');

export function coreRoutes(app: FastifyInstance, { pool, now = () => new Date(), trustProxy = false }: Options): void {
  // Every query in a request sees the same instant as the server (app.clock()), so "today" never differs across midnight.
  const run = <T>(req: FastifyRequest, fn: (c: pg.PoolClient, uid: number, at: Date) => Promise<T>, at = now()) => { const u = session(req).userId; return asUser(pool, u, (c) => fn(c, u, at), at); };
  const privacy = (u: Record<string, unknown>) => ({ ghost: u.ghost_mode, taste: u.taste_consent, ads: u.ads_consent, partner: u.partner_consent, sensitive: u.sensitive_consent });
  const isOpen = (zone: string, at: Date) => localHour(zone, at) >= 21;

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
  app.put<{ Body: object }>('/v1/privacy', {
    config: { rate: 'privacy' },
    schema: { body: body([], Object.fromEntries(['ghost', 'taste', 'ads', 'partner', 'sensitive'].map((k) => [k, { type: 'boolean' }]))) },
  }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.set_privacy($1,$2)', [req.body, isGpc(req)]);
    return privacy(await self(c));
  }));

  app.post<{ Body: { url: string; title: string } }>('/v1/capture', {
    config: { rate: 'capture', extension: true },
    schema: { body: body(['url', 'title'], { url: { type: 'string', maxLength: 2000 }, title: { type: 'string', maxLength: 500 } }) },
  }, async (req, rep) => {
    const g = guardCapture(req.body);
    if (!g.allowed) return rep.code(422).send({ error: 'BLOCKED', reason: g.reason });
    const ext = session(req).kind === 'EXTENSION', proof = ext ? 'VERIFIED' : 'LOGGED';
    return run(req, async (c, uid) => {
      const u = await self(c);
      if (u.ghost_mode) throw new HttpError(409, 'GHOST_MODE');
      if (!u.taste_consent) throw new HttpError(403, 'CONSENT_NEEDED');
      if (g.sensitive && !u.sensitive_consent) throw new HttpError(403, 'SENSITIVE_CONSENT_NEEDED');
      const entity = (await c.query('SELECT app.upsert_entity($1,$2,$3) id', [g.domain, g.slug, g.canonicalUrl])).rows[0].id;
      const put = () => c.query('INSERT INTO app.captures (user_id, entity_id, proof, title, intensity, sensitive, source, captured_at) VALUES ($1,$2,$3,$4,1,$5,$6,app.clock())',
        [uid, entity, proof, g.title, g.sensitive, ext ? 'EXTENSION' : 'APP']);
      if (g.sensitive) { await put(); return { saved: true }; } // never a baseline, a draft or an ad
      await c.query('INSERT INTO app.user_anomaly_baselines VALUES ($1,$2,0,0,0,0,0) ON CONFLICT DO NOTHING', [uid, g.domain]);
      const b = (await c.query('SELECT * FROM app.user_anomaly_baselines WHERE user_id = app.uid() AND domain=$1 FOR UPDATE', [g.domain])).rows[0];
      await put();
      const today = (await c.query("SELECT count(*)::int n, bool_and(proof = 'VERIFIED') auto FROM app.captures WHERE user_id = app.uid() AND entity_id=$1 AND (captured_at AT TIME ZONE $2)::date = (app.clock() AT TIME ZONE $2)::date", [entity, u.zone])).rows[0];
      const n = today.n as number, cardProof = today.auto ? 'VERIFIED' : 'LOGGED', unit = today.auto ? 'plays' : 'shares';
      const r = evaluateBehavioralAnomaly({ ewmaMean: b.ewma_mean, ewmaVariance: b.ewma_variance, cusumPos: b.cusum_pos, cusumNeg: b.cusum_neg, sampleCount: b.sample_count }, n), s = r.nextState;
      await c.query('UPDATE app.user_anomaly_baselines SET ewma_mean=$2, ewma_variance=$3, cusum_pos=$4, cusum_neg=$5, sample_count=$6 WHERE user_id = app.uid() AND domain=$1',
        [g.domain, s.ewmaMean, s.ewmaVariance, s.cusumPos, s.cusumNeg, s.sampleCount]);
      if (r.anomalyType !== 'NONE') await c.query('SELECT app.create_draft($1,$2,$3,$4,$5,$6)', [entity, r.anomalyType, r.anomalyScore, cardProof, g.title, { count: n, usual: b.ewma_mean, z: r.zScore, unit }]);
      await c.query('SELECT app.refresh_draft($1,$2,$3,$4)', [entity, n, cardProof, unit]);
      return { saved: true };
    });
  });
  app.get('/v1/log', async (req) => run(req, async (c) => ({ items: (await c.query(
    'SELECT c.capture_id AS id, c.title, c.proof, c.sensitive, c.captured_at AS at, e.domain FROM app.captures c JOIN app.cultural_entities e USING (entity_id) ORDER BY capture_id DESC LIMIT 50')).rows })));
  app.delete<{ Params: { id: number } }>('/v1/captures/:id', { schema: { params: idParam } }, async (req) => run(req, async (c) => {
    if (!(await c.query('DELETE FROM app.captures WHERE capture_id=$1 AND user_id = app.uid()', [req.params.id])).rowCount) throw new HttpError(404, 'NOT_FOUND');
    return { ok: true };
  }));

  app.post<{ Body: { events: Ev[] } }>('/v1/events', {
    config: { rate: 'events', extension: true }, bodyLimit: 32_768,
    schema: { body: body(['events'], { events: { type: 'array', minItems: 1, maxItems: 50, items: body(['event_id', 'type', 'surface', 'occurred_at'], {
      event_id: { type: 'string', pattern: UUID }, type: { enum: TYPES }, surface: { type: 'string', pattern: '^[a-z_]{1,32}$' }, occurred_at: { type: 'string', pattern: '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d{1,3})?Z$' },
      entity_id: int(9007199254740991), card_id: int(9007199254740991), dwell_ms: int(86_400_000), scroll_pct: int(100), query: { type: 'string', maxLength: 120 },
    }) } }) },
  }, async (req) => {
    const rows = req.body.events.map((e) => {
      const q = e.query === undefined ? undefined : cleanText(e.query);
      if (Number.isNaN(Date.parse(e.occurred_at))) throw new HttpError(400, 'BAD_REQUEST');
      return { ...e, query: q && isSecretText(q) ? undefined : q, sensitive: q !== undefined && isSpecialCategory(q) };
    });
    const d = String(req.headers['x-echo-device'] ?? '');
    const device = new RegExp(UUID).test(d) ? d : null;
    // Country and region only, and only from a trusted edge. The address itself is never stored.
    const h = (k: string) => (/^[\w .-]{1,28}$/.exec(String(req.headers[k] ?? ''))?.[0] ?? null);
    const region = trustProxy ? [h('cf-ipcountry'), h('cf-region')].filter(Boolean).join('/') || null : null;
    const s = session(req);
    return run(req, async (c) => ({ stored: (await c.query('SELECT app.ingest_events($1,$2,$3,$4,$5,$6) n',
      [JSON.stringify(rows), s.sessionId, s.kind === 'EXTENSION' ? 'EXTENSION' : 'APP', device, family(req.headers['user-agent']), region])).rows[0].n as number }));
  });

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

  app.get('/v1/circle', async (req) => run(req, async (c) => ({ people: (await c.query('SELECT user_id::int AS id, handle, sees_me AS "seesMe", i_see AS "iSee" FROM app.people() ORDER BY handle')).rows as Person[] })));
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
  app.post<{ Body: { handle: string } }>('/v1/circle', { config: { rate: 'social' }, schema: { body: body(['handle'], { handle: { type: 'string', pattern: '^[a-z0-9_]{3,20}$' } }) } }, async (req) => run(req, async (c) => {
    await c.query('SELECT app.add_to_circle($1)', [req.body.handle]);
    return { ok: true };
  }));
  app.delete<{ Params: { id: number } }>('/v1/circle/:id', { config: { rate: 'social' }, schema: { params: idParam } }, async (req) => run(req, async (c, uid) => {
    await c.query('DELETE FROM app.inner_circle WHERE ((owner_id=$1 AND member_id=$2) OR (owner_id=$2 AND member_id=$1)) AND $1 = app.uid()', [uid, req.params.id]);
    return { ok: true };
  }));
  app.get('/v1/export', { config: { stepUp: true, rate: 'account' } }, async (req) => run(req, async (c) => (await c.query('SELECT app.export_me() e')).rows[0].e));
  app.delete('/v1/me', { config: { stepUp: true, rate: 'account' } }, async (req, rep) => {
    await run(req, (c) => c.query('SELECT app.delete_me()'));
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
}
