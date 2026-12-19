import type { FastifyInstance } from 'fastify';
import { evaluateBehavioralAnomaly } from '../../../../../packages/shared/src/math/anomalyCusumEwma.ts';
import { EVENT_TYPES as TYPES, WATCHED_HOSTS } from '../../../../../packages/shared/src/contracts/api.ts';
import { guardCapture, isSecretText, isSpecialCategory } from '../../../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
import { body, HttpError, session, spendDaily, typed, type Deps } from '../../infrastructure/http/context.ts';
import { idParam, int, runner, self, UUID } from '../../infrastructure/http/kit.ts';

interface Ev { event_id: string; type: string; surface: string; occurred_at: string; entity_id?: number; card_id?: number; dwell_ms?: number; scroll_pct?: number; query?: string; session_id?: string }
const family = (ua = '') => (/Firefox/.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other') + (/Mobile|Android|iPhone/.test(ua) ? ' mobile' : ' desktop');

/** Captures, the private log and behavior events. */
export function ingestionRoutes(app: FastifyInstance, { now = () => new Date(), ...deps }: Deps): void {
  const run = runner({ now, ...deps });
  app.post<{ Body: { url: string; title: string } }>('/v1/capture', {
    config: { rate: 'capture', extension: true },
    schema: { body: body(['url', 'title'], { url: { type: 'string', maxLength: 2000 }, title: { type: 'string', maxLength: 500 } }) },
  }, async (req) => {
    const g = guardCapture(req.body);
    if (!g.allowed) throw new HttpError(422, 'BLOCKED', { reason: g.reason });
    const ext = session(req).kind === 'EXTENSION', proof = ext && WATCHED_HOSTS.includes(new URL(g.canonicalUrl).hostname) ? 'VERIFIED' : 'LOGGED';
    return run(req, async (c, uid) => {
      const u = await self(c);
      if (u.ghost_mode) throw new HttpError(409, 'GHOST_MODE');
      if (!u.taste_consent) throw new HttpError(403, 'CONSENT_NEEDED');
      if (g.sensitive && !u.sensitive_consent) throw new HttpError(403, 'SENSITIVE_CONSENT_NEEDED');
      await spendDaily(c, 'captures', 1);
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
      session_id: { type: 'string', pattern: UUID }, // the client's foreground session (D05-07)
    }) } }) },
  }, async (req) => {
    const rows = req.body.events.map((e) => {
      const q = e.query === undefined ? undefined : typed(e.query, 120);
      // A day no calendar has (30 February) is read as another day by JavaScript and refused by the database (candidate 29).
      const at = new Date(e.occurred_at);
      if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 19) !== e.occurred_at.slice(0, 19)) throw new HttpError(400, 'BAD_REQUEST');
      return { ...e, query: q && isSecretText(q) ? undefined : q, sensitive: q !== undefined && isSpecialCategory(q) };
    });
    const d = String(req.headers['x-echo-device'] ?? '');
    const device = new RegExp(UUID).test(d) ? d : null;
    // Country and region only, and only from a trusted edge. The address itself is never stored.
    const h = (k: string) => (/^[\w .-]{1,28}$/.exec(String(req.headers[k] ?? ''))?.[0] ?? null);
    const region = req.viaProxy ? [h('cf-ipcountry'), h('cf-region')].filter(Boolean).join('/') || null : null;
    const s = session(req);
    return run(req, async (c) => { await spendDaily(c, 'events', rows.length); return { stored: (await c.query('SELECT app.ingest_events($1,$2,$3,$4,$5,$6) n',
      [JSON.stringify(rows), s.sessionId, s.kind === 'EXTENSION' ? 'EXTENSION' : 'APP', device, family(req.headers['user-agent']), region])).rows[0].n as number }; });
  });

}
