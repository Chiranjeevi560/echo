// Breaks one rule at a time and checks that the suite notices.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const A = 'packages/shared/src/math/anomalyCusumEwma.ts', C = 'packages/shared/src/math/collisionStacker.ts', G = 'packages/shared/src/privacy/sensitiveCategoryGuard.ts',
  Q = 'db/migrations/0001_core.sql', S = 'apps/api/src/server.ts', R = 'apps/api/src/rlsContext.ts';
const M: [string, string, string][] = [
  [A, 'Math.max(0.25, 0.25 * mean)', '1e-4'], [A, 'cusumPos: fired ? 0 : pos', 'cusumPos: pos'], [A, 's.sampleCount >= p.warmup', 'true'], [A, 'const clipped = warm ?', 'const clipped = !warm ?'],
  [C, 'age < 0 ||', ''], [C, '`${c.userId}:${c.localDay}`', '`${c.userId}`'], [C, 'if (!held || better(c, held)) daily', 'daily'],
  [G, "if (!domain) return { allowed: false, reason: 'UNKNOWN_SOURCE' };", ''], [G, 'SENSITIVE.test(title) ||', ''], [G, ".normalize('NFKC')", ''], [G, "u.protocol !== 'https:' ||", ''], [G, '|| u.port', ''],
  [Q, 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (true)'],
  [Q, 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (true)'],
  [Q, 'WHERE draft_id = p_draft AND user_id = me.user_id AND', 'WHERE draft_id = p_draft AND'],
  [Q, 'i.owner_id = published_cards.user_id AND i.member_id = app.uid()', 'i.member_id = published_cards.user_id AND i.owner_id = app.uid()'],
  [Q, "  INSERT INTO app.publish_days VALUES (me.user_id, today);", "  INSERT INTO app.publish_days VALUES (me.user_id, today) ON CONFLICT DO NOTHING;"],
  [Q, 'IF s > 3 THEN', 'IF s > 99 THEN'], [Q, 'me.ghost_mode OR NOT me.taste_consent', 'NOT me.taste_consent'], [Q, "  PERFORM pg_advisory_xact_lock(hashtextextended('echo.audit.' || p_stream, 0));", ''],
  [Q, 'AND entry_hash = app.audit_hash(prev_hash, stream, seq, actor_id, action, payload, created_at)', ''], [Q, '    DELETE FROM app.draft_inbox WHERE user_id = app.uid();\n', ''],
  [Q, 'NOLOGIN NOBYPASSRLS', 'NOLOGIN BYPASSRLS'], [R, "set_config('app.current_user_id', $1, true)", "set_config('app.current_user_id', $1, false)"], [R, "await c.query('SET LOCAL ROLE echo_authenticated')", "await c.query('SET ROLE echo_authenticated')"],
  [S, 'gpc(req) ? false :', ''], [S, 'gate((await self(c)).zone);', ''], [S, "WHERE domain=$1 FOR UPDATE'", "WHERE domain=$1'"], [S, "if (!g.allowed) return rep.code(422)", 'if (!g.allowed) return rep.code(200)'], [S, 'if (devAuth) app.post', 'app.post'],
];
let survived = 0;
for (const [f, from, to] of M) {
  const src = readFileSync(f, 'utf8');
  if (!src.includes(from)) { console.log('STALE   ', f, from); survived++; continue; }
  try {
    writeFileSync(f, src.replace(from, () => to));
    if (spawnSync('npx', ['vitest', 'run'], { stdio: 'ignore' }).status === 0) { survived++; console.log('SURVIVED', f, '::', from.slice(0, 90)); }
  } finally { writeFileSync(f, src); }
}
console.log(`${M.length - survived}/${M.length} mutations caught`);
