import { createHash, randomBytes } from 'node:crypto';
import Fastify, { type FastifyRequest } from 'fastify';
import type pg from 'pg';
import { EMPTY_BASELINE, evaluateBehavioralAnomaly } from '../../../packages/shared/src/math/anomalyCusumEwma.ts';
import { buildStackedFeed, type FriendCard } from '../../../packages/shared/src/math/collisionStacker.ts';
import { localHour, zoneForCountry } from '../../../packages/shared/src/privacy/circadianZone.ts';
import { guardCapture } from '../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
import { asUser } from './rlsContext.ts';

export interface Options { pool: pg.Pool; now?: () => Date; devAuth?: boolean }
class HttpError extends Error {
  status: number;
  constructor(status: number, code: string) { super(code); this.status = status; }
}
const hash = (t: string) => createHash('sha256').update(t).digest();
const DB_ERRORS: Record<string, [number, string]> = {
  EC001: [404, 'DRAFT_NOT_FOUND'], EC002: [409, 'GHOST_MODE'], '28000': [401, 'SIGN_IN'], '23503': [404, 'NOT_FOUND'], '23505': [409, 'CONFLICT'],
};
const id = { type: 'object', required: ['id'], properties: { id: { type: 'integer', minimum: 1, maximum: 9007199254740991 } } } as const;
const body = (required: string[], properties: object) => ({ type: 'object', required, additionalProperties: false, properties });

