// Breaks one rule at a time and checks that the suite notices.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const A = 'packages/shared/src/math/anomalyCusumEwma.ts', C = 'packages/shared/src/math/collisionStacker.ts', G = 'packages/shared/src/privacy/sensitiveCategoryGuard.ts',
  Q = 'db/migrations/0001_core.sql', T = 'db/migrations/0002_identity_telemetry.sql', S = 'apps/api/src/server.ts', H = 'apps/api/src/auth.ts', O = 'apps/api/src/routes.ts', R = 'apps/api/src/rlsContext.ts', P = 'apps/extension/src/plays.ts';
const M: [string, string, string][] = [
  [A, 'Math.max(0.25, 0.25 * mean)', '1e-4'], [A, 'cusumPos: fired ? 0 : pos', 'cusumPos: pos'], [A, 's.sampleCount >= p.warmup', 'true'], [A, 'const clipped = warm ?', 'const clipped = !warm ?'],
  [C, 'age < 0 ||', ''], [C, '`${c.userId}:${c.localDay}`', '`${c.userId}`'], [C, 'if (!held || better(c, held)) daily', 'daily'],
  [G, "if (FINANCE_HOST.test(host)) return no('FINANCE');", ''], [G, 'MEDICAL_HOST.test(host) ||', ''], [G, '|| MEDICAL_PATH.test(words)', ''], [G, 'CREDENTIAL_PATH.test(words) ||', ''], [G, 'isSecretText(title) ||', ''], [G, '|| luhn(s)', ''],
  [G, ".normalize('NFKC')", ''], [G, "u.protocol !== 'https:' ||", ''], [G, '|| u.port', ''], [G, "return no('PRIVATE_HOST');", ';'], [G, 'sensitive: isSpecialCategory(text)', 'sensitive: false'], [G, '`${path}?v=${v}` : path;', '`${path}?v=${v}` : path + u.search;'],
  [Q, 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (true)'],
  [Q, 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (true)'],
  [Q, 'WHERE draft_id = p_draft AND user_id = me.user_id AND', 'WHERE draft_id = p_draft AND'],
  [Q, 'i.owner_id = published_cards.user_id AND i.member_id = app.uid()', 'i.member_id = published_cards.user_id AND i.owner_id = app.uid()'],
  [Q, '  INSERT INTO app.publish_days VALUES (me.user_id, today);', '  INSERT INTO app.publish_days VALUES (me.user_id, today) ON CONFLICT DO NOTHING;'],
  [Q, 'IF s > 3 THEN', 'IF s > 99 THEN'], [Q, 'me.ghost_mode OR NOT me.taste_consent', 'NOT me.taste_consent'], [Q, "  PERFORM pg_advisory_xact_lock(hashtextextended('echo.audit.' || p_stream, 0));", ''],
  [Q, 'AND entry_hash = app.audit_hash(prev_hash, stream, seq, actor_id, action, payload, created_at)', ''], [Q, 'NOLOGIN NOBYPASSRLS', 'NOLOGIN BYPASSRLS'],
  [T, 'u.ads_consent AND p_source', 'p_source'], [T, "AND p_source = 'APP' AND NOT e.sensitive,", 'AND NOT e.sensitive,'], [T, 'CHECK (NOT (ads_eligible AND (sensitive OR source = \'EXTENSION\')))', 'CHECK (true)'], [T, 'WHERE u.sensitive_consent OR NOT e.sensitive', ''],
  [T, 'OR u.ghost_mode OR NOT u.taste_consent THEN RETURN 0', 'THEN RETURN 0'], [T, 'least(now(), greatest', 'greatest(now(), greatest'], [T, 'ON CONFLICT DO NOTHING;\n  GET', ';\n  GET'],
  [T, '    DELETE FROM app.user_behavior_events WHERE user_id = u.user_id;\n', ''], [T, 'AND sensitive;\n  END IF;', 'AND false;\n  END IF;'], [T, 'SET ads_eligible = false WHERE', 'SET ads_eligible = ads_eligible WHERE'], [T, 'AND NOT p_gpc AND', 'AND'], [T, 'ads_consent = t AND', 'ads_consent ='],
  [T, 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (true)'],
  [T, 'i.owner_id = thread_messages.user_id AND i.member_id = app.uid()', 'i.member_id = thread_messages.user_id AND i.owner_id = app.uid()'], [T, 'AND EXISTS (SELECT 1 FROM app.published_cards p WHERE p.entity_id = thread_messages.entity_id)', ''],
  [T, '>= 25 THEN', '>= 99 THEN'], [T, "PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;\n  SELECT user_id INTO m", 'SELECT user_id INTO m'], [T, 'coalesce(prev, 0) * (1', '0 * (1'], [T, 'AND kind = p_kind AND expires_at', 'AND expires_at'], [T, 'CHECK (adult)', ''], [T, "interval '300 seconds'", "interval '9000 seconds'"],
  [R, "set_config('app.current_user_id', $1, true)", "set_config('app.current_user_id', $1, false)"], [R, "await c.query('SET LOCAL ROLE echo_authenticated')", "await c.query('SET ROLE echo_authenticated')"],
  [S, "(r.kind === 'EXTENSION') === Boolean(bearer)", 'true'], [S, 'req.headers.origin !== origin', 'false'], [S, 'cfg.stepUp && !req.session.fresh', 'false'], [S, "req.session.kind === 'EXTENSION' && !cfg.extension", 'false'], [S, "if (!req.session) throw new HttpError(401, 'SIGN_IN');", ''], [S, 'const who = req.session ?', 'const who = false ?'],
  [H, 'req.query.state !== f.state', 'false'], [H, 'claims.nonce !== f.nonce', 'false'], [H, 'audience: oauth.clientId, ', ''], [H, '|| !recent', ''], [H, 'Number(known) !== s.userId ||', ''], [H, 'code_verifier: f.verifier', "code_verifier: ''"], [H, 'if (devAuth) app.post', 'app.post'],
  [O, "if (!isOpen((await self(c)).zone))", 'if (false)'], [O, 'WHERE domain=$1 FOR UPDATE', 'WHERE domain=$1'], [O, 'q && isSecretText(q) ? undefined : q', 'q'], [O, 'q !== undefined && isSpecialCategory(q)', 'false'], [O, "if (isGpc(req)) await c.query('SELECT app.apply_gpc()');", ''], [O, 'g.sensitive && !u.sensitive_consent', 'false'], [O, "await c.query('SELECT app.refresh_draft($1,$2,$3,$4)', [entity, n, cardProof, unit]);", ''],
  [P, 'g.allowed && !g.sensitive', 'g.allowed'], [P, 'step > 0 && step < 5', 'step > 0'],
];
const passes = () => spawnSync('npx', ['vitest', 'run'], { stdio: 'ignore' }).status === 0;
// A suite that is already failing would "catch" everything.
if (!passes()) throw new Error('the unmodified code must pass first');
let survived = 0;
for (const [f, from, to] of M) {
  const src = readFileSync(f, 'utf8');
  if (!src.includes(from)) { console.log('STALE   ', f, from); survived++; continue; }
  try {
    writeFileSync(f, src.replace(from, () => to));
    if (passes()) { survived++; console.log('SURVIVED', f, '::', from.slice(0, 90)); }
  } finally { writeFileSync(f, src); }
}
console.log(`${M.length - survived}/${M.length} mutations caught`);
if (survived) process.exitCode = 1;
