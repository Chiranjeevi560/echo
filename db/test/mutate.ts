// Breaks one rule at a time and checks that the suite notices.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const A = 'packages/shared/src/math/anomalyCusumEwma.ts', C = 'packages/shared/src/math/collisionStacker.ts', G = 'packages/shared/src/privacy/sensitiveCategoryGuard.ts',
  Q = 'db/migrations/0001_core.sql', T = 'db/migrations/0002_identity_telemetry.sql', S = 'apps/api/src/infrastructure/http/server.ts', H = 'apps/api/src/modules/identity/auth.ts', O = 'ROUTES', R = 'apps/api/src/infrastructure/adapters/postgres/database.ts', P = 'apps/extension/src/plays.ts',
  F = 'db/migrations/0004_safety.sql', D = 'apps/api/src/domain/devAuth.ts', K = 'apps/mobile/src/capture.ts',
  N = 'db/migrations/0005_sprint1.sql', W = 'apps/api/src/infrastructure/adapters/postgres/worker.ts', MAIN = 'apps/api/src/main.ts', X = 'db/migrations/0006_clock_and_pages.sql';
const M: [string, string, string][] = [
  [A, 'Math.max(0.25, 0.25 * mean)', '1e-4'], [A, 'cusumPos: fired ? 0 : pos', 'cusumPos: pos'], [A, 's.sampleCount >= p.warmup', 'true'], [A, 'const clipped = warm ?', 'const clipped = !warm ?'],
  [C, 'age < 0 ||', ''], [C, '`${c.userId}:${c.localDay}`', '`${c.userId}`'], [C, 'if (!held || better(c, held)) daily', 'daily'],
  [G, "if (FINANCE_HOST.test(host)) return no('FINANCE');", ''], [G, 'MEDICAL_HOST.test(host) ||', ''], [G, '|| MEDICAL_PATH.test(words)', ''], [G, 'CREDENTIAL_PATH.test(words) ||', ''], [G, 'isSecretText(title) ||', ''], [G, '|| luhn(s)', ''],
  [G, ".normalize('NFKC')", ''], [G, "u.protocol !== 'https:' ||", ''], [G, '|| u.port', ''], [G, "return no('PRIVATE_HOST');", ';'], [G, 'sensitive: isSpecialCategory(text)', 'sensitive: false'], [G, '`${path}?v=${v}` : path;', '`${path}?v=${v}` : path + u.search;'],
  [Q, 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (true)'],
  [Q, 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (true)'],
  [X, 'WHERE draft_id = p_draft AND user_id = me.user_id AND', 'WHERE draft_id = p_draft AND'],
  [Q, 'i.owner_id = published_cards.user_id AND i.member_id = app.uid()', 'i.member_id = published_cards.user_id AND i.owner_id = app.uid()'],
  [X, '  INSERT INTO app.publish_days VALUES (me.user_id, today);', '  INSERT INTO app.publish_days VALUES (me.user_id, today) ON CONFLICT DO NOTHING;'],
  [X, 'IF s > 3 THEN', 'IF s > 99 THEN'], [X, 'me.ghost_mode OR NOT me.taste_consent', 'NOT me.taste_consent'], [Q, "  PERFORM pg_advisory_xact_lock(hashtextextended('echo.audit.' || p_stream, 0));", ''],
  [Q, 'AND entry_hash = app.audit_hash(prev_hash, stream, seq, actor_id, action, payload, created_at)', ''], [Q, 'NOLOGIN NOBYPASSRLS', 'NOLOGIN BYPASSRLS'],
  [T, 'u.ads_consent AND p_source', 'p_source'], [T, "AND p_source = 'APP' AND NOT e.sensitive,", 'AND NOT e.sensitive,'], [T, 'CHECK (NOT (ads_eligible AND (sensitive OR source = \'EXTENSION\')))', 'CHECK (true)'], [T, 'WHERE u.sensitive_consent OR NOT e.sensitive', ''],
  [T, 'OR u.ghost_mode OR NOT u.taste_consent THEN RETURN 0', 'THEN RETURN 0'], [T, 'least(now(), greatest', 'greatest(now(), greatest'], [T, 'ON CONFLICT DO NOTHING;\n  GET', ';\n  GET'],
  [T, '    DELETE FROM app.user_behavior_events WHERE user_id = u.user_id;\n', ''], [T, 'AND sensitive;\n  END IF;', 'AND false;\n  END IF;'], [T, 'SET ads_eligible = false WHERE', 'SET ads_eligible = ads_eligible WHERE'], [T, 'AND NOT p_gpc AND', 'AND'], [T, 'ads_consent = t AND', 'ads_consent ='],
  [T, 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (true)'],
  [T, 'i.owner_id = thread_messages.user_id AND i.member_id = app.uid()', 'i.member_id = thread_messages.user_id AND i.owner_id = app.uid()'], [T, 'AND EXISTS (SELECT 1 FROM app.published_cards p WHERE p.entity_id = thread_messages.entity_id)', ''],
  // add_to_circle is redefined in 0004, so its limits are broken there; the 0002 version no longer runs.
  [F, '>= 25 THEN', '>= 99 THEN'], [F, "PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;\n  SELECT user_id INTO m", 'SELECT user_id INTO m'], [T, 'coalesce(prev, 0) * (1', '0 * (1'], [T, 'AND kind = p_kind AND expires_at', 'AND expires_at'], [T, 'CHECK (adult)', ''], [T, "interval '300 seconds'", "interval '9000 seconds'"],
  [R, "set_config('app.current_user_id', $1, true)", "set_config('app.current_user_id', $1, false)"], [R, "await c.query('SET LOCAL ROLE echo_authenticated')", "await c.query('SET ROLE echo_authenticated')"],
  [S, "(r.kind !== 'WEB') === Boolean(bearer)", 'true'], [S, 'from ? from !== origin : Boolean(req.headers.cookie)', 'false'], [S, 'from ? from !== origin : Boolean(req.headers.cookie)', 'from ? from !== origin : false'], [S, 'cfg.stepUp && !req.session.fresh', 'false'], [S, "req.session.kind === 'EXTENSION' && !cfg.extension", 'false'], [S, "if (!req.session) throw new HttpError(401, 'SIGN_IN');", ''], [S, 'const who = req.session ?', 'const who = false ?'],
  [H, 'req.query.state !== f.state', 'false'], [H, 'claims.nonce !== f.nonce', 'false'], [H, 'audience: oauth.clientId, ', ''], [H, '|| !recent', ''], [H, 'Number(known) !== s.userId ||', ''], [H, 'code_verifier: f.verifier', "code_verifier: ''"], [H, 'if (devAuth) app.post', 'app.post'],
  [O, "if (!isOpen((await self(c)).zone, at))", 'if (false)'], [O, 'WHERE user_id = app.uid() AND domain=$1 FOR UPDATE', 'WHERE user_id = app.uid() AND domain=$1'], [O, 'q && isSecretText(q) ? undefined : q', 'q'], [O, 'q !== undefined && isSpecialCategory(q)', 'false'], [O, "if (isGpc(req)) await c.query('SELECT app.apply_gpc()');", ''], [O, 'g.sensitive && !u.sensitive_consent', 'false'], [O, "await c.query('SELECT app.refresh_draft($1,$2,$3,$4)', [entity, n, cardProof, unit]);", ''],
  [P, 'g.allowed && !g.sensitive', 'g.allowed'], [P, 'step > 0 && step < 5', 'step > 0'],
  [F, 'IF m IS NULL OR app.is_blocked(app.uid(), m) THEN', 'IF m IS NULL THEN'], [F, "DELETE FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_user) OR (owner_id = p_user AND member_id = app.uid());\n  DELETE FROM app.mutes", 'DELETE FROM app.mutes'],
  [F, 'AND (p.user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = p.user_id AND i.member_id = app.uid()))', ''], [F, 'IF target IS NULL OR target = app.uid() THEN', 'IF target IS NULL THEN'],
  [F, 'CREATE POLICY own ON app.mutes FOR SELECT TO echo_authenticated USING (muter_id = app.uid());', 'CREATE POLICY own ON app.mutes FOR SELECT TO echo_authenticated USING (true);'], [F, 'reporter_id bigint REFERENCES app.users ON DELETE SET NULL', 'reporter_id bigint REFERENCES app.users ON DELETE CASCADE'],
  [O, 'AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = p.user_id) ORDER BY', 'ORDER BY'], [O, 'AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY', 'ORDER BY'],
  [D, "if (env.NODE_ENV !== 'development') throw", "if (false) throw"], [D, "if (new URL(origin).hostname !== 'localhost') throw", 'if (false) throw'],
  [K, ".replace(/https?:\\/\\/\\S+/g, ' ')", ''], [K, "if (!/^https:\\/\\//.test(url)) return null;", ''],
  // Sprint 1 (ADR 0005): terms, recovery codes, moderation, retention jobs, export, operations.
  [N, 'IF p_terms IS NULL OR p_terms < 1 THEN', 'IF false THEN'], [N, 'WHERE user_id = app.uid() AND terms_version < p_version', 'WHERE user_id = app.uid()'],
  [N, 'IF cardinality(p_hashes) <> 10 THEN', 'IF false THEN'], [N, 'DELETE FROM app.recovery_codes WHERE user_id = app.uid();\n  INSERT', 'INSERT'],
  [N, 'WHERE x.handle = p_handle AND r.user_id = x.user_id', 'WHERE r.user_id = x.user_id'],
  [N, 'DELETE FROM app.recovery_codes r USING app.users x WHERE x.handle = p_handle AND r.user_id = x.user_id AND r.code_hash = p_hash RETURNING r.user_id INTO u;',
    'SELECT r.user_id INTO u FROM app.recovery_codes r JOIN app.users x ON r.user_id = x.user_id WHERE x.handle = p_handle AND r.code_hash = p_hash;'],
  [X, "IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;\n  IF p_limit", 'IF p_limit'],
  [N, "IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;\n  SELECT * INTO r", 'SELECT * INTO r'],
  [X, 'AND r.target_user_id IS DISTINCT FROM app.uid()', ''], [N, 'IF r.target_user_id = app.uid() THEN', 'IF false THEN'],
  [N, "IF r.kind = 'CARD' THEN DELETE FROM app.published_cards WHERE card_id = r.card_id; END IF;", ''],
  [N, "WHERE report_id = p_report AND status IN ('OPEN', 'REVIEWING') FOR UPDATE", 'WHERE report_id = p_report FOR UPDATE'], [N, "ELSIF p_action <> 'DISMISS' THEN", 'ELSIF false THEN'],
  [N, 'AND kind = r.kind AND coalesce(card_id, message_id, target_user_id) = coalesce(r.card_id, r.message_id, r.target_user_id)', 'AND report_id = p_report'],
  [N, 'FOR UPDATE SKIP LOCKED LIMIT 1', 'LIMIT 1'], [N, 'WHERE next_run <= now() ORDER BY', 'ORDER BY'],
  [N, "WHERE received_at < now() - interval '13 months' LIMIT lim", 'LIMIT lim'], [N, 'WHERE d.draft_day < (now() AT TIME ZONE u.zone)::date LIMIT lim', 'LIMIT lim'],
  [N, "FROM app.sessions WHERE expires_at < now() LIMIT lim", 'FROM app.sessions LIMIT lim'], [N, 'CASE WHEN n >= lim THEN now() ELSE now() + every END', 'now() + every'],
  [N, 'lim constant integer := 10000', 'lim constant integer := 100000'], [N, 'next_run = now() + least(', 'next_run = now() - least('],
  [N, "'blocks', (SELECT", "'blockz', (SELECT"], [N, 'WHERE r.reporter_id = me.id', 'WHERE r.target_user_id = me.id'],
  [W, "await c.query('ROLLBACK TO SAVEPOINT job');", ''], [W, "await c.query('SELECT app.job_failed($1,$2)', [name, (e as Error).message]);", ''],
  [MAIN, '  await worker?.stop();\n  await app.close();\n', ''], [MAIN, 'process.once(s, () => void shutdown(s))', 'void s'],
  [MAIN, "const worker = process.env.ECHO_WORKER === '0' ? null : startWorker(pool, app.log);", 'const worker = null as null | { stop(): Promise<void> };'],
  [S, 'if (cfg.probe || cfg.static) return;', ''], [S, 'cfg.probe || cfg.static', 'cfg.probe'], [S, 'includeSubDomains; preload', 'includeSubDomains'], [S, "path: r.url.split('?')[0]", 'path: r.url'],
  [S, 'message: e.message, stack', 'message: e.message, detail: (e as Error & { detail?: string }).detail, stack'], [S, "typeof h === 'string' && REQUEST_ID.test(h)", "typeof h === 'string'"],
  [S, "pool.query('SELECT 1').then(() => true, () => false)", 'Promise.resolve(true)'],
  [H, "{ config: { stepUp: true, rate: 'account' } }, async (req) => {\n    const codes", "{ config: { rate: 'account' } }, async (req) => {\n    const codes"],
  [H, "'/v1/auth/passkey/add/options', { config: { stepUp: true, rate: 'auth' } }", "'/v1/auth/passkey/add/options', { config: { rate: 'auth' } }"],
  [H, 'hash(normalizeCode(req.body.code))', 'hash(req.body.code)'], [H, "if (devAuth) app.post('/v1/dev/stepup'", "app.post('/v1/dev/stepup'"],
  [O, 'needsTerms: u.terms_version < TERMS_VERSION', 'needsTerms: false'], [O, "'/v1/ops/reports/:id', { config: { stepUp: true }, schema", "'/v1/ops/reports/:id', { schema"],
  [X, 'today := (app.clock() AT TIME ZONE me.zone)::date;', 'today := (now() AT TIME ZONE me.zone)::date;'], [X, 'd.explanation, app.clock())', 'd.explanation, now())'],
  [X, "SELECT coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())", 'SELECT now()'], [X, 'AND r.report_id > coalesce(p_after, 0)', ''],
  [X, 'ORDER BY r.report_id LIMIT p_limit', 'ORDER BY r.report_id'], [R, 'if (at) await c.query', 'if (!at) await c.query'],
  [O, '(app.clock() AT TIME ZONE $1)::date::text d', '(now() AT TIME ZONE $1)::date::text d'], [O, '$6,app.clock())', '$6,now())'],
  [C, 'k < after[0] || (k === after[0] && i.entityId > after[1])', 'k <= after[0]'],
];
const passes = () => spawnSync('npx', ['vitest', 'run'], { stdio: 'ignore' }).status === 0
  && spawnSync('npx', ['jest', '--ci', 'test/capture.test.ts', 'test/components.test.tsx'], { cwd: 'apps/mobile', stdio: 'ignore' }).status === 0;
// A suite that is already failing would "catch" everything.
if (!passes()) throw new Error('the unmodified code must pass first');
// MUTATE_FILTER=<regex> re-checks only matching mutations (file and text), e.g. after retargeting some.
const only = process.env.MUTATE_FILTER ? new RegExp(process.env.MUTATE_FILTER) : null;
const run = only ? M.filter(([f, from]) => only.test(`${f} ${from}`)) : M;
let survived = 0;
// O ("ROUTES") means whichever HTTP module holds the text; the routes were split into modules in Wave 2A.
const MODULES = ['identity/http', 'identity/auth', 'privacy/http', 'ingestion/http', 'feed/http', 'safety/http', 'taste-graph/http', 'ops/http'].map((m) => `apps/api/src/modules/${m}.ts`)
  .filter((m) => { try { readFileSync(m); return true; } catch { return false; } });
for (const [where, from, to] of run) {
  const f = where === O ? (MODULES.find((m) => readFileSync(m, 'utf8').includes(from)) ?? MODULES[0]!) : where;
  const src = readFileSync(f, 'utf8');
  if (!src.includes(from)) { console.log('STALE   ', f, from); survived++; continue; }
  try {
    writeFileSync(f, src.replace(from, () => to));
    if (passes()) { survived++; console.log('SURVIVED', f, '::', from.slice(0, 90)); }
  } finally { writeFileSync(f, src); }
}
console.log(`${run.length - survived}/${run.length} mutations caught${only ? ' (filtered)' : ''}`);
if (survived) process.exitCode = 1;