export function buildServer({ pool, now = () => new Date(), devAuth = false }: Options) {
  const app = Fastify({ bodyLimit: 16_384, ajv: { customOptions: { removeAdditional: false, coerceTypes: 'array' } } });
  const gpc = (r: FastifyRequest) => r.headers['sec-gpc'] === '1';

  app.addHook('onSend', async (req, rep) => {
    rep.headers({
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
      'strict-transport-security': 'max-age=63072000; includeSubDomains',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    });
    if (gpc(req)) rep.header('x-gpc-honored', '1');
  });
  app.setErrorHandler((e: Error & { code?: string; status?: number; statusCode?: number }, _req, rep) => {
    if (e instanceof HttpError) return rep.code(e.status).send({ error: e.message });
    const m = DB_ERRORS[e.code ?? ''];
    if (m) return rep.code(m[0]).send({ error: m[1] });
    if (e.statusCode && e.statusCode < 500) return rep.code(e.statusCode).send({ error: 'BAD_REQUEST' });
    return rep.code(500).send({ error: 'INTERNAL' });
  });
  const me = async (req: FastifyRequest): Promise<number> => {
    const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '');
    if (!m) throw new HttpError(401, 'SIGN_IN');
    const r = await pool.query('SELECT app.session_user_id($1) id', [hash(m[1]!)]);
    if (r.rows[0].id === null) throw new HttpError(401, 'SIGN_IN');
    return Number(r.rows[0].id);
  };
  const self = async (c: pg.PoolClient) => (await c.query('SELECT * FROM app.users')).rows[0];

  // Development only. Production sign-in (passkeys) is not built.
  if (devAuth) app.post<{ Body: { handle: string; country: string } }>('/v1/dev/session', {
    schema: { body: body(['handle', 'country'], { handle: { type: 'string', pattern: '^[a-z0-9_]{3,20}$' }, country: { type: 'string', pattern: '^[A-Z]{2}$' } }) },
  }, async (req) => {
    const { handle, country } = req.body;
    const u = Number((await pool.query('SELECT app.create_user($1,$2,$3) id', [handle, country, zoneForCountry(country)])).rows[0].id);
    const token = randomBytes(32).toString('base64url');
    await pool.query('SELECT app.create_session($1,$2)', [u, hash(token)]);
    return { userId: u, token };
  });

  app.put<{ Body: { ghost?: boolean; taste?: boolean; ads?: boolean } }>('/v1/privacy', {
    schema: { body: body([], { ghost: { type: 'boolean' }, taste: { type: 'boolean' }, ads: { type: 'boolean' } }) },
  }, async (req) => {
    const b = req.body, ads = gpc(req) ? false : (b.ads ?? null);
    return asUser(pool, await me(req), async (c) => {
      await c.query('SELECT app.set_privacy($1,$2,$3)', [b.ghost ?? null, b.taste ?? null, ads]);
      const u = await self(c);
      return { ghost: u.ghost_mode, taste: u.taste_consent, ads: u.ads_consent };
    });
  });

  app.post<{ Body: { url: string; title: string } }>('/v1/capture', {
    schema: { body: body(['url', 'title'], { url: { type: 'string', maxLength: 2000 }, title: { type: 'string', maxLength: 500 } }) },
  }, async (req, rep) => {
    const u = await me(req);
    const g = guardCapture(req.body);
    if (!g.allowed) return rep.code(422).send({ error: 'BLOCKED', reason: g.reason });
    return asUser(pool, u, async (c) => {
      const user = await self(c);
      if (user.ghost_mode) throw new HttpError(409, 'GHOST_MODE');
      if (!user.taste_consent) throw new HttpError(403, 'CONSENT_NEEDED');
      const entity = (await c.query('SELECT app.upsert_entity($1,$2,$3) id', [g.domain, g.slug, g.canonicalUrl])).rows[0].id;
      await c.query('INSERT INTO app.user_anomaly_baselines VALUES ($1,$2,0,0,0,0,0) ON CONFLICT DO NOTHING', [u, g.domain]);
      const row = (await c.query('SELECT * FROM app.user_anomaly_baselines WHERE domain=$1 FOR UPDATE', [g.domain])).rows[0];
      await c.query("INSERT INTO app.captures (user_id, entity_id, proof, title, intensity) VALUES ($1,$2,'LOGGED',$3,1)", [u, entity, g.title]);
      const n = Number((await c.query(
        'SELECT count(*) n FROM app.captures WHERE entity_id=$1 AND (captured_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date', [entity, user.zone])).rows[0].n);
      const base = row ? { ewmaMean: row.ewma_mean, ewmaVariance: row.ewma_variance, cusumPos: row.cusum_pos, cusumNeg: row.cusum_neg, sampleCount: row.sample_count } : EMPTY_BASELINE;
      const r = evaluateBehavioralAnomaly(base, n), s = r.nextState;
      await c.query('UPDATE app.user_anomaly_baselines SET ewma_mean=$2, ewma_variance=$3, cusum_pos=$4, cusum_neg=$5, sample_count=$6 WHERE domain=$1',
        [g.domain, s.ewmaMean, s.ewmaVariance, s.cusumPos, s.cusumNeg, s.sampleCount]);
      if (r.anomalyType !== 'NONE') await c.query("SELECT app.create_draft($1,$2,$3,'LOGGED',$4,$5)",
        [entity, r.anomalyType, r.anomalyScore, g.title, { sharesToday: n, usual: base.ewmaMean, z: r.zScore, proof: 'Shared by hand; plays are not verified.' }]);
      return { saved: true };
    });
  });

  const gate = (zone: string) => { if (localHour(zone, now()) < 21) throw new HttpError(409, 'OPENS_AT_9PM'); };
  app.get('/v1/drafts', async (req) => asUser(pool, await me(req), async (c) => {
    const u = await self(c);
    await c.query('SELECT app.purge_expired_drafts()');
    if (u.ghost_mode || localHour(u.zone, now()) < 21) return { open: false, drafts: [] };
    const r = await c.query(`SELECT d.draft_id, d.anomaly_type, d.proof, d.explanation, d.title, e.domain, e.canonical_url
      FROM app.draft_inbox d JOIN app.cultural_entities e USING (entity_id) WHERE d.draft_day = (now() AT TIME ZONE $1)::date ORDER BY slot`, [u.zone]);
    return { open: true, drafts: r.rows };
  }));
  app.delete<{ Params: { id: number } }>('/v1/drafts/:id', { schema: { params: id } }, async (req, rep) => asUser(pool, await me(req), async (c) => {
    if (!(await c.query('DELETE FROM app.draft_inbox WHERE draft_id=$1', [req.params.id])).rowCount) throw new HttpError(404, 'DRAFT_NOT_FOUND');
    rep.code(204);
  }));
  app.post<{ Params: { id: number }; Body: { take?: string; theme: string } }>('/v1/drafts/:id/publish', {
    schema: { params: id, body: body(['theme'], { take: { type: 'string', maxLength: 180 }, theme: { enum: ['rings', 'stub', 'type'] } }) },
  }, async (req) => asUser(pool, await me(req), async (c) => {
    gate((await self(c)).zone);
    const r = await c.query('SELECT app.publish_draft($1,$2,$3) id', [req.params.id, req.body.take?.trim() || null, req.body.theme]);
    return { cardId: Number(r.rows[0].id) };
  }));
  app.get('/v1/feed', async (req) => asUser(pool, await me(req), async (c) => {
    const r = await c.query(`SELECT p.*, p.publish_day::text AS day, e.canonical_url FROM app.published_cards p JOIN app.cultural_entities e USING (entity_id)
      WHERE p.created_at > now() - interval '72 hours'`);
    const cards = new Map(r.rows.map((x) => [Number(x.card_id), x]));
    const input: FriendCard[] = r.rows.map((x) => ({ cardId: Number(x.card_id), userId: Number(x.user_id), entityId: Number(x.entity_id), localDay: x.day, anomalyScore: x.anomaly_score, createdAtMs: x.created_at.getTime() }));
    return { items: buildStackedFeed(input, Math.max(now().getTime(), ...input.map((x) => x.createdAtMs))).map((i) => ({
      kind: i.kind, title: cards.get(i.cardIds[0]!)!.title, url: cards.get(i.cardIds[0]!)!.canonical_url,
      cards: i.cardIds.map((k) => { const x = cards.get(k)!; return { cardId: k, userId: Number(x.user_id), title: x.title, take: x.take, theme: x.theme, proof: x.proof, explanation: x.explanation }; }),
    })) };
  }));
  app.put<{ Params: { id: number } }>('/v1/circle/:id', { schema: { params: id } }, async (req, rep) => {
    const u = await me(req);
    if (u === req.params.id) throw new HttpError(400, 'BAD_REQUEST');
    await asUser(pool, u, (c) => c.query('INSERT INTO app.inner_circle VALUES ($1,$2) ON CONFLICT DO NOTHING', [u, req.params.id]));
    rep.code(204);
  });
  app.delete<{ Params: { id: number } }>('/v1/circle/:id', { schema: { params: id } }, async (req, rep) => {
    const u = await me(req);
    await asUser(pool, u, (c) => c.query('DELETE FROM app.inner_circle WHERE owner_id=$1 AND member_id=$2', [u, req.params.id]));
    rep.code(204);
  });
  app.get('/v1/export', async (req) => asUser(pool, await me(req), async (c) => {
    const own = async (t: string) => (await c.query(`SELECT * FROM app.${t} WHERE user_id = app.uid()`)).rows;
    return { user: await self(c), captures: await own('captures'), baselines: await own('user_anomaly_baselines'), drafts: await own('draft_inbox'), cards: await own('published_cards'),
      entities: (await c.query('SELECT * FROM app.cultural_entities e WHERE EXISTS (SELECT 1 FROM app.captures c WHERE c.entity_id=e.entity_id AND c.user_id=app.uid())')).rows };
  }));
  app.delete('/v1/me', async (req, rep) => { await asUser(pool, await me(req), (c) => c.query('SELECT app.delete_me()')); rep.code(204); });
  return app;
}
