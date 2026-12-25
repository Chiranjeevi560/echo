// Breaks one rule at a time and checks that the suite notices.
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { guardRoot, reap, run as sh } from './reaper.ts';
import { fingerprint, REPORTS, writeReport } from '../../scripts/report.ts';
import { COSTS, costGroup, costKey, deal } from '../../scripts/mutation-shards.ts';
import { shadowedBy } from '../../scripts/mutation-targets.ts';
import { said, type Verdict } from '../../scripts/mutation-verdict.ts';
import { judgeIn, PHONE } from './judge.ts';
const A = 'packages/shared/src/math/anomalyCusumEwma.ts', C = 'packages/shared/src/math/collisionStacker.ts', G = 'packages/shared/src/privacy/sensitiveCategoryGuard.ts',
  Q = 'db/migrations/0001_core.sql', T = 'db/migrations/0002_identity_telemetry.sql', S = 'apps/api/src/infrastructure/http/server.ts', H = 'apps/api/src/modules/identity/auth.ts', O = 'ROUTES', R = 'apps/api/src/infrastructure/adapters/postgres/database.ts', P = 'apps/extension/src/plays.ts',
  F = 'db/migrations/0004_safety.sql', D = 'apps/api/src/domain/devAuth.ts', K = 'apps/mobile/src/capture.ts',
  N = 'db/migrations/0005_sprint1.sql', W = 'apps/api/src/infrastructure/adapters/postgres/worker.ts', MAIN = 'apps/api/src/main.ts', X = 'db/migrations/0006_clock_and_pages.sql',
  V = 'db/migrations/0007_platform.sql', I = 'apps/api/src/infrastructure/http/idempotency.ts', DEP = 'apps/api/src/infrastructure/http/deprecation.ts',
  FL = 'apps/api/src/domain/flags.ts', ESL = 'eslint.config.js', PL = 'apps/api/src/infrastructure/adapters/memory/pglite.ts', VS = 'packages/shared/src/math/vectorSearch.ts',
  OIDC = 'apps/api/src/infrastructure/adapters/oauth/oidc.ts',
  OB = 'apps/mobile/src/offline/outbox.ts', CI_ = 'apps/mobile/src/offline/cipher.ts', SI = 'apps/mobile/src/shareInbox.ts', SC = 'apps/mobile/src/screens.tsx',
  NO = 'apps/mobile/src/notifications.ts', AC = 'apps/mobile/app.config.ts', WS = 'apps/mobile/plugins/withShare.ts', UI = 'apps/mobile/src/ui.tsx', BIO = 'apps/mobile/src/biometric.ts', APPX = 'apps/mobile/App.tsx',
  PS = 'db/migrations/0008_push_session.sql', LDB = 'apps/mobile/src/offline/db.ts', SE = 'apps/mobile/src/session.ts',
  SSRF = 'apps/api/src/infrastructure/adapters/http/safeFetch.ts', SHM = 'scripts/mutation-shards.ts', V17 = 'db/migrations/0017_scan_findings.sql', PRX = 'apps/api/src/infrastructure/http/proxies.ts', FEEDM = 'apps/api/src/modules/feed/http.ts', TURN = 'apps/api/src/domain/turns.ts', XP = 'apps/api/src/infrastructure/adapters/push/expoPush.ts',
  CTX = 'apps/api/src/infrastructure/http/context.ts', EXO = 'apps/extension/origin.ts', MIME = 'apps/api/src/domain/mime.ts', RSN = 'apps/api/src/domain/realSender.ts', MPR = 'apps/api/src/infrastructure/adapters/mail/mailProof.ts', MIN = 'apps/api/src/application/inboundMail.ts',
  V18 = 'db/migrations/0018_worker_notes.sql', DNSK = 'apps/api/src/infrastructure/adapters/mail/dnsKeys.ts', SHK = 'apps/api/src/infrastructure/adapters/mail/sharedKeys.ts', MEMA = 'apps/api/src/infrastructure/adapters/memory/index.ts', SIN = 'apps/api/src/infrastructure/adapters/mail/storedInbox.ts', MAPI = 'apps/mobile/src/api.ts', SR = 'scripts/score-rules.ts', WSC = 'scripts/wave-score.ts', RP = 'scripts/report.ts', GS = 'e2e/global-setup.ts', CS = 'scripts/check-steps.ts', V9 = 'db/migrations/0009_deleted_sessions.sql', CWC = 'scripts/crosswalk-check.ts', MT = 'scripts/mutation-targets.ts', QR = 'scripts/quarantine.ts', PWC = 'playwright.config.ts', V10 = 'db/migrations/0010_flags_default_on.sql', V11 = 'db/migrations/0011_definer_owner.sql', ML = 'scripts/migration-lock.ts', STD = 'scripts/standards.ts', TRN = 'apps/api/src/domain/transport.ts', SEC = 'e2e/secrets.ts', SKP = 'scripts/skips.ts', SUP = 'scripts/supply-chain.ts', SG = 'scripts/security-gates.ts', V12 = 'db/migrations/0012_security_log.sql', V13 = 'db/migrations/0013_security_log_fixes.sql', V14 = 'db/migrations/0014_detection_hold_back.sql', V15 = 'db/migrations/0015_record_commit_bound.sql', V16 = 'db/migrations/0016_record_timeout_cheap.sql', CIY = '.github/workflows/ci.yml', PCH = 'scripts/hooks/pre-commit', PPH = 'scripts/hooks/pre-push', GRD = 'scripts/guards/guards.ts', RS = 'scripts/guards/ruleset.ts', RSJ = '.github/rulesets/default-branch.json', CQL = '.github/workflows/codeql.yml', DRV = '.github/workflows/dependency-review.yml', SEV = 'apps/api/src/domain/securityEvents.ts', DET = 'apps/api/src/domain/detection.ts', RES = 'apps/api/src/domain/residency.ts', KMS = 'apps/api/src/infrastructure/adapters/kms/localKms.ts', PGR = 'apps/api/src/infrastructure/adapters/pager/pagers.ts', SLOG = 'apps/api/src/infrastructure/http/securityLog.ts', POOLD = 'apps/api/src/domain/pool.ts', CK = 'apps/api/src/domain/clientKey.ts', SIG = 'scripts/secrets-ignore.ts', WRK = 'apps/api/src/infrastructure/adapters/postgres/worker.ts', ING = 'apps/api/src/modules/ingestion/http.ts',
  RAP = 'db/test/reaper.ts', JDG = 'db/test/judge.ts', MV = 'scripts/mutation-verdict.ts', MS = 'scripts/matrix-score.ts', PGT = 'db/test/pg.ts', DEMO = 'apps/api/src/domain/demo.ts', DEMOH = 'apps/api/src/modules/demo/http.ts', DSEED = 'db/demo.ts', IDH = 'apps/api/src/modules/identity/http.ts', DBAR = 'apps/mobile/src/DemoBar.tsx', FID = 'e2e/fidelity.ts',
  CT = 'packages/shared/src/contracts/api.ts', LK = 'apps/mobile/src/look.tsx', TH = 'apps/mobile/src/theme.ts', WEB = 'apps/web/src/app.ts', CSS = 'apps/web/src/app.css', SWF = 'apps/web/src/sw.ts', BLD = 'apps/web/build.ts';
/* An entry is [file, text, replacement] and, for code only a browser test can reach (the web app), a fourth item:
   the Playwright test names (a -g pattern) that must catch it. Those run in Chromium after a fresh web build. */
const M: ([string, string, string] | [string, string, string, string])[] = [
  [A, 'Math.max(0.25, 0.25 * mean)', '1e-4'], [A, 'cusumPos: fired ? 0 : pos', 'cusumPos: pos'], [A, 's.sampleCount >= p.warmup', 'true'], [A, 'const clipped = warm ?', 'const clipped = !warm ?'],
  [C, 'age < 0 ||', ''], [C, '`${c.userId}:${c.localDay}`', '`${c.userId}`'], [C, 'if (!held || better(c, held)) daily', 'daily'],
  [G, "if (FINANCE_HOST.test(host)) return no('FINANCE');", ''], [G, 'MEDICAL_HOST.test(host) ||', ''], [G, '|| MEDICAL_PATH.test(words)', ''], [G, 'CREDENTIAL_PATH.test(words) ||', ''], [G, 'isSecretText(title) ||', ''], [G, ' || luhn(asciiDigits(t))', ''],
  [G, ".normalize('NFKC')", ''], [G, "u.protocol !== 'https:' ||", ''], [G, '|| u.port', ''], [G, "return no('PRIVATE_HOST');", ';'], [G, 'sensitive: isSpecialCategory(text)', 'sensitive: false'], [G, '`${path}?v=${v}` : path;', '`${path}?v=${v}` : path + u.search;'],
  [Q, 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (true)'],
  [Q, 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (true)'],
  [X, 'WHERE draft_id = p_draft AND user_id = me.user_id AND', 'WHERE draft_id = p_draft AND'],
  [Q, 'i.owner_id = published_cards.user_id AND i.member_id = app.uid()', 'i.member_id = published_cards.user_id AND i.owner_id = app.uid()'],
  [X, '  INSERT INTO app.publish_days VALUES (me.user_id, today);', '  INSERT INTO app.publish_days VALUES (me.user_id, today) ON CONFLICT DO NOTHING;'],
  [X, 'IF s > 3 THEN', 'IF s > 99 THEN'], [X, 'me.ghost_mode OR NOT me.taste_consent', 'NOT me.taste_consent'], [Q, "  PERFORM pg_advisory_xact_lock(hashtextextended('echo.audit.' || p_stream, 0));", ''],
  [Q, 'AND entry_hash = app.audit_hash(prev_hash, stream, seq, actor_id, action, payload, created_at)', ''], [Q, 'NOLOGIN NOBYPASSRLS', 'NOLOGIN BYPASSRLS'],
  [V, 'u.ads_consent AND p_source', 'p_source'], [V, "AND p_source = 'APP' AND NOT e.sensitive,", 'AND NOT e.sensitive,'], [V, 'CHECK (NOT (ads_eligible AND (sensitive OR source = \'EXTENSION\')))', 'CHECK (true)'], [V, 'WHERE u.sensitive_consent OR NOT e.sensitive', ''],
  [V, 'OR u.ghost_mode OR NOT u.taste_consent THEN RETURN 0', 'THEN RETURN 0'], [V, 'least(now(), greatest', 'greatest(now(), greatest'], [V, 'ON CONFLICT DO NOTHING RETURNING event_id', 'RETURNING event_id'],
  [T, '    DELETE FROM app.user_behavior_events WHERE user_id = u.user_id;\n', ''], [T, 'AND sensitive;\n  END IF;', 'AND false;\n  END IF;'], [T, 'SET ads_eligible = false WHERE', 'SET ads_eligible = ads_eligible WHERE'], [T, 'AND NOT p_gpc AND', 'AND'], [T, 'ads_consent = t AND', 'ads_consent ='],
  [V, 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (user_id = app.uid())', 'CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (true)'],
  [T, 'i.owner_id = thread_messages.user_id AND i.member_id = app.uid()', 'i.member_id = thread_messages.user_id AND i.owner_id = app.uid()'], [T, 'AND EXISTS (SELECT 1 FROM app.published_cards p WHERE p.entity_id = thread_messages.entity_id)', ''],
  // add_to_circle is redefined in 0004, so its limits are broken there; the 0002 version no longer runs.
  [V17, '>= 25 THEN', '>= 99 THEN'], [V17, "  PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;\n  IF (SELECT", '  IF (SELECT'], [V17, 'coalesce(prev, 0) * (1', '0 * (1'], [T, 'AND kind = p_kind AND expires_at', 'AND expires_at'], [T, 'CHECK (adult)', ''], [T, "interval '300 seconds'", "interval '9000 seconds'"],
  [R, "set_config('app.current_user_id', $1, true)", "set_config('app.current_user_id', $1, false)"], [R, "await c.query('SET LOCAL ROLE echo_authenticated')", "await c.query('SET ROLE echo_authenticated')"],
  [S, "(r.kind !== 'WEB') === Boolean(bearer)", 'true'], [S, 'from ? from !== origin : Boolean(req.headers.cookie)', 'false'], [S, 'from ? from !== origin : Boolean(req.headers.cookie)', 'from ? from !== origin : false'], [S, 'cfg.stepUp && !req.session.fresh', 'false'], [S, "req.session.kind === 'EXTENSION' && !cfg.extension", 'false'], [S, "    if (!req.session) {\n", '    if (false) {\n'], [S, 'const who = person ?', 'const who = false as boolean && person ?'],
  [H, 'req.query.state !== f.state', 'false'], [H, 'claims.nonce !== f.nonce', 'false'], [OIDC, 'audience: c.clientId, ', ''], [H, '|| !recent', ''], [H, 'Number(known) !== s.userId ||', ''], [OIDC, 'code_verifier: verifier', "code_verifier: ''"], [H, 'if (devAuth) app.post', 'app.post'],
  [O, "if (!isOpen((await self(c)).zone, at))", 'if (false)'], [O, 'WHERE user_id = app.uid() AND domain=$1 FOR UPDATE', 'WHERE user_id = app.uid() AND domain=$1'], [O, 'q && isSecretText(q) ? undefined : q', 'q'], [O, 'q !== undefined && isSpecialCategory(q)', 'false'], [O, "if (isGpc(req)) await c.query('SELECT app.apply_gpc()');", ''], [O, 'g.sensitive && !u.sensitive_consent', 'false'], [O, "await c.query('SELECT app.refresh_draft($1,$2,$3,$4)', [entity, n, cardProof, unit]);", ''],
  [P, 'g.allowed && !g.sensitive', 'g.allowed'], [P, 'step > 0 && step < 5', 'step > 0'],
  [V17, 'IF m IS NULL OR app.is_blocked(app.uid(), m) THEN', 'IF m IS NULL THEN'], [F, "DELETE FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_user) OR (owner_id = p_user AND member_id = app.uid());\n  DELETE FROM app.mutes", 'DELETE FROM app.mutes'],
  [F, 'AND (p.user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = p.user_id AND i.member_id = app.uid()))', ''], [F, 'IF target IS NULL OR target = app.uid() THEN', 'IF target IS NULL THEN'],
  [F, 'CREATE POLICY own ON app.mutes FOR SELECT TO echo_authenticated USING (muter_id = app.uid());', 'CREATE POLICY own ON app.mutes FOR SELECT TO echo_authenticated USING (true);'], [F, 'reporter_id bigint REFERENCES app.users ON DELETE SET NULL', 'reporter_id bigint REFERENCES app.users ON DELETE CASCADE'],
  [O, 'WHERE NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = p.user_id) ORDER BY', 'ORDER BY'], [O, 'AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY', 'ORDER BY'],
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
  [V17, "WHERE received_at < now() - interval '13 months' LIMIT lim", 'LIMIT lim'], [V17, 'WHERE d.draft_day < (now() AT TIME ZONE u.zone)::date LIMIT lim', 'LIMIT lim'],
  [V17, "FROM app.sessions WHERE expires_at < now() LIMIT lim", 'FROM app.sessions LIMIT lim'], [V17, 'CASE WHEN n >= lim THEN now() ELSE now() + every END', 'now() + every'],
  [V17, 'lim constant integer := 10000', 'lim constant integer := 100000'], [V17, 'next_run = now() + least(', 'next_run = now() - least('],
  [V13, "'blocks', (SELECT", "'blockz', (SELECT"], [V13, 'WHERE r.reporter_id = me.id', 'WHERE r.target_user_id = me.id'],
  [W, "await c.query('ROLLBACK TO SAVEPOINT job');", ''], [W, "await c.query('SELECT app.job_failed($1,$2)', [name, (e as Error).message]);", ''],
  [MAIN, '  await worker?.stop();\n  await app.close();\n', ''], [MAIN, 'process.once(s, () => void shutdown(s))', 'void s'],
  [MAIN, "const worker = process.env.ECHO_WORKER === '0' ? null : startWorker(pool, app.log, 60_000, push, { pager, rota });", 'const worker = null as null | { stop(): Promise<void> };'],
  [S, 'if (cfg.probe || cfg.static) return;', ''], [S, 'cfg.probe || cfg.static', 'cfg.probe'], [S, 'includeSubDomains; preload', 'includeSubDomains'], [S, "path: r.url.split('?')[0]", 'path: r.url'],
  [S, 'message: e.message, stack', 'message: e.message, detail: (e as Error & { detail?: string }).detail, stack'], [S, "typeof h === 'string' && REQUEST_ID.test(h)", "typeof h === 'string'"],
  [S, "db.query('SELECT 1').then(() => true, () => false)", 'Promise.resolve(true)'],
  [H, "{ config: { stepUp: true, rate: 'account', idempotent: false } }, async (req) => {\n    const codes", "{ config: { rate: 'account', idempotent: false } }, async (req) => {\n    const codes"],
  [H, "'/v1/auth/passkey/add/options', { config: { stepUp: true, rate: 'auth' } }", "'/v1/auth/passkey/add/options', { config: { rate: 'auth' } }"],
  [H, 'hash(normalizeCode(req.body.code))', 'hash(req.body.code)'], [H, "if (devAuth) app.post('/v1/dev/stepup'", "app.post('/v1/dev/stepup'"],
  [O, 'needsTerms: u.terms_version < TERMS_VERSION', 'needsTerms: false'], [O, "'/v1/ops/reports/:id', { config: { stepUp: true }, schema", "'/v1/ops/reports/:id', { schema"],
  [X, 'today := (app.clock() AT TIME ZONE me.zone)::date;', 'today := (now() AT TIME ZONE me.zone)::date;'], [X, 'd.explanation, app.clock())', 'd.explanation, now())'],
  [X, "SELECT coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())", 'SELECT now()'], [X, 'AND r.report_id > coalesce(p_after, 0)', ''],
  [X, 'ORDER BY r.report_id LIMIT p_limit', 'ORDER BY r.report_id'], [R, 'if (at) await c.query', 'if (!at) await c.query'],
  [O, '(app.clock() AT TIME ZONE $1)::date::text d', '(now() AT TIME ZONE $1)::date::text d'], [O, '$6,app.clock())', '$6,now())'],
  [C, 'k < after[0] || (k === after[0] && i.entityId > after[1])', 'k <= after[0]'],
  // Wave 2A
  [V17, "interval '13 months' LIMIT lim) x\n      WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid", "interval '13 months' LIMIT lim) x\n      WHERE e.ctid = x.ctid"], [V, 'FROM e JOIN fresh USING (event_id)', 'FROM e'],
  // push_targets is redefined in 0008, so its rules are broken there; the 0007 version no longer runs.
  [V17, 'AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = i.member_id AND m.muted_id = o.user_id)', ''],
  [V, 'FOR UPDATE SKIP LOCKED LIMIT least(greatest(p_limit, 1), 500)', 'LIMIT least(greatest(p_limit, 1), 500)'],
  [V, "IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;\n  UPDATE app.feature_flags", 'UPDATE app.feature_flags'],
  [V, "PERFORM app.audit_append('FLAGS', CASE WHEN p_enabled THEN 'ENABLE' ELSE 'DISABLE' END, jsonb_build_object('flag', p_name));", ''],
  [V, "ALTER ROLE echo_api SET statement_timeout = '15s';", ''], [V, 'ALTER ROLE echo_api SET jit = off;', ''],
  [V, "EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);\n  END IF;", 'END IF;'],
  [V, 'INSERT INTO app.event_ids (user_id, event_id, received_at) SELECT user_id, event_id, received_at FROM app.user_behavior_events_v1;', ''],
  [R, "SELECT set_config('statement_timeout', $1, true)", "SELECT set_config('statement_timeout', $1, false)"], [R, "readOnly ? 'BEGIN READ ONLY' : 'BEGIN'", "'BEGIN'"],
  [R, 'opts?.readOnly && replica ? replica : primary', 'primary'],
  [I, "if (!Buffer.from(r.request_hash).equals(hash)) return { reject: 'IDEMPOTENCY_REUSED' as const };", ''], [I, 'if (r.status !== null) return { replay:', 'if (false) return { replay:'],
  [I, 'req.routeOptions.config.idempotent === false', 'false'],
  [W, "if (!r.ok && r.reason === 'INVALID_TOKEN') await c.query", 'if (false) await c.query'], [W, 'if (settled.length < messages.length) await again(', 'if (false) await again('],
  [S, "if (e.code === '57014') return fail(rep, 503, 'UNAVAILABLE');", ''], [S, 'rep.code(status).send({ error: code, message: ERRORS[code], ...extra })', 'rep.code(status).send({ error: code, ...extra })'],
  [O, 'AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = app.uid() AND m.muted_id = t.user_id) ORDER BY t.message_id LIMIT 100', 'ORDER BY t.message_id LIMIT 100'],
  [O, "if (!visible) throw new HttpError(404, 'NOT_FOUND');", ''],
  [DEP, 'if (!(n.sunsetAt.getTime() > n.deprecatedAt.getTime())) throw', 'if (false) throw'], [FL, 'r.enabled === false', 'false'],
  [VS, '    if (i === skip) continue;\n', ''], [VS, 'for (const key of [h, ...Array.from({ length: this.bits }, (_, b) => h ^ (1 << b))])', 'for (const key of [h])'],
  [ESL, 'const firewall = { group: COMMERCE,', "const firewall = { group: ['**/nothing-here'],"], [PL, "await db.exec('SET ROLE echo_api');", ''],
  // Wave 2B: continuity gate, phone offline store and outbox, share inbox, step-up, notifications, native config.
  [V17, "AND NOT EXISTS (SELECT 1 FROM app.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((i.member_id, o.user_id), (o.user_id, i.member_id)))", ''],
  [OB, 'status === 0 || status === 401', 'status === 401'], [OB, "{ 'idempotency-key': item.idem_key }", "{ 'idempotency-key': this.newKey() }"],
  [OB, '    if (item.next_at > now) break;\n', ''], [OB, 'mayHaveApplied(status) ? now : null, item.id]);\n        break;', 'mayHaveApplied(status) ? now : null, item.id]);'],
  [OB, 'if (item.reached_at !== null && now - item.reached_at > KEY_LIFETIME_MS)', 'if (item.attempts > 0 && now - item.created_at > KEY_LIFETIME_MS)'], [OB, 'this.flight ??= this.drain(send, owner)', 'this.flight = this.drain(send, owner)'],
  [OB, "if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw new Error('bad idempotency key');", ''],
  [CI_, "if (typeof v !== 'string' || !v) throw", "if (typeof v !== 'string') throw"], [CI_, '/^[0-9a-f]{64}$/', '/^[0-9a-f\'"]{62,64}$/'],
  [SI, '    try { await save(p); f.delete(); n++; } catch { /* stays for the next drain */ }', '    try { await save(p); n++; } catch { /* stays for the next drain */ } finally { f.delete(); }'],
  [SI, "const m = /^echo:\\/\\/share\\/?\\?(.*)$/.exec(link);", "const m = /share\\/?\\?(.*)$/.exec(link);"],
  [SC, "if (!(await confirmIdentity(reason))) { toast('Not confirmed. Nothing was changed.'); return; }", ''],
  [SC, "capture((m, path, body) => queue(m as 'POST', path, body, (body as { title?: string }).title), p)", 'capture(api, p)'],
  [NO, "if (!(await permitted(false))) return 'NO_PERMISSION';", "if (!(await permitted(true))) return 'NO_PERMISSION';"], [NO, 'type: Notifications.SchedulableTriggerInputTypes.DAILY, ...REMINDER_AT', 'type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 9, minute: 0'],
  [AC, '    blockedPermissions: [...RESTRICTED_ANDROID_PERMISSIONS],\n', ''], [AC, "['expo-sqlite', { useSQLCipher: true }]", "'expo-sqlite'"],
  [WS, "app.activity = (app.activity ?? []).filter((a) => a.$['android:name'] !== SHARE_ACTIVITY);", 'app.activity = app.activity ?? [];'],
  [UI, '<Text testID={testID} accessibilityLiveRegion', '<Text numberOfLines={2} testID={testID} accessibilityLiveRegion'],
  [SI, 'draining ??= drain(save)', 'draining = drain(save)'], [APPX, 'if (p) { held.current.push(p); setHeldN((n) => n + 1); }', 'if (p) void run(() => takeShare(p));'],
  [BIO, "if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return true;\n  const r", "const r"],
  // Wave 2B review fixes: a session's end wipes everything, whatever ended it (finding 1); real transactions (finding 9).
  [V17, 'JOIN app.sessions s ON s.session_id = t.session_id AND s.user_id = t.user_id AND s.expires_at > now()', 'JOIN app.sessions s ON s.session_id = t.session_id AND s.user_id = t.user_id'],
  [PS, 'session_id bigint NOT NULL REFERENCES app.sessions (session_id) ON DELETE CASCADE', 'session_id bigint NOT NULL'],
  [PS, 'WHERE session_id = p_session AND user_id = app.uid() AND expires_at > now()', 'WHERE session_id = p_session AND expires_at > now()'],
  [PS, 'WHERE session_id = p_session AND user_id = app.uid() AND expires_at > now()', 'WHERE session_id = p_session AND user_id = app.uid()'],
  [LDB, "    await q.run('DELETE FROM snapshots');\n", ''],
  [LDB, "await raw.exec('BEGIN IMMEDIATE');", ''], [LDB, "try { const v = await fn(raw); await raw.exec('COMMIT'); return v; }", 'try { const v = await fn(raw); return v; }'],
  [LDB, "chain = r.catch(() => undefined); return r;", 'return r;'], [LDB, 'WHERE owner = ? AND name = ?', 'WHERE (owner = ? OR 1) AND name = ?'],
  [LDB, 'if (v >= SCHEMA_VERSION) return;', 'if (v >= 0) return;'],
  [SE, "  await mark({ how, who, stage: 'TOKEN' });\n", ''], [SE, "  await wipeOffline({ owner: who, keepCaptures: how === 'EXPIRED' });\n", ''], [SE, '  await clearSharedFiles();\n', ''],
  [SE, '  setOwner(null); setTelemetry(false);', '  setTelemetry(false);'], [SE, "  } else forgetPushToken();", '  }'],
  [SE, 'ending ??= (async () =>', 'ending = (async () =>'],
  [APPX, "if (e instanceof ApiError && e.status === 401) await end(endingFor(e.reason)).catch(() => undefined);\n      toast", 'toast'],
  [APPX, "    } catch (e) { if (e instanceof ApiError && e.status === 401) await end(endingFor(e.reason)).catch(() => undefined); else toast(explain(e)); }", '    } catch (e) { toast(explain(e)); }'],
  [APPX, '      await finishPendingWipe();\n', ''],
  // Wave 2B review: the scorecard fails closed (findings 2 to 8, 10 to 12).
  [WSC, "add({ cat, name, value: `MISSING: ${why.get(needs) ?? `reports/${needs}`}; ${how}`, target, score: 0, gate: true, pass: false,", "add({ cat, name, value: `MISSING: ${why.get(needs) ?? `reports/${needs}`}; ${how}`, target, score: null,"],
  [WSC, "if (pwRun.filtered !== false) return refuse(", 'if (false) return refuse('], [WSC, 'n && n.prebuild !== true ?', 'false ?'],
  [WSC, 'if (pw && pwGaps.length) add(', 'if (false) add('], [WSC, 'a.re.test(t.name) && a.file.test(t.file) &&', 'a.re.test(t.name) &&'],
  [WSC, 'score: pct(ok, STEPS.length)', 'score: pct(ran.filter((x) => x.ok).length, 9)'],
  [WSC, "if (j.fingerprint !== FP) return refuse(", 'if (false) return refuse('], [WSC, "if (CI && SCOPE === 'full') {", 'if (CI) {'],
  [SR, "const crashed = f.status === 'failed' && !tests.some((t) => t.status === 'failed');", 'const crashed = false;'],
  [SR, '&& group.every((m) => m.defined === d) && total === d)', ')'], [SR, 'const full = reports.find((m) => !m.shard && m.total === m.defined);', 'const full = reports.find((m) => !m.shard);'],
  [SR, 'const sameCode = r.headSha === head ||', 'const sameCode = true ||'], [SR, 'const pass = sameCode && !finishedRed && green.length === jobs.length;', 'const pass = sameCode && !finishedRed;'],
  [SR, 'export const ATTACK = /\\b(IDOR', 'export const ATTACK = /(IDOR'], [SR, '|| GENERATED.includes(p)) continue;', "|| ['ios', 'android'].includes(e.name)) continue;"],
  [RP, "const SOURCE = ['--', '.', ':(exclude)reports'];", "const SOURCE = ['--', '.', ':(exclude)docs', ':(exclude)*.md', ':(exclude)reports'];"],
  // The feed reads by author through UNIQUE (user_id, publish_day) (plan gate, CI run 47129976674).
  [O, 'FROM (SELECT app.uid() AS author UNION SELECT i.owner_id FROM app.inner_circle i WHERE i.member_id = app.uid()) a\n      JOIN app.published_cards p ON p.user_id = a.author AND', 'FROM app.published_cards p JOIN (SELECT 1) a ON'],
  // Wave 5: multi-language secrets and special categories (E-7, D10-10, D05-04).
  [G, ' || SECRET_NEAR.test(t)', ''], [G, 'luhn(asciiDigits(t))', 'luhn(t)'], [G, ' || SPECIAL_WORD.test(t)', ''], [G, "pin(?![\\\\s_.-]?code|", "pin(?!"], [G, "['otp', PIN, PIN_CODE, 'password',", "['otp', PIN, 'password',"],
  [G, '|${NUMBER}[^\\\\p{Nd}]{0,24}(?:${SECRET_WORD.source})`', '`'],
  // Wave 5: SSRF guard (D08-13).
  [SSRF, "['169.254.0.0', 16], ", ''], [SSRF, "['fc00::', 7], ", ''], [SSRF, "['64:ff9b::', 96], ", ''],
  [SSRF, 'if (!addresses.every(isPublicAddress))', 'if (!isPublicAddress(addresses[0]!))'],
  [SSRF, 'connect(url, addresses[0]!, {', 'connect(url, isIP(host) ? host : (await resolve(host))[0]!, {'],
  [SSRF, "if (url.protocol !== 'https:' || url.username", 'if (url.username'], [SSRF, "if (!types.test(contentType)) throw new SafeFetchRefused('BAD_TYPE');", ''],
  [SSRF, "if (res.body.length > maxBytes) throw new SafeFetchRefused('TOO_LARGE');", ''],
  [GS, "if (FILTERS.test(a) || !a.startsWith('-')) return true;", 'if (FILTERS.test(a)) return true;'], [GS, '    if (VALUED.has(a)) k++;\n', ''],
  // Review of the Wave 2B fixes: complete Vitest and Jest reports (1), no environment bypass (5), no rounding up (6),
  // the scorecard's own files scanned (11).
  [WSC, '  if (gaps.length) add(', '  if (false) add('], [WSC, "if ((check.outputs ?? {})[name] !== digest(f)) return refuse(", 'if (false) return refuse('],
  [SR, 'return expected.filter((e) => !got.some((g) => g === e || g.endsWith(`/${e}`)));', 'return expected.filter((e) => !got.some((g) => g.endsWith(e)));'],
  [CS, "globSync('apps/mobile/test/**/*.test.{ts,tsx}'", "globSync('apps/mobile/test/**/*.test.ts'"],
  [SR, "(r.event === 'pull_request' && mergeOf !== undefined && r.headSha === mergeOf)", '(mergeOf !== undefined && r.headSha === mergeOf)'],
  [SR, 'const pass = sameCode && !finishedRed &&', 'const pass = sameCode &&'],
  [SR, "return tree === git('rev-parse', 'HEAD^{tree}') ? parents[1] : undefined;", 'return parents[1];'],
  [SR, 'return failing || scores.some((s) => s < 100) ? Math.min(m, 99.9) : m;', 'return m;'], [SR, 'Math.floor(10 * x + 1e-9) / 10', 'Math.round(10 * x) / 10'],
  [WSC, '? { ...m, score: Math.min(m.score, 99.9) } : m', '? m : m'],
  // Review of the Wave 2B fixes: the real connector (2), one total time limit (3), the IPv4-translated form (7).
  [SSRF, "      lookup: (_h, o, cb) => (o.all ? (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address, family }]) : cb(null, address, family)) }, (res) => {", '      }, (res) => {'],
  [SSRF, "    const deadline = setTimeout(() => req.destroy(new SafeFetchRefused('TIMEOUT')), timeoutMs);", '    const deadline = setTimeout(() => undefined, 0);'],
  [SSRF, "if (n > maxBytes) { req.destroy(new SafeFetchRefused('TOO_LARGE')); return; }", ''],
  [SSRF, 'await before(deadline, resolve(host))', 'await resolve(host)'], [SSRF, 'res = await before(deadline, connect(url,', 'res = await (async (x: ReturnType<Connect>) => x)(connect(url,'],
  [SSRF, "['::ffff:0:0:0', 96], ", ''],
  // Owner decision, 2026-12-04 (finding 4): an expired session's captures wait for the same person; the two-stage
  // marker never signs out a newer session (finding 9).
  [OB, '        out.held++; continue;\n', '        out.held++;\n'],
  [OB, '        if (status === 401) break; // signed out: refused before anything was applied; not an attempt\n', ''],
  [LDB, " AND NOT (? = 1 AND path = '/v1/capture')\", [scope.owner, scope.owner, scope.keepCaptures ? 1 : 0]", "\", [scope.owner, scope.owner]"],
  [LDB, '"DELETE FROM outbox WHERE (? IS NULL OR owner = ?) AND', '"DELETE FROM outbox WHERE (1 OR ? IS NULL OR owner = ?) AND'],
  [SE, "keepCaptures: how === 'EXPIRED'", 'keepCaptures: true'], [SE, "keepCaptures: how === 'EXPIRED'", 'keepCaptures: false'],
  [SE, 'finish(how, owner() ?? (await store.get(OWNER)))', 'finish(how, owner())'],
  [SE, "  await mark({ how, who, stage: 'DATA' });", ''], [SE, "  if (p.stage === 'TOKEN') {", '  if (true) {'],
  [SE, 'try { await wipeData(p.how, p.who); await mark(null); } catch { /* retried at the next start */ }', 'await wipeData(p.how, p.who); await mark(null);'],
  [SE, "  return { how: 'SIGN_OUT', who: null, stage: 'TOKEN' };\n  })();", "  return { how: 'EXPIRED', who: null, stage: 'TOKEN' };\n  })();"],
  [APPX, 'await rememberOwner(m.userId); ', ''], [APPX, '  if (!h.count) return null;\n', ''],
  // Owner decisions, 2026-12-04: waiting captures go after 30 days (warned in the last 2), Discard asks first, and
  // neither touches the signed-in person's own.
  [OB, 'HELD_LIMIT_MS = 30 * 86_400_000', 'HELD_LIMIT_MS = 31 * 86_400_000'], [OB, 'HELD_WARN_MS = 2 * 86_400_000', 'HELD_WARN_MS = 3 * 86_400_000'],
  [OB, '    await this.pruneHeld(first);\n', ''], [OB, '    await this.pruneHeld(except);\n', ''],
  [OB, "held_since <= ? AND (? IS NULL OR owner <> ?)', [this.now() - HELD_LIMIT_MS, except, except]", "held_since <= ?', [this.now() - HELD_LIMIT_MS]"],
  [OB, "\"DELETE FROM outbox WHERE path = '/v1/capture' AND (? IS NULL OR owner <> ?)\", [except, except]", "\"DELETE FROM outbox WHERE path = '/v1/capture'\", []"],
  [OB, "    if (first !== null) await this.db.run('UPDATE outbox SET held_since = NULL WHERE owner = ? AND held_since IS NOT NULL', [first]);\n", ''],
  [LDB, "    if (scope.keepCaptures) await q.run('UPDATE outbox SET held_since = ? WHERE owner = ? OR (? IS NULL AND held_since IS NULL)', [now, scope.owner, scope.owner]);\n", ''],
  [LDB, "if (v === 2) await q.exec('ALTER TABLE outbox ADD COLUMN held_since INTEGER');", "if (false) await q.exec('');"],
  [APPX, 'onPress={() => setConfirming(true)} />}', 'onPress={() => void discardHeldCaptures()} />}'], [APPX, '{h.endingSoon > 0 && <T', '{false && <T'],
  // Finding 8: postal PIN wordings are addresses; a bare PIN and number stays a credential.
  [G, '(?<!(?:postal|area|zip)[\\\\s-]+)pin', 'pin'], [G, '|\\\\s*(?:no\\\\.?|number)\\\\s*[:#-]?\\\\s*${POSTAL_CODE}', ''],
  [G, '|\\\\s*[:#-]?\\\\s*[1-9]\\\\p{Nd}{2}\\\\s\\\\p{Nd}{3}(?!\\\\p{Nd}))`;', ')`;'], [G, "const POSTAL_CODE = '[1-9]", "const POSTAL_CODE = '[0-9]?"],
  [G, '`पिन(?!${INDIC_CODE})`', "'पिन'"], [SR, '      else if (file.test(e.name)) n +=', "      else if (file.test(e.name) && !p.startsWith('scripts/')) n +="],
  // Final review of Wave 2B: offline tries never start the 23-hour rule (finding 1), the owner's captures stop waiting
  // all at once and an expiry restarts their clock (finding 2), clockless captures start waiting (finding 9), and the
  // postal PIN wordings are exempt only with a postal code and never beside a banking word (finding 3).
  [OB, 'if (item.reached_at !== null && now - item.reached_at > KEY_LIFETIME_MS)', 'if (item.reached_at !== null && now - item.reached_at >= KEY_LIFETIME_MS)'],
  [OB, 'mayHaveApplied(status) ? now : null, item.id]', 'now, item.id]'], [OB, 'mayHaveApplied(status) ? now : null, item.id]', 'null, item.id]'],
  [OB, 'status === 408 || status === 409 || status >= 500', 'status >= 500'], [OB, 'reached_at = coalesce(reached_at, ?)', 'reached_at = ?'],
  [OB, "WHERE held_since IS NULL AND path = '/v1/capture' AND (? IS NULL OR owner <> ?)\", [this.now(), except, except]);", "WHERE 0\", []);"],
  [OB, "WHERE held_since IS NULL AND path = '/v1/capture' AND (? IS NULL OR owner <> ?)\", [this.now(), except, except]);", "WHERE held_since IS NULL AND path = '/v1/capture'\", [this.now()]);"],
  [LDB, "WHERE owner = ? OR (? IS NULL AND held_since IS NULL)', [now, scope.owner, scope.owner]", "WHERE held_since IS NULL AND (? IS NULL OR owner = ?)', [now, scope.owner, scope.owner]"],
  [LDB, "if (v === 2 || v === 3) await q.exec('ALTER TABLE outbox ADD COLUMN reached_at INTEGER');", "if (v === 2) await q.exec('ALTER TABLE outbox ADD COLUMN reached_at INTEGER');"],
  [SC, '    for (const i of x.expired) toast(', '    for (const i of [] as typeof x.expired) toast('],
  [G, ' || BANKING_PIN(t)', ''], [G, 'BANK_WORD.test(t) && ', ''], [G, "'upi', 'atm', ", ''],
  [G, '|(?![^\\\\p{Nd}]{0,24}\\\\p{Nd}))`', ')`'], [G, '(?:कोड|কোড|కోడ్|ಕೋಡ್)${POSTAL_AFTER}`', '(?:कोड|কোড|కోడ్|ಕೋಡ್)`'],
  // Final review of Wave 2B, finding 8: a deleted account is told apart from an expired session (migration 0009).
  [V9, "CREATE TRIGGER remember_deleted_sessions BEFORE DELETE ON app.users FOR EACH ROW EXECUTE FUNCTION app.remember_deleted_sessions();", ''],
  [V9, 'WHERE s.user_id = OLD.user_id AND s.expires_at > now()', 'WHERE s.user_id = OLD.user_id'],
  [V9, "AND deleted_at > now() - interval '31 days' $$;", '$$;'], [V17, "WHERE deleted_at < now() - interval '31 days' LIMIT lim", 'WHERE false LIMIT lim'],
  [S, "throw new HttpError(401, 'SIGN_IN', gone ? { reason: gone } : {});", "throw new HttpError(401, 'SIGN_IN');"],
  [SE, "(reason === 'ACCOUNT_DELETED' ? 'DELETED' : 'EXPIRED')", "'EXPIRED'"], [SE, "keepCaptures: how === 'EXPIRED' });", "keepCaptures: how !== 'SIGN_OUT' });"],
  [APPX, 'await end(endingFor(e.reason)).catch(() => undefined); else toast', "await end('EXPIRED').catch(() => undefined); else toast"],
  // Final review of Wave 2B, findings 6 and 10: the crosswalk is checked for completeness; links are hashed, not followed.
  [CWC, "if (item && !has(`P${phase}.${item[1]}`)) errors.push", 'if (false) errors.push'], [CWC, "if (!has(`S${stage[1]}`)) errors.push", 'if (false) errors.push'],
  [CWC, " || new RegExp(`^${prefix.replace('.', '\\\\.')}[a-z]$`).test(r)", ''], [CWC, 'r === prefix || r.startsWith(`${prefix}.`)', 'r.startsWith(prefix)'],
  [SR, "proven: ids.length > 0 && ids.every(", 'proven: ids.some('], [SR, 'proven: ids.length > 0 && ', 'proven: '],
  [RP, "st.isSymbolicLink() ? `link:${readlinkSync(p)}` : ", ''],
  // Wave 2C. Handles: capitals get a message with the handle to use; nothing is rewritten for the person.
  [CT, "  if (caps) return `Use lowercase letters: ${v.toLowerCase()}`;\n", ''],
  // Review of Wave 2C, finding 3: length is checked before capitals, so the suggested handle is always accepted.
  [CT, "  if (v.length > 20) return `Use 20 characters or fewer${lower}.`;\n", "  if (v.length > 20 && !caps) return `Use 20 characters or fewer${lower}.`;\n"],
  [CT, "  if (done && v.length < 3) return v.length ?", "  if (done && v.length < 3 && !caps) return v.length ?"],
  [CT, 'Use lowercase letters: ${v.toLowerCase()}', 'Use lowercase letters: ${v}'], [CT, "!/[a-zA-Z0-9_]/.test(ch)", "!/[a-zA-Z0-9_é]/.test(ch)"],
  // Phone sheets: Close, system back and (only where allowed) the dimmed area; spring or fade.
  [UI, 'onPress={scrimCloses ? onClose : undefined}', 'onPress={onClose}'], [UI, 'animationType="none" onRequestClose={onClose}', 'animationType="none" onRequestClose={() => undefined}'],
  [UI, 'accessibilityLabel="Close" hitSlop={4} onPress={onClose}', 'accessibilityLabel="Close" hitSlop={4} onPress={() => undefined}'],
  [UI, 'const motion = reduced ? { opacity: rise }', 'const motion = false ? { opacity: rise }'],
  // Phone appearance, glass and their fallbacks.
  [LK, ' && !opts.lessGlass', ''], [LK, ' && !opts.contrast', ''], [LK, "const glass = glassKind({ os: Platform.OS, available: isLiquidGlassAvailable(), lessGlass, contrast }) === 'glass';", 'const glass = isLiquidGlassAvailable();'],
  [LK, 'void store.set(KEY, l)', "void store.set('look', l)"], [LK, "v === 'system' || v === 'light' || v === 'dark'", "typeof v === 'string'"],
  [TH, "(look === 'system' ? sys === 'dark' : look === 'dark')", "(sys === 'dark')"],
  // Phone states and the meaning of closing the sheets that must be answered.
  [SC, "const off = failed instanceof ApiError && failed.message === 'OFFLINE';", 'const off = false;'],
  [APPX, "onClose={() => void ctx.run(async () => { await ctx.signOut(); toast(", "onClose={() => void ctx.run(async () => { toast("], [APPX, 'scrimCloses={false} onClose={() => save({})}>', 'scrimCloses={false} onClose={() => undefined}>'],
  // Web app, caught only in a browser: Close and Escape, their meanings, appearance, states, glass, motion, fidelity.
  [WEB, "d.addEventListener('cancel', (e) => { e.preventDefault(); out(); });", "d.addEventListener('cancel', (e) => { e.preventDefault(); });", 'consent choices are equal'],
  [WEB, '}, (close) => save({}, close));', '}, (close) => { close(); });', 'consent choices are equal'],
  [WEB, "async (close) => { close(); await signOut();", 'async (close) => { close();', 'updated terms: closing'],
  [WEB, "if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;", "if (t === 'light') document.documentElement.dataset.theme = t;", 'appearance: System'],
  [WEB, "const off = e instanceof ApiError && e.message === 'OFFLINE';", 'const off = false;', 'designed states'],
  [WEB, "if (!$('#main')) shell(", 'if (false) shell(', 'designed states'],
  [WEB, '  pulse = false; // the pulse plays once', '  // the pulse plays once', 'glass only on the tab bar'],
  [WEB, 'icon(k), l))));', 'l))));', 'glass only on the tab bar'],
  [CSS, 'dialog[open]{animation:fade .15s}.pulse .art{animation:none}', '', 'glass only on the tab bar'],
  [CSS, '@media (prefers-reduced-transparency:reduce),(prefers-contrast:more){nav,#ghost{background:var(--surface);-webkit-backdrop-filter:none;backdrop-filter:none}}', '', 'glass only on the tab bar'],
  [CSS, ':root[data-theme=dark]{', ':root[data-theme=darker]{', 'appearance: System'],
  [CSS, '.deck{position:relative;height:400px;', '.deck{position:relative;height:350px;', 'matches the prototype in light'],
  [CSS, 'padding-top:max(16px,env(safe-area-inset-top));padding-bottom:8px}', 'padding-top:max(12px,env(safe-area-inset-top));padding-bottom:8px}', 'matches the prototype in dark'],
  // Wave 2C, phone: a platform without some accessibility readers still starts (the phone web build crashed on load).
  [LK, 'ask(A.isReduceTransparencyEnabled?.bind(A))', 'A.isReduceTransparencyEnabled!()'],
  [LK, "try { return typeof read === 'function' ? read().then((v) => v === true, () => false) : Promise.resolve(false); } catch { return Promise.resolve(false); }", 'return read!().then((v) => v === true);'],
  // The pulse never plays with Reduce Motion; the floating tab bar never covers the end of a page; a failed load says so.
  [UI, 'play = pulse && !reduced', 'play = pulse'], [UI, 'useTabSpace = () => 88 + useSafeAreaInsets().bottom', 'useTabSpace = () => 88'],
  [SC, '      setFailed(e);\n', ''],
  // A denied notification permission is explained beside the switch, with a way to Settings.
  [SC, "setDenied(r === 'DENIED');", 'setDenied(false);'], [SC, 'onPress={() => void Linking.openSettings().catch(() => undefined)}', 'onPress={() => undefined}'],
  // The guard is cached with the shell; the web JavaScript is reported, and only the stylesheet and extension are capped.
  [SWF, "'/app.js', '/guard.js', ", "'/app.js', "], [BLD, "'app.css': 8, 'content.js': 5 };", "'app.css': 8 };"], [BLD, 'if (over.length) throw', 'if (false) throw'],
  // Phone fidelity, caught in the phone's web build: the ring geometry, the deck and the tab bar.
  [UI, 'r = (i + 1) * step + (w % 2) / 2 + w / 2;', 'r = (i + 1) * step;', 'phone:phone matches the prototype in light'],
  // Review of Wave 5A slices 1 to 3, M1 and M2: whole-pixel rings, the deck's peeking cards and whole-pixel type.
  [UI, 'r = (i + 1) * step + (w % 2) / 2 + w / 2;', 'r = (i + 1) * step + w / 2;', 'phone:phone: every screen and sheet matches the prototype in light'],
  [SC, 'transform: [{ translateY: 12 * i }, { scale: 1 - 0.04 * i }]', 'transform: [{ translateY: 12 }, { scale: 0.96 }]', 'phone:phone: every screen and sheet matches the prototype in light'],
  [SC, "<Card c={d} style={{ flex: 1 }} /></View>)}", '<Card c={d} /></View>)}', 'phone:phone: every screen and sheet matches the prototype in light'],
  [WEB, 'r: (i + 1) * step + (k > 8 ? 0.5 : 0), fill:', 'r: (i + 1) * step, fill:', 'every screen and sheet matches the prototype in light'],
  [WEB, 'r: (k + 1) * 22 + 0.5, fill:', 'r: (k + 1) * 22, fill:', 'every screen and sheet matches the prototype in light'],
  // The second card behind the top draft sits deeper than the first, as in the prototype (web deck, 1.12% to 0.04%).
  [CSS, '.deck .u2{transform:translateY(24px) scale(.92)}', '.deck .u2{transform:translateY(12px) scale(.96)}', 'every screen and sheet matches the prototype in light'],
  [CSS, 'h1{font-size:1.75rem;line-height:31px;', 'h1{font-size:1.75rem;line-height:1.1;', 'every screen and sheet matches the prototype in light'],
  [UI, "const CARD_RINGS: RingsAt = { dx: -50, dy: -40, from: 'right' };", "const CARD_RINGS: RingsAt = { dx: -20, dy: -40, from: 'right' };", 'phone:phone matches the prototype in dark'],
  [SC, '<View testID="deck" style={{ height: 400 }}>', '<View testID="deck" style={{ height: 350 }}>', 'phone:phone matches the prototype in light'],
  // Slice 3 (D03-15): each fix that brought a screen or sheet to the prototype is held by the fidelity test.
  [UI, '[[90, 130], [260, 130], [175, 60], [175, 210]]', '[[60, 130], [290, 130], [175, 60], [175, 210]]', 'phone:phone: every screen and sheet matches the prototype in light'],
  [APPX, "<TabIcon name=\"ghost\" color={t.fg} size={18} />", "<TabIcon name=\"ghost\" color={t.fg} />", 'phone:phone: every screen and sheet matches the prototype in light'],
  [APPX, "ghostLine: { borderRadius: 22, borderWidth: 1.5 },", "ghostLine: { borderRadius: 22, borderWidth: 0 },", 'phone:phone: every screen and sheet matches the prototype in light'],
  [SC, 'minHeight: n ? 47.5 : 46.5', 'minHeight: n ? 52 : 46.5', 'phone:phone: every screen and sheet matches the prototype in light'],
  [WEB, "s.setAttribute('preserveAspectRatio', 'xMaxYMid slice');", "s.setAttribute('preserveAspectRatio', 'xMidYMid meet');", 'every screen and sheet matches the prototype in light'],
  [WEB, 'const COLLIDE_AT = [[90, 130], [260, 130], [175, 60], [175, 210]] as const;', 'const COLLIDE_AT = [[60, 130], [290, 130], [175, 60], [175, 210]] as const;', 'every screen and sheet matches the prototype in light'],
  [CSS, '.post .card.collide{min-height:340px}', '.post .card.collide{min-height:300px}', 'every screen and sheet matches the prototype in light'],
  [CSS, '.list.log li{padding-block:1px;min-height:46.5px}', '.list.log li{padding-block:1px;min-height:52px}', 'every screen and sheet matches the prototype in light'],
  [APPX, "paddingTop: 6, paddingBottom: 6 }}>", "paddingTop: 6 }}>", 'phone:phone matches the prototype in dark'],
  // A mutation of a function body that a later migration re-creates is reported stale (close-out CI run 47223270647).
  [MT, "found = open >= 0 && close > at ? m[1]! : null;", 'found = m[1]!;'], [MT, 'if (m.index! > at) break;', ''],
  [MT, "f.endsWith('.sql') && f > name)", "f.endsWith('.sql'))"], [MT, "FUNCTION ${fn.replace('.', '\\\\.')}\\\\s*\\\\(`", "FUNCTION ${fn.replace('.', '\\\\.')}`"],  // Browser-test quarantine (ADR 0016): expiry, the bug link, unregistered tags, the crash count and "remove quarantine".
  // Review of Wave 2C, finding 11: the known crash must happen in the named frame, and a rising crash rate warns.
  [QR, ' && stack.includes(e.knownStack)) s.crashed++', ') s.crashed++'], [QR, 'if (s.runs && rate(s) > e.knownCrashRate) lines.push', 'if (false) lines.push'],
  [QR, 'rate(s) > e.knownCrashRate) lines.push', 'rate(s) >= e.knownCrashRate) lines.push'], [QR, "if (!e.knownStack?.trim()) errors.push", 'if (false) errors.push'],
  [QR, "e.knownCrashRate > 0 && e.knownCrashRate <= 1", 'e.knownCrashRate <= 1'], [QR, "e.knownCrashRate > 0 && e.knownCrashRate <= 1", 'e.knownCrashRate > 0'],
  [QR, 'if (now >= expires) errors.push', 'if (now > expires) errors.push'], [QR, 'if (expires - since > MAX_DAYS * 86_400_000) errors.push', 'if (false) errors.push'],
  [QR, "else if (!(read(bug[1]!) ?? '').includes(`id=\"${bug[2]}\"`)) errors.push", 'else if (false) errors.push'], [QR, 'if (!tags.has(used)) errors.push', 'if (false) errors.push'],
  [QR, "if (r.status === 'failed' && msg.includes(e.knownError) && stack.includes(e.knownStack)) s.crashed++;", "if (r.status !== 'passed') s.crashed++;"], [QR, 'if (s.runs === 0) { fail = true;', 'if (s.runs === 0) {'],
  [QR, 's.passed === s.runs && s.versions.some((v) => newer(v, e.browserVersion))', 's.passed === s.runs'], [QR, 's.runs >= CLEAN_RUNS && ', ''],
  [QR, "&& l.includes(` ${t}`))) errors.push", ')) errors.push'], [QR, "if (!ENGINES.includes(e.engine) || !t.startsWith(`@quarantine-${e.engine}-`)) errors.push", 'if (false) errors.push'],
  [PWC, ", grep: /@all/, grepInvert: out('firefox') }", ', grep: /@all/ }'], [PWC, ", grepInvert: out('chromium') }", ", grepInvert: /@quarantine-/ }"],
  [SR, ' && !nonBlocking.includes(t)', ''], [SR, "t === 'quarantine' && /^ {4}continue-on-error", '/^ {4}continue-on-error'], [SR, '/^ {4}continue-on-error: true\\s*$/m', '/continue-on-error/'],
  [CS, "  ['quarantine', 'node scripts/quarantine.ts --check'],\n", ''],
  // ADR 0015: flags default on, and a flag never stands in for consent. The last six make one consent check give way
  // when any flag is on; "flags on never bypass consent" (apps/api/test/api.test.ts) must catch each.
  // Review of Wave 2C, finding 5: a card refresh replaces only the crosswalk section, and refuses anything else.
  [SR, 'if (a < 0 || b < a) throw', 'if (a < 0) throw'], [SR, "return card.slice(0, a) + section.join('\\n') + '\\n' + card.slice(b);", "return section.join('\\n') + '\\n' + card.slice(b);"],
  [V10, 'ALTER COLUMN enabled SET DEFAULT true', 'ALTER COLUMN enabled SET DEFAULT false'], [V10, 'UPDATE app.feature_flags SET enabled = true, updated_at = now() WHERE name = f;', ''],
  // Review of Wave 2C, finding 2: a moderator's off stays off, even after the moderator's erasure, and every flip is audited.
  [V10, "WHERE NOT EXISTS (SELECT 1 FROM app.audit_chain a WHERE a.stream = 'FLAGS' AND a.payload->>'flag' = x.name)", ''],
  [V10, "WHERE NOT EXISTS (SELECT 1 FROM app.audit_chain a WHERE a.stream = 'FLAGS' AND a.payload->>'flag' = x.name)", 'WHERE x.updated_by IS NULL'],
  // ADR 0025: an edited, unlocked or missing migration is refused.
  [ML, 'else if (lock[f] !== h)', 'else if (false)'], [ML, "if (!(f in lock)) errors.push", 'if (false) errors.push'], [ML, 'if (!(f in files)) errors.push', 'if (false) errors.push'],
  // L8: without its stream filter the flags check reads the whole audit chain (plans.test.ts, migration 0010).
  [V10, "a.stream = 'FLAGS' AND a.payload->>'flag' = x.name", "a.payload->>'flag' = x.name"],
  [V10, "PERFORM app.audit_append('FLAGS', 'ENABLE', jsonb_build_object('flag', f, 'by', 'migration 0010_flags_default_on'));", 'NULL;'],
  [FL, '[f, !off.has(f)]', '[f, rows.some((r) => r.name === f && r.enabled === true)]'],
  [ING, 'if (u.ghost_mode) throw', "if (u.ghost_mode && !(await c.query('SELECT 1 FROM app.flags() WHERE enabled')).rowCount) throw"],
  [ING, 'if (!u.taste_consent) throw', "if (!u.taste_consent && !(await c.query('SELECT 1 FROM app.flags() WHERE enabled')).rowCount) throw"],
  [ING, 'if (g.sensitive && !u.sensitive_consent) throw', "if (g.sensitive && !u.sensitive_consent && !(await c.query('SELECT 1 FROM app.flags() WHERE enabled')).rowCount) throw"],
  [V, "u.ads_consent AND p_source = 'APP'", "(u.ads_consent OR EXISTS (SELECT 1 FROM app.flags() f WHERE f.enabled)) AND p_source = 'APP'"],
  [V, 'WHERE u.sensitive_consent OR NOT e.sensitive', 'WHERE u.sensitive_consent OR NOT e.sensitive OR EXISTS (SELECT 1 FROM app.flags() f WHERE f.enabled)'],
  [T, 'partner_consent = t AND NOT p_gpc AND', 'partner_consent = t AND (NOT p_gpc OR EXISTS (SELECT 1 FROM app.flags() f WHERE f.enabled)) AND'],
  // Wave 5A, first backlog item: the runner leaves no test server, child or folder behind, however it ends.
  [RAP, "if (existsSync(join(dir, 'postmaster.pid')) && stopServer(dir)) stopped++;", 'if (false) stopped++;'], [RAP, 'if (e.isDirectory()) stopAll(join(dir, e.name));', 'if (e.isDirectory()) continue;'], [RAP, 'const r = reap(inner, seen);', 'const r = { stopped: 0 };'], [RAP, 'if (!cmd.includes(data)) return false;', ''],
  [RAP, 'try { killChildren(); restoreMutant(root); cleanup(); }', 'try { restoreMutant(root); cleanup(); }'], [RAP, 'try { killChildren(); restoreMutant(root); cleanup(); }', 'try { killChildren(); cleanup(); }'],
  // A hard kill (review of Wave 5A slices 1 to 3, M4): the journal, the sweep at start-up and what it may touch.
  [RAP, "  writeWhole(join(root, JOURNAL), JSON.stringify({ file: resolve(file), original, mutant } satisfies Journal));\n", ''],
  [RAP, 'if (now === j.mutant) { writeFileSync(j.file, j.original); result = ', 'if (now === j.mutant) { result = '],
  [RAP, 'if (now === j.mutant) {', 'if (true) {'],
  [RAP, 'if (!owner || same(owner) || linked.has(root)) continue;', 'if (!owner || linked.has(root)) continue;'],
  [RAP, 'if (!owner || same(owner) || linked.has(root)) continue;', 'if (!owner || same(owner)) continue;'],
  [RAP, 'const same = (p: { pid: number; started: string }) => alive(p.pid) && startedAt(p.pid) === p.started;', 'const same = (p: { pid: number; started: string }) => alive(p.pid);'],
  [RAP, '    stopKids(root);\n', ''], [RAP, 'if (!alive(k.pid) || same(k)) stopGroup(k.pid);', 'stopGroup(k.pid);'], [RAP, 'stopKids(inner);', ''], [RAP, 'if (c.pid) stopGroup(c.pid);', ''], [RAP, "['SIGKILL', 100]] as const", '] as const'],
  [RAP, '  sweepStale();\n  const root = newRoot();', '  const root = newRoot();'],
  [RAP, 'if (RECORDS.has(e) || ', 'if ('],
  [RAP, "    if (restoreMutant(root) === 'edited') throw new Error(`${file} was edited during the run; its original is journalled in ${root}`);\n", ''],
  [RAP, "if (restoreMutant(root) === 'edited') throw", "if (restoreMutant(root) === 'none') throw"],
  // The fidelity tests' one font must really be in use (review of Wave 5A slices 1 to 3, M3).
  [FID, "try { await document.fonts.load('16px EchoFidelity'); } catch { return 'the font file did not load'; }", "await document.fonts.load('16px EchoFidelity');", 'the fidelity font check fails when the test font is missing or broken'],
  [FID, "if (width('16px EchoFidelity') === width('16px EchoFidelityAbsent')) return", 'if (false) return', 'the fidelity font check fails when the test font is missing or broken'],
  [FID, 'if (why) throw new Error', 'if (false) throw new Error', 'the fidelity font check fails when the test font is missing or broken'],
  [FID, "`@font-face{font-family:EchoFidelity;src:url(data:font/ttf;base64,${FONT}) format('truetype')}*,", '`*,', 'the fidelity font check fails when the test font is missing or broken'],
  [RAP, "    if (c.pid) { children.add(c.pid); childStarts.set(c.pid, startedAt(c.pid)); recordChildren(); }", "    if (c.pid) { children.add(c.pid); childStarts.set(c.pid, startedAt(c.pid)); }"],
  [RAP, "process.once('exit', finish);", ''], [RAP, 'process.once(s, () => process.exit(128 + n));', ''],
  [PGT, "mkdtempSync(join(pgRoot(), 'echopg-'))", "mkdtempSync(join(process.env.TMPDIR ?? '/tmp', 'echopg-'))"],
  // Local demo mode (Wave 5A): local only, refused in production, labelled on every screen it fills.
  [DEMO, "if (env.ECHO_DEMO !== '1') return false;", "if (env.ECHO_DEMO !== '1') return true;"], [DEMO, "if (env.NODE_ENV === 'production' || !devAuth) throw", "if (env.NODE_ENV === 'production') throw"],
  [DEMO, "if (env.NODE_ENV === 'production' || !devAuth) throw", 'if (!devAuth) throw'], [MAIN, 'const demo = demoDecision(process.env, devAuth) ?', 'const demo = process.env.ECHO_DEMO ?'],
  [DEMO, "at === 'at' ? 21 : 20, at === 'at' ? 5 : 30", "21, 5"], [DEMO, 'const offset = Date.UTC(q.year!, q.month! - 1, q.day!, q.hour!, q.minute!, q.second!) - guess;', 'const offset = 0;'],
  // L5 and L6: reserved sample handles, a failed seed forgotten and cleaned up, the past held for the seed only.
  [H, 'if (demo?.seed.handles.includes(req.body.handle)) throw', 'if (false) throw'], [DSEED, 'world = null; await w.discard(); throw e;', 'throw e;'],
  [DSEED, 'world = null; await w.discard(); throw e;', 'world = null; throw e;'], [DSEED, 'for (const h of FRIENDS) f[h] = await w.signUp(h);', 'await Promise.all(FRIENDS.map(async (h) => { f[h] = await w.signUp(h); }));'],
  [DEMOH, "      await deps.db.asUser(userId, new Date(), (c) => c.query('SELECT app.delete_me()'));\n      const why", '      const why'],
  [DEMOH, "if ((await deps.db.query('SELECT app.handle_taken($1) t', [handle])).rows[0].t) throw", 'if (false) throw'],
  [DEMO, 'return held.run({ base: atLocal(DEMO_ZONE, live(), hh, mm, day), since: real() }, fn);', 'return fn();'], [DEMO, 'atLocal(DEMO_ZONE, live(), hh, mm, day)', 'atLocal(DEMO_ZONE, real(), hh, mm, day)'],
  [RAP, " && !state!.startsWith('Z')", ''],
  [DEMOH, '  if (!demo) return;\n  app.put', '  app.put'], [IDH, "...(deps.demo ? { demo: { at: deps.demo.clock.at } } : {})", "demo: { at: 'at' }"],
  [WEB, "  if (!d) return null;\n  return h('div'", "  return null;\n  return h('div'", 'local demo mode'], [WEB, "h('strong', { role: 'status' }, DEMO_LABEL)", "h('strong', { role: 'status' }, '')", 'local demo mode'],
  [APPX, '{ctx.me.demo && <DemoBar', '{false && <DemoBar'],
  // L7: every sheet on the demo server says "Demo data", and only there.
  [UI, '{demo && <Text testID="sheet-demo"', '{false && <Text testID="sheet-demo"'], [APPX, '<DemoCtx.Provider value={Boolean(ctx.me.demo)}>', '<DemoCtx.Provider value={false}>'],
  [WEB, "...(me?.demo ? [h('p', { class: 'demo-tag' }, DEMO_LABEL)] : [])", '...([] as HTMLElement[])', 'local demo mode'],
  [WEB, "...(me?.demo ? [h('p', { class: 'demo-tag' }, DEMO_LABEL)] : [])", "...[h('p', { class: 'demo-tag' }, DEMO_LABEL)]", 'every screen and sheet matches the prototype in light'], [DBAR, '{DEMO_LABEL}</Text>', '</Text>'], [DBAR, "onChange(k); })}", "})}"],
  // Wave 5A slice 2. CodeQL js/missing-rate-limiting: a sign-in route that loses rate:'auth' stops answering 429.
  [H, "app.post<{ Body: unknown }>('/v1/auth/stepup/passkey', { config: { rate: 'auth' } }", "app.post<{ Body: unknown }>('/v1/auth/stepup/passkey', { config: {} }"],
  [H, "const pub = { public: true, rate: 'auth' as const };", 'const pub = { public: true };'],
  // CodeQL js/incomplete-sanitization: a table cell that escapes pipes but not backslashes.
  [SR, ".replace(/\\\\/g, '\\\\\\\\').replace(/\\|/g", '.replace(/\\|/g'],
  // SW-01: definer functions run as echo_definer, which is no superuser, cannot log in, and no request role can become.
  [V11, "    EXECUTE format('ALTER FUNCTION %s OWNER TO echo_definer', r.f);\n", ''],
  [V11, 'CREATE ROLE echo_definer NOLOGIN NOSUPERUSER', 'CREATE ROLE echo_definer NOLOGIN SUPERUSER'],
  [V11, 'GRANT echo_definer TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;', 'GRANT echo_definer TO CURRENT_USER WITH INHERIT FALSE, SET TRUE; GRANT echo_definer TO echo_api;'],
  [V11, "    EXECUTE format('CREATE POLICY definer ON app.%I TO echo_definer USING (true) WITH CHECK (true)', r.relname);\n", ''],
  // D11-23, D11-24: the standards register is re-verified from the kept file and every row is mapped.
  [STD, 'if (sha(raw) !== meta.sha256) return', 'if (false) return'], [STD, 'if (rows.length !== meta.rows) return', 'if (false) return'],
  [STD, 't.id !== r.id || t.level !== r.level || t.text !== r.text', 't.id !== r.id'], [STD, "!CONTROL.test(x) || !controls.has(x)", '!CONTROL.test(x)'],
  [STD, "length >= 20 ? null : 'an exception", "length >= 0 ? null : 'an exception"], [STD, "  if (!m) return 'unmapped", "  if (false) return 'unmapped"],
  [STD, `if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }`, `if (false) { cell += '"'; i++; }`],
  [STD, 'if (table.length !== rows.length) errors.push', 'if (false) errors.push'],
  // D11-20, the seven doors.
  [S, 'if (cfg.public || req.routeOptions.url === undefined) return;', 'if (cfg.public) return;'],
  [TRN, "u.protocol === 'http:' && LOOPBACK.has(u.hostname)", "u.protocol === 'http:'"], [MAIN, 'originDecision(origin);\n', ''],
  [S, "if (req.viaProxy && !cfg.probe && req.headers['x-forwarded-proto'] === 'http') {", 'if (false) {'],
  [TRN, "method === 'GET' || method === 'HEAD' ? { redirect: `${origin}${url}` } : { refuse: true }", '{ redirect: `${origin}${url}` }'],
  [SEC, "['database URL with a password', /\\bpostgres(ql)?:\\/\\/", "['database URL with a password', /\\bpostgresXX:\\/\\/"],
  [SEC, 'for (const [name, re] of SECRET_PATTERNS) if (re.test(text))', 'for (const [name, re] of SECRET_PATTERNS.slice(1)) if (re.test(text))'],
  [WEB, "const $ = (s: string) => document.querySelector<HTMLElement>(s);", "const $ = (s: string) => document.querySelector<HTMLElement>(s);\nconsole.info('postgresql://echo:hunter2@db.internal/echo');", 'door 2'],
  [APPX, 'const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);', "const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);\nconsole.info('postgresql://echo:hunter2@db.internal/echo');", 'phone: the seven doors, door 2'],
  // D11-22: every skip has a written reason, and nothing retries. D11-14, D11-21: licences and install scripts.
  [SKP, "const REASON = /^\\s*(['\"`])(.{10,}?)\\1\\s*\\)/s;", "const REASON = /^\\s*(['\"`])(.{0,}?)\\1\\s*\\)/s;"],
  [SKP, "(only|todo|fixme)", "(todo|fixme)"],
  [SKP, ".filter((m) => m[2]!.trim() !== '0')", ".filter((m) => m[2]!.trim() === 'never')"], [SKP, "  if (/\\bjest\\.retryTimes\\s*\\(/.test(src)) errors.push", "  if (false) errors.push"],
  // Slice 6 review, S6-L4: each required check is posted by exactly one job, matrix names expanded; an unreadable name is refused.
  [SUP, 'if (at.length !== 1) errors.push(', 'if (at.length > 1) errors.push('], [SUP, 'if (at.length !== 1) errors.push(', 'if (false) errors.push('],
  [SUP, "if (n === null) { errors.push(`${f}: a job's name", "if (n === null) { continue; errors.push(`${f}: a job's name"],
  [SUP, 'if (!values.length || (listed', 'if ((listed'],
  // Slice 6 recheck 2, S6R2-L2: read by a YAML parser; a file, a job or a name it cannot read is refused, not skipped.
  [SUP, "if (!isMap(doc) || !isMap(doc.jobs)) throw new Error('jobs is not a map');", 'if (!isMap(doc) || !isMap(doc.jobs)) return [];'],
  [SUP, 'if (!isMap(job)) return [null];', 'if (!isMap(job)) return [];'], [SUP, "if (typeof name !== 'string') return [null];", "if (typeof name !== 'string') return [String(name)];"],
  [SUP, 'if (!t || !isMap(matrix)) return [null];', 'if (!t || !isMap(matrix)) return [unread(name)];'],
  [SUP, 'errors.push(`${f}: not a workflow this check can read', 'void (`${f}: not a workflow this check can read'],
  [SUP, 'v = v && r;', 'v = v || r;'], [SUP, 'return v && i === tokens.length;', 'return v;'],
  [SUP, "if (p.hasInstallScript && !(name in policy.installScripts))", 'if (false)'], [SUP, "if (!lic) errors.push", 'if (false) errors.push'],
  // D11-21: Dependabot covers both ecosystems, nothing auto-merges, every action is pinned.
  [SUP, "for (const eco of ['npm', 'github-actions'])", "for (const eco of ['npm'])"],
  [SUP, "if (/gh\\s+pr\\s+merge", "if (false && /gh\\s+pr\\s+merge"],
  [SUP, "if (!m[1]!.startsWith('./') && !/@[0-9a-f]{40}$/", "if (!m[1]!.startsWith('./') && !/@/"],
  // D11-20: the CodeQL and ZAP gates fail on high findings and never pass a scan that did not happen.
  [SG, "a.state === 'open' && (", 'true && ('], [SG, " || a.rule.severity === 'error'", ''],
  [SG, "new Set(['high', 'critical'])", "new Set(['critical'])"], [SG, 'CODEQL_CATEGORIES.every(', 'CODEQL_CATEGORIES.some('],
  [SG, 'a.commit_sha === sha && ', ''], [SG, 'if (!sites.length) return', 'if (false) return'],
  [SG, 'Number(a.riskcode) >= 3', 'Number(a.riskcode) > 3'],
  // The CodeQL gate's requests each carry a deadline; a hang, a 5xx or a refusal can never pass it (CI run 48975754238).
  [SG, ', signal: AbortSignal.timeout(Math.max(1, ms))', ''], [SG, 'if (e instanceof Refused) return [', 'if (false) return ['],
  [SG, 'if (!first && left() <= 0) return [', 'if (false) return ['], [SG, 'if (r.status >= 500) throw new Error(', 'if (false) throw new Error('],
  [SG, '  } catch (e) {\n    return [`CodeQL alerts could not be read:', '  } catch (e) {\n    return []; [`CodeQL alerts could not be read:'],
  // ADR 0019 (D13-12, D13-10, D09-19): the security log's floors, shred, purge, reader, deadlines, races and residency.
  [V17, 'greatest(s.identifying_days, 180)', 'greatest(s.identifying_days, 180) - 30'],
  [V17, 'UPDATE app.security_events e SET sealed_ip = NULL, sealed_agent = NULL', 'UPDATE app.security_events e SET sealed_ip = sealed_ip, sealed_agent = NULL'],
  [V17, 'shredded_at = clock_timestamp() WHERE day < cut AND', 'shredded_at = clock_timestamp() WHERE false AND day < cut AND'],
  [V17, 'greatest(s.row_days, 365)', 'greatest(s.row_days, 365) - 65'],
  [V12, 'CHECK (identifying_days >= 180)', 'CHECK (identifying_days >= 0)'], [V12, 'CHECK (row_days >= 365)', 'CHECK (row_days >= 0)'],
  [V12, '  CHECK (identifying_days <= row_days)', '  CHECK (true)'],
  [V12, 'GRANT EXECUTE ON FUNCTION app.security_subject() TO echo_api;', 'GRANT EXECUTE ON FUNCTION app.security_subject() TO echo_api; GRANT SELECT ON app.security_events TO echo_api;'],
  [V17, "PERFORM app.audit_append('SECURITY_LOG', 'READ', jsonb_build_object('reader', session_user::text, 'ticket', t, 'from', p_from, 'to', p_to, 'reason', p_reason));", 'NULL;'],
  [V12, '\nRESET ROLE;', "\nCREATE OR REPLACE FUNCTION app.delete_me() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN PERFORM app.audit_append('ERASURE', 'DELETE_USER', '{}'); DELETE FROM app.security_events; DELETE FROM app.users WHERE user_id = app.uid(); END $$;\nRESET ROLE;"],
  [V12, 'app.hours_after(noticed_at, 6)', 'app.hours_after(noticed_at, 24)'],
  [V12, 'ON CONFLICT (day) DO NOTHING', ''],
  // 0013 re-creates app.security_record, app.security_detect_claim and app.export_me, so their planted bugs live there.
  [V16, 'IF (p_ip IS NOT NULL OR p_agent IS NOT NULL) AND p_key_day', 'IF false AND p_key_day'],
  [V14, "IF now_ - f < interval '5 minutes' THEN RETURN; END IF;", ''], [V14, 'UPDATE app.security_detection SET detected_to = t;', ''],
  [V12, 'WHERE e.subject = app.security_subject() ORDER BY', 'WHERE true ORDER BY'],
  [V13, "FROM app.security_events e WHERE e.subject = app.security_subject()))", 'FROM app.security_events e WHERE true))'],
  [V12, 'SELECT CASE WHEN app.uid() IS NOT NULL AND current_setting', 'SELECT CASE WHEN current_setting'],
  [V17, "p_to - p_from > interval '31 days'", "p_to - p_from > interval '62 days'"], [V17, "length(trim(coalesce(p_reason, ''))) < 10", "length(trim(coalesce(p_reason, ''))) < 1"],
  [V12, "+ interval '1 month') <= p_cut LOOP", "+ interval '1 month') <= p_cut + interval '1 month' LOOP"],
  [V12, "CHECK (noticed_at <= opened_at)", 'CHECK (true)'],
  [SEV, "'POST /v1/auth/recovery/use': ['RECOVERY_USED', 'SIGN_IN_FAILED']", "'POST /v1/auth/recovery/use': ['RECOVERY_USED', null]"],
  [SEV, 'if (r?.[1] && status < 500) return r[1];', ''], [SEV, "if (status === 429) return 'RATE_LIMITED';", ''],
  [SEV, "if (plainHttp && status === 403) return 'PLAIN_HTTP_REFUSED';", ''], [SEV, 'c.setAAD(Buffer.from(`echo.security.${field}`));', "c.setAAD(Buffer.from('echo.security'));"],
  [SEV, '.slice(0, 512)', '.slice(0, 5120)'],
  [SLOG, 'cached = { day: r.day, key: await kms.unwrap(r.wrapped) };', 'cached = { day: r.day, key: offer.plain };'],
  [SLOG, "if ((e as { code?: string }).code !== 'EC020' || attempt > 0) throw e;", "if ((e as { code?: string }).code !== 'EC020' || attempt >= 0) throw e;"],
  [SLOG, 'req.securityUser ?? req.session?.userId ?? null', 'req.session?.userId ?? null'],
  // Review of slice 2 (docs/reviews/wave-5a-slice-2.md): M1 aggregated refusals, M2 default revoke, M3 the UTC key
  // day, M4 detection catch-up and DETECTION_LAG, L1 the OAuth callback's own outcome, L2 the floors by behaviour,
  // L4 the optional migrations locked and ordered, L5 the ZAP ratchet, L6 the score sentence, L7 audited key reads,
  // L8 SKIP LOCKED.
  [SLOG, 'if (s && s.minute === minute) { s.more++; s.last = f; return; }', ''],
  [SLOG, "app.addHook('onClose', async () => { clearInterval(timer); flush(true);", "app.addHook('onClose', async () => { clearInterval(timer);"],
  [SLOG, '`${type}|${user !== null ? `u${user}` : `i${clientKey(req.ip)}`}`', '`${type}`'],
  [SEV, "'RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED']);", "'RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED', 'SIGN_IN_FAILED']);"],
  [V16, "IF p_repeats IS NULL OR (p_repeats <> 1 AND p_type NOT IN", "IF p_repeats IS NULL OR (false AND p_type NOT IN"],
  [V14, 'sum(e.repeats)::integer', 'count(*)::integer'],
  [V13, "'at', e.occurred_at, 'repeats', e.repeats)", "'at', e.occurred_at)"],
  [V13, 'ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;', ''],
  [V16, "p_key_day IS DISTINCT FROM (t AT TIME ZONE 'UTC')::date", 'p_key_day IS DISTINCT FROM t::date'],
  [PGT, ' -c timezone=${PG_TIMEZONE}', ''],
  [V14, "t := least(f + interval '1 hour', now_ - interval '30 seconds');", "f := greatest(f, now_ - interval '1 hour'); t := now_;"],
  [V14, "t := least(f + interval '1 hour', now_ - interval '30 seconds');", 't := now_;'],
  [V14, 'FOR UPDATE SKIP LOCKED;', 'FOR UPDATE;'],
  [V17, "PERFORM app.audit_append('SECURITY_LOG', 'KEYS',", "PERFORM 1 WHERE false AND app.audit_append('SECURITY_LOG', 'KEYS',"],
  [V17, 'coalesce(cardinality(p_days), 0) NOT BETWEEN 1 AND 31', 'coalesce(cardinality(p_days), 0) NOT BETWEEN 1 AND 3100'],
  [V13, 'DROP FUNCTION app.security_keys(date[]);', ''],
  [WRK, 'try { if (await pageLag(pool, pager, rota, at)) sent++; }', 'try { }'],
  [WRK, 'for (let i = 0; i < MAX_CLAIMS_PER_TICK; i++) {', 'for (let i = 0; i < 1; i++) {'],
  [WRK, '() => detectAll(pool, detection.pager, detection.rota)', '() => detectOnce(pool, detection.pager, detection.rota)'],
  [WRK, 'if (lagFailed) throw lagFailed;', ''], [WRK, '} catch (e) { lagFailed = e; }', '} catch (e) { throw e; }'],
  [SLOG, 'for (let left = n; left > 0; left -= max) out.push(Math.min(left, max));', 'out.push(n);'],
  [SLOG, 'for (const n of countRows(s.more, perRow)) send(s.type, s.last, n);', 'send(s.type, s.last, s.more);'],
  [SLOG, 'perRow < 1 || perRow > MAX_REPEATS) throw', 'perRow < 1) throw'],
  [DET, 'export const LAG_PAGE_AFTER_MS = 15 * 60_000;', 'export const LAG_PAGE_AFTER_MS = 4 * 3600_000;'],
  [SEV, "if (outcome) return outcome === 'NONE' ? null : outcome;", ''],
  [H, "if (f.stepUp !== null) req.securityOutcome = 'STEP_UP_FAILED';", ''],
  [H, "req.securityOutcome = 'STEP_UP';", ''], [H, "req.securityOutcome = 'NONE';", ''],
  [V17, 'greatest(s.identifying_days, 180)', 's.identifying_days'], [V17, 'greatest(s.row_days, 365)', 's.row_days'],
  [ML, '...readdirSync(`${dir}/${OPTIONAL}`).filter((f) => OPTIONAL_MIGRATION.test(f))', '...readdirSync(`${dir}/${OPTIONAL}`).filter(() => false)'],
  [ML, "if (before ? !head.includes(`after ${before}`) : /\\bafter \\S+\\.sql/.test(head))", 'if (false)'],
  [ML, 'if (order.filter((o) => o === f).length !== 1)', 'if (false)'],
  [PGT, 'for (const f of order) await apply(', 'for (const f of [...order].reverse()) await apply('],
  [SG, '(Number(a.riskcode) === 2 && !accepted.has(a.pluginid))', 'false'],
  [SG, "reason.trim().length < 10) throw", "reason.trim().length < 0) throw"],
  [MS, 'else if (mode === \'--check\' && docs.some((d) => d.now !== d.was))', 'else if (false)'],
  [MS, "for (const d of docs) if (!new RegExp(SPAN.source).test(d.was))", 'for (const d of docs) if (false)'],
  [S, 'rep.request.errorCode = code;', ''], [S, 'if (p) { req.plainHttp = true; throw', 'if (p) { throw'],
  [KMS, '`echo.kms.mac.${purpose}`', "'echo.kms.mac'"], [KMS, "if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') throw", "if (env.NODE_ENV === 'production') throw"],
  [KMS, 'if (key.length !== 32) throw', 'if (false) throw'],
  [RES, 'if (!Object.hasOwn(INDIAN_REGIONS, r)) throw', 'if (!(r in INDIAN_REGIONS)) throw'], [RES, "if (env.NODE_ENV !== 'production') return;", 'return;'],
  [DET, 'if (n >= rule.threshold) out.push({ rule, count: n, subject: null });', 'if (n > rule.threshold) out.push({ rule, count: n, subject: null });'],
  [DET, 'for (const c of hits) if (c.subject !== null) by.set', 'for (const c of hits) by.set'],
  [DET, 'secondary: n > 1 ? rota.people[(week + 1) % n]!.id : null', 'secondary: n > 1 ? rota.people[week % n]!.id : null'],
  [DET, 'new Date(start + IST_MS).getUTCDay() !== 1', 'new Date(start).getUTCDay() !== 1'],
  [PGR, "if (!r.ok) throw new Error(`pager answered ${r.status}`);", ''],
  [PGR, "if (!/^https:\\/\\//.test(url) && !/^http:\\/\\/(localhost|127\\.0\\.0\\.1)(:\\d+)?\\//.test(url)) throw", 'if (false) throw'],
  [WRK, "await c.query('ROLLBACK').catch((r: Error) => { broken = r; });\n    throw e;\n  } finally {\n    c.release(broken);\n  }\n}\n/** Pages DETECTION_LAG when", "await c.query('COMMIT').catch((r: Error) => { broken = r; });\n    throw e;\n  } finally {\n    c.release(broken);\n  }\n}\n/** Pages DETECTION_LAG when"],
  // Re-review of slice 5, N-M1: a client is an IPv4 address or an IPv6 /64, for the rate limiter and the log's counts.
  [SLOG, '`i${clientKey(req.ip)}`', '`i${req.ip}`'], [S, 'await bucket(clientKey(req.ip))', 'await bucket(req.ip)'],
  [CK, 'return embedded(g) ?? prefix(g, 64);', 'return embedded(g) ?? prefix(g, 128);'], [CK, 'if (zero(0, 5) && g[5] === 0xffff) return v4();', ''],
  [CK, ".replace(/%.*$/, '')", ''], [CK, 'if (p.some((x) => x > 255)) return null;', ''],
  [CK, "if (all.length !== 8 || !all.every((g) => HEXTET.test(g))) return null;", ''], [CK, 'if (halves.length > 2) return null;', ''],
  // N-L1: every .gitleaksignore entry is one finding in one commit, with its reason directly above it.
  [SIG, "else if (!reason(lines[i - 1])) errors.push(", 'else if (false) errors.push('], [SIG, '/^[0-9a-f]{40}:', '/^(?:[0-9a-f]{7,40}:)?'],
  [SIG, '.trim().length >= MIN_REASON', '.trim().length >= 0'], [CS, "  ['secrets-ignore', 'node scripts/secrets-ignore.ts --check'],\n", ''],
  // N-L2: a claim ends 30 seconds before now, so a row that commits just after its stamp is still judged.
  [V14, "now_ - interval '30 seconds');", 'now_);'],
  // N-L4: one DETECTION_LAG page per outage, from the server holding the row, at most once every 15 minutes.
  [V14, '(last IS NOT NULL AND now_ - last < p_every)', 'false'], [V14, 'UPDATE app.security_detection SET lag_paged_at = now_;', ''],
  [V14, 'lag <= p_every OR', 'false OR'], [V14, "FROM app.security_detection d FOR UPDATE SKIP LOCKED;\n  IF NOT FOUND OR lag", "FROM app.security_detection d;\n  IF NOT FOUND OR lag"],
  [WRK, "await c.query('ROLLBACK').catch((r: Error) => { broken = r; });\n    throw e;\n  } finally {\n    c.release(broken);\n  }\n}\n/** Judges every window that is due", "await c.query('COMMIT').catch((r: Error) => { broken = r; });\n    throw e;\n  } finally {\n    c.release(broken);\n  }\n}\n/** Judges every window that is due"],
  // N-L3: at most WRITERS security-log writes at once; idle and shutdown wait for the whole queue.
  [SLOG, 'while (running < WRITERS && queued())', 'while (queued())'], [SLOG, 'const idle = () => (running || queued() ?', 'const idle = () => (false ?'],
  // N2-L2: the queue is bounded and sheds into counted rows; shutdown has a deadline; the pool is sized on purpose.
  [SLOG, 'if (queued() >= queueMax) { shedOne(type, repeats); return; }', ''], [SLOG, 'fold(type, repeats); shedTotal += repeats;', 'shedTotal += repeats;'],
  [SLOG, 'if (!queued() && shed.size) release();', ''], [SLOG, 'if (!shed.size) app.log.warn', 'app.log.warn'],
  [SLOG, 'for (const j of refusals.drain()) fold(j.type, j.repeats);', ''], [SLOG, "if (await within(idle())) return;\n    app.log.warn", "await idle(); return;\n    app.log.warn"],
  [SLOG, 'setTimeout(() => r(false), closeDeadlineMs)', 'setTimeout(() => r(false), 0)'], [SLOG, 'for (const j of [...urgent.drain(), ...refusals.drain()]) lose(', 'for (const j of [] as Job[]) lose('],
  [SLOG, 'for (const [type, n] of shed) lose(type, n,', 'for (const [type, n] of [] as [string, number][]) lose(type, n,'],
  [SLOG, 'for (const j of writing) lose(', 'for (const j of [] as Job[]) lose('],
  [POOLD, 'n < 2 * writers ||', ''], [MAIN, 'max: poolDecision(process.env, WRITERS)', 'max: 10'],
  // N2-L1: a /48 tier for signed-out IPv6, a first-row budget per type, and IPv4 inside IPv6 unwrapped.
  [CK, 'if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4();', ''], [CK, 'if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4();', ''],
  [CK, 'if (zero(0, 6) && g[6] !== 0) return v4();', ''], [CK, 'if (zero(0, 6) && g[6] !== 0) return v4();', 'if (zero(0, 6)) return v4();'],
  [CK, 'return g && !embedded(g) ? prefix(g, 48) : null;', 'return g && !embedded(g) ? prefix(g, 64) : null;'], [CK, 'return g && !embedded(g) ? prefix(g, 48) : null;', 'return g ? prefix(g, 48) : null;'],
  [S, 'if (wide === null) refused', 'if (true) refused'], [S, 'w, max * wideFactor, secs]', 'w, max * 1000, secs]'],
  [S, 'const wide = person ? null : wideKey(req.ip);', 'const wide = null as string | null;'],
  [SLOG, 'if (user === null && used >= firstRows) {', 'if (false) {'], [SLOG, 'if (user === null) budget.set(type, { minute, used: used + 1 });', ''],
  [SLOG, 'if (o && o.minute === minute) { o.more++; return; }', 'if (o && o.minute === minute) { return; }'],
  // Slice 6 review, S6-H1: every event is written or counted as lost. Only refusals are folded (the database refuses a
  // count of anything else); refusals are shed first, events that must be rows are written first and dropped last,
  // and a drop, a refused write and anything left at a shutdown past its deadline are counted by type.
  [SLOG, 'if (AGGREGATED.has(type)) {\n      if (queued() >= queueMax)', 'if (true) {\n      if (queued() >= queueMax)'],
  [SLOG, 'for (const j of refusals.drain()) fold(j.type, j.repeats);', 'for (const j of [...urgent.drain(), ...refusals.drain()]) fold(j.type, j.repeats);'],
  [SLOG, 'const r = refusals.newest();\n        if (r.released) fold(r.type, r.repeats); else shedOne(r.type, r.repeats);', ''],
  [SLOG, "if (!refusals.length) { lose(type, repeats, log, 'the queue is full of events that cannot be folded'); return; }", 'if (!refusals.length) return;'],
  [SLOG, 'if (queued() >= queueMax) {\n        if (!refusals.length)', 'if (false) {\n        if (!refusals.length)'],
  [SLOG, 'const j = urgent.length ? urgent.take() : refusals.take();', 'const j = refusals.length ? refusals.take() : urgent.take();'],
  [SLOG, 'if (!closed) count(j.type, j.repeats);', ''], [SLOG, 'lost += n; lostBy[type]', 'lostBy[type]'],
  [SLOG, 'if (!lostBy[type]) log.error(', 'if (true) log.error('],
  // Slice 6 recheck, S6R-M1: a rate bucket and the /48 log line hold keyed MACs (the tag under the UTC day's key), never
  // the plain hash of an address; nit 5: the window is the server's clock.
  [S, '`i${await bucket(clientKey(req.ip))}`', "`i${hash(clientKey(req.ip)).toString('hex').slice(0, 24)}`"],
  [S, '`${cls}:w${await bucket(wide)}`', "`${cls}:w${hash(wide).toString('hex').slice(0, 24)}`"],
  [S, '{ tag: await logTag(w).catch(() => null), limit', '{ bucket: w, limit'],
  [S, 'const window = Math.floor(clock() / (secs * 1000));', 'const window = Math.floor(Date.now() / (secs * 1000));'],
  // Slice 6 recheck 2, S6R2-L1: the tag is made with the log's own day key, which is destroyed; with no key the 429 still goes out.
  [S, "createHmac('sha256', (await app.securityLog.dayKey()).key).update(`rate-log|${w}`).digest('hex')", "(await kms.mac('rate-log', w)).toString('hex')"],
  [S, '{ tag: await logTag(w).catch(() => null), limit', '{ tag: await logTag(w), limit'],
  // S6R-L1: losses are read once a minute and page; a failing database logs once a type and minute; /48 refusals are read.
  [SLOG, 'if (failLogged.get(j.type) !== m) {', 'if (true) {'], [SLOG, 'if (!final && minute === last.minute) return;', ''],
  [SLOG, 'last = { minute, lostBy: { ...lostBy }, shed: shedTotal, failed };', 'last = { ...last, minute };'],
// Slice 6 recheck 2, S6R2-L3: one page an outage, not one a minute; what shutdown lost is paged; a failed page is kept.
  [SLOG, '(!final && at - pagedAt < LOSS_PAGE_EVERY_MS)', 'false'], [SLOG, '(!final && at - pagedAt < LOSS_PAGE_EVERY_MS)', 'at - pagedAt < LOSS_PAGE_EVERY_MS'],
  [SLOG, 'await close(); await within(report(true)); });', 'await close(); });'], [SLOG, 'unpaged = unpaged ? merge(page, unpaged) : page; pagedAt = before;', ''],
  [SLOG, 'if (n) unpaged = merge(unpaged, { lost: n,', 'if (n) unpaged = merge(null, { lost: n,'], [DET, 'dedup: `SECURITY_LOG_LOSS:${host}`', "dedup: 'SECURITY_LOG_LOSS'"],
  [S, 'if (n) app.log.warn({ wideRefusals: n', 'if (false) app.log.warn({ wideRefusals: n'],
  [DET, 'count: r.lost, from: r.from', 'count: 1, from: r.from'], [DET, "Object.keys(r.lostBy).sort().join(', ')", "Object.keys(r.lostBy).join(', ')"],
  // Nit 2: a released count row shed again is not counted as shed twice.
  [SLOG, 'if (r.released) fold(r.type, r.repeats); else', 'if (false) fold(r.type, r.repeats); else'],
  [SLOG, 'if (r.released) fold(r.type, r.repeats); else', 'if (true) fold(r.type, r.repeats); else'],
  // S6R-L2: .yaml workflows are read, and a job name with an expression this check cannot evaluate is refused.
  [SUP, "const unread = (n: string) => (n.includes('${{') ? null : n);", 'const unread = (n: string) => n;'], [SUP, '...globSync(`${dir}/*.yaml`)', ''],
  // Nit 1: env -S opens its string as a command line.
  [GRD, "if (split.length && w.slice(0, at).some((x) => base(x) === 'env'))", 'if (false)'],
  // Slice 6 recheck 2, nit 1: a prefix named by its path, and -S inside a cluster of env's short flags.
  [GRD, "w.slice(0, at).some((x) => base(x) === 'env')", "w.slice(0, at).includes('env')"], [GRD, 'if (PREFIXES.has(base(w))) {', 'if (PREFIXES.has(w)) {'],
  [GRD, '/^-[a-zA-Z0]*?S(.*)$/s.exec(x)', '/^-S(.*)$/s.exec(x)'], [GRD, "|| (prefix === 'env' && /^-[a-zA-Z0]+S$/.test(w))", ''],
  // Slice 6 recheck 2, nit 2: the planted bugs dealt by measured cost, the costliest first, each in exactly one shard.
  [SHM, 'sort((a, b) => b.cost - a.cost || a.i - b.i)', 'sort((a, b) => a.i - b.i)'], [SHM, 'least.load += cost;', 'least.load += 1;'],
  [SHM, 'return group?.[costKey(m)] ?? mean(', 'return mean('],
  // S6-M1: a count of many clients names none of them, and a signed-in person's refusals are never put in one.
  [SLOG, 'if (user === null && used >= firstRows) {', 'if (used >= firstRows) {'], [SLOG, 'if (user === null) budget.set(', 'budget.set('],
  [SLOG, 'seen.set(ok, { type, minute, more: 1, last: NOBODY });', 'seen.set(ok, { type, minute, more: 1, last: f });'],
  [SLOG, "ip === null ? null : seal(key, 'ip', ip)", "seal(key, 'ip', ip ?? '')"],
  // S6-L5: each mutation shard within 80% of its job's minutes; a shard whose times cannot be read fails; none is no pass.
  [SR, 'const over = shards.filter((s) => !(s.min >= 0 && s.min <= budget));', 'const over = shards.filter((s) => s.min > budget);'],
  [SR, 'const pass = shards.length > 0 && !over.length;', 'const pass = !over.length;'], [SR, 'export const SHARD_BUDGET = 0.8;', 'export const SHARD_BUDGET = 1;'],
  [SR, "if (!m) throw new Error('ci.yml: the slow job has no timeout-minutes');", ''],
  // S6-L3: the /48 factor is a typed setting, used, and its refusals counted and logged once per /48 and window.
  [CK, 'n < WIDE_MIN || n > WIDE_MAX) throw', 'n > WIDE_MAX) throw'], [CK, "if (!/^\\d+$/.test(raw) || n < WIDE_MIN", 'if (n < WIDE_MIN'],
  [S, 'w, max * wideFactor, secs]', 'w, max * WIDE_FACTOR, secs]'], [S, 'refused = true; wideRefusals++;', 'refused = true;'],
  [S, 'if (wideSeen.get(w) !== window) {', 'if (true) {'], [MAIN, 'const wideFactor = wideFactorDecision(process.env);', 'const wideFactor = 16;'],
  // N2-L4: no gitleaks allow channel but the pinned, reasoned ignore list.
  [SIG, 'for (const f of tracked) if (CONFIG.test(f)) errors.push(', 'for (const f of tracked) if (false) errors.push('],
  [SIG, 'if (!/\\s--ignore-gitleaks-allow\\b/.test(l)) errors.push(', 'if (false) errors.push('], [SIG, 'if (/\\s(--config|-c)(=|\\s)/.test(l)) errors.push(', 'if (false) errors.push('],
  [SIG, 'if (/GITLEAKS_CONFIG(_TOML)?=/.test(text)) errors.push(', 'if (false) errors.push('], [SIG, "...allowChannelErrors(tracked,", "...[] || allowChannelErrors(tracked,"],
  [CIY, '--log-opts=--all --ignore-gitleaks-allow --redact', '--log-opts=--all --redact'], [PCH, '--staged --ignore-gitleaks-allow --redact', '--staged --redact'],
  // Industrial guards (ADR 0031): each rule, the Claude Code hook's verdict and both git hooks.
  [GRD, "if (sub === 'stash' && !['list', 'show'].includes(args[0] ?? ''))", 'if (false)'], [GRD, "if (sub === 'add' && args.some(", "if (false && args.some("],
  [GRD, "if (sub === 'commit' && opts.some((a) => long(a, '--all')", "if (false && opts.some((a) => long(a, '--all')"], [GRD, "opts.some((a) => long(a, '--no-verify') ||", 'opts.some((a) => false ||'],
  [GRD, '|| v[0] !== undefined)', ')'], [GRD, 'if (hooks >= 0) return', 'if (false) return'],
  [GRD, 'if (lost.length) return', 'if (false) return'], [GRD, 'const whole = paths.some(', 'const whole = false && paths.some('],
  [GRD, " && !opts.includes('--worktree') && !opts.includes('-W');", ';'], [GRD, "if (sub === 'reset' && opts.some((o) => long(o, '--hard')) && ctx.dirty([]).length)", 'if (false)'],
  [GRD, 'const gone = ctx.untracked();\n      if (gone.length)', 'const gone = ctx.untracked();\n      if (false)'], [GRD, "if (opts.some((o) => short(o, 'f') || short(o, 'd') || ['--force', '--force-with-lease', ", "if (opts.some((o) => short(o, 'f') || ['--force-with-lease', "],
  [GRD, 'if (running) return', 'if (false) return'], [GRD, 'catch (e) { return `cannot tell whether a CI run is in progress', 'catch (e) { running = null; void `cannot tell whether a CI run is in progress'],
  [GRD, 'if (shell > 0 && w[shell + 1]) return [w, ...commands(literal(w[shell + 1]!))];', ''], [GRD, 'if (PREFIXES.has(base(w))) { prefix = base(w);', 'if (false) { prefix = base(w);'],
  [GRD, '\\.env(\\.(?!example$)[^/]+)?', '\\.env(\\.[^/]+)?'], [GRD, 'if (bad.length) { console.error(`pre-commit: refused', 'if (false) { console.error(`pre-commit: refused'],
  [GRD, 'if (running) { console.error(`pre-push: refused, a CI run', 'if (false) { console.error(`pre-push: refused, a CI run'],
  [GRD, "if (r.status !== 0) { console.error('pre-push: refused, npm run check failed", "if (false) { console.error('pre-push: refused, npm run check failed"],
  [GRD, "if (!on && process.argv[3] === '--strict' && !onActions(process.env)) process.exit(1);", ''],
  [GRD, "env.GITHUB_ACTIONS === 'true' && !!env.RUNNER_OS && !!env.GITHUB_RUN_ID", "env.CI === 'true' || env.GITHUB_ACTIONS === 'true'"], [GRD, "new Set(['queued', 'in_progress',", "new Set(['in_progress',"],
  [GRD, "if (v.code === 2) { process.stderr.write(`Refused by Echo's guard: ${v.why}\\n`); process.exit(2); }", ''],
  // Slice 6 review, S6-L1: wrapped and indirect forms are refused too. S6-L2: the hook fails closed, and every call has a deadline.
  [GRD, '/^-[a-zA-Z]*c[a-zA-Z]*$/.test(x)', "x === '-c'"], [GRD, "if (prefix !== null && w.startsWith('-')) {", 'if (false) {'],
  [GRD, 'i += VALUED[prefix]?.has(w) ||', 'i += false ||'], [GRD, 'i += VALUED[prefix]?.has(w) ||', 'i += true ||'], [GRD, 'if (w.some((x) => CONFIG_ENV.test(x))) return', 'if (false) return'],
  [GRD, "if (global.some((x, i) => global[i - 1] === '-c' && /^alias\\./i.test(x))) return", 'if (false) return'],
  [GRD, "if (global.some((x) => x.startsWith('--config-env'))) return", 'if (false) return'],
  [GRD, "if (sub === 'config' && rest(args).some((a) => /^alias\\./i.test(a)) && rest(args).length > 1) return", 'if (false) return'],
  [GRD, "if (rest(args).slice(1).some((r) => r.startsWith('+') || r.startsWith(':'))) return", 'if (false) return'],
  [GRD, "if (sub === 'switch' && opts.some((o) => long(o, '--discard-changes')", "if (false && opts.some((o) => long(o, '--discard-changes')"],
  [GRD, "return { code: 2, why: `the guard could not judge this command", "return { code: 0, why: `the guard could not judge this command"],
  [GRD, "if (typeof input !== 'object' || input === null) throw", 'if (false) throw'], [GRD, "if (typeof input.tool_input?.command !== 'string') throw", "if (typeof input.tool_input?.command !== 'string') return { code: 0 }; if (false) throw"],
  [GRD, "stdio: ['ignore', 'pipe', 'pipe'], timeout: limitMs })", "stdio: ['ignore', 'pipe', 'pipe'] })"],
  [PCH, '--exit-code 1 . || { echo "pre-commit: refused, gitleaks found', '--exit-code 1 . || true || { echo "pre-commit: refused, gitleaks found'],
  [PCH, 'if [ -e "$f" ]; then', 'if false; then'], [PCH, 'unset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML', ':'],
  [PCH, 'if ! command -v "$GITLEAKS" >/dev/null 2>&1; then', 'if false; then'], [PPH, 'exec node "$here/guards.mts" pre-push', 'exit 0'], [PPH, 'unset $(git rev-parse --local-env-vars)', ''],
  // The ruleset as code (ADR 0031) and Option A (ADR 0032): CodeQL on every pull request, dependency review.
  // Nit n6 of the slice 6 review: checks skipped on branch creation, and merge methods the file does not allow.
  [RS, 'if (w.parameters!.do_not_enforce_on_create === false && l.parameters?.do_not_enforce_on_create !== false) errors.push(', 'if (false) errors.push('],
  [RS, 'if (!wanted.includes(m)) errors.push(`merge method', 'if (false) errors.push(`merge method'],
  [RS, "?? ['merge', 'squash', 'rebase']) if (!wanted", '?? []) if (!wanted'],
  [RS, "if (live.enforcement !== 'active')", 'if (false)'], [RS, 'if (live.bypass_actors.length) errors.push(', 'if (false) errors.push('],
  [RS, 'if (!g) errors.push(', 'if (false) errors.push('], [RS, 'else if (c.integration_id !== undefined && g.integration_id !== c.integration_id)', 'else if (false)'],
  [RS, 'if (w.parameters!.strict_required_status_checks_policy && !l.parameters?.strict_required_status_checks_policy)', 'if (false)'],
  [RS, 'for (const ref of live.conditions.ref_name.exclude) errors.push(', 'for (const ref of [] as string[]) errors.push('], [RS, "if (!l) { errors.push(`rule ${w.type} is missing`); continue; }", 'if (!l) continue;'],
  [RSJ, '"bypass_actors": []', '"bypass_actors": [{ "actor_type": "RepositoryRole", "actor_id": 5, "bypass_mode": "always" }]'], [RSJ, '{ "context": "dependency-review", "integration_id": 15368 }', '{ "context": "dependency-review" }'],
  [CQL, 'permissions: { contents: read, actions: read, security-events: write }', 'permissions: { contents: read, actions: read, security-events: read }'], [CQL, '    branches: [feat/echo-foundation-wave-1]\n  pull_request:\n', '    branches: [feat/echo-foundation-wave-1]\n'], [CQL, '  push:\n    branches: [feat/echo-foundation-wave-1]\n', '  push:\n'],
  [CIY, 'on:\n  push:\n    branches: [feat/echo-foundation-wave-1]\n', 'on:\n  push:\n'], [CQL, 'language: [actions, javascript-typescript]', 'language: [javascript-typescript]'],
  [DRV, 'fail-on-severity: low', 'fail-on-severity: critical'], [DRV, ', CC-BY-4.0, MPL-2.0', ', CC-BY-4.0, MPL-2.0, GPL-3.0'],
  [CIY, '    permissions: { contents: read, security-events: read }\n    steps:', "    permissions: { contents: read, security-events: read }\n    if: github.actor != 'dependabot[bot]'\n    steps:"],
  // N2-L5: no numbered migration after 0012 names an object of the optional migrations.
  [ML, 'if (Number(f.slice(0, 4)) <= OPTIONAL_SINCE) continue;', 'if (Number(f.slice(0, 4)) <= 99) continue;'], [ML, '...optionalTouchErrors(numbered, optionalObjects(optional))]', ']'],
  [ML, 'new Set(strip(sql).toLowerCase().match(', 'new Set(sql.toLowerCase().match('], [ML, 'if (names.has(o)) errors.push(', 'if (false) errors.push('], [ML, 'names.add(m[1]!.toLowerCase());', ';'],
  // N2-L3: a transaction holding a security event commits within commit_within_ms of its stamp, or is rolled back.
  // Since the slice 6 fixes the function lives in 0016 (nit n4), so its planted bugs are there; 0015 keeps the column.
  [V16, 'IF cur IS NULL OR cur = 0 OR cur > bound THEN', 'IF false THEN'], [V16, 'IF cur IS NULL OR cur = 0 OR cur > bound THEN', 'IF cur IS NULL OR cur = 0 THEN'],
  [V16, 'IF cur IS NULL OR cur = 0 OR cur > bound THEN', 'IF cur IS NULL OR cur > bound THEN'], [V16, "PERFORM pg_catalog.set_config('transaction_timeout', '0', true);", ''],
  [V16, "WHEN 's' THEN 1000", "WHEN 's' THEN 1"], [V16, "WHEN 'min' THEN 60000", "WHEN 'min' THEN 1000"], [V16, "WHEN 'h' THEN 3600000", "WHEN 'h' THEN 1"],
  [V16, 'ELSE 86400000 END END;', 'ELSE 1 END END;'], [V16, "coalesce(m[2], 'ms') WHEN 'ms' THEN 1", "coalesce(m[2], 'ms') WHEN 'ms' THEN 1000"],
  [V15, 'CHECK (commit_within_ms BETWEEN 100 AND 25000)', 'CHECK (commit_within_ms BETWEEN 100 AND 60000)'],
  // Slice 7, Part B: the real-sender rule for forwarded receipts (IN-01 to IN-03, ADR 0034).
  [RSN, 'host === domain || host.endsWith(`.${domain}`)', 'host.endsWith(domain)'], [RSN, 'proof.dkim.filter((s) => under(s.domain, sender))', 'proof.dkim.filter(() => true)'], [RSN, 'const covers = (s: Claim) => s.whole && ', 'const covers = (s: Claim) => '],
  [RSN, "'message-id', 'content-type'];", "'message-id'];"], [RSN, "const MUST = ['from', 'subject',", "const MUST = ['from',"], [RSN, "'date', 'message-id', 'content-type'", "'date', 'content-type'"], [RSN, "'subject', 'date', 'message-id'", "'subject', 'message-id'"],
  [RSN, " && IF_THERE.every((f) => !mail.fields.includes(f) || s.signed.includes(f))", ''], [RSN, '!mail.date || !MUST.every((f) => mail.fields.includes(f))', '!mail.date'], [RSN, 'at.getTime() - d.getTime() <= MAX_AGE_MS && ', ''], [RSN, ' && d.getTime() - at.getTime() <= MAX_AHEAD_MS', ''],
  [RSN, "if (proof.unsure) return no('TRY_AGAIN');", ''], [RSN, "looksForwarded(mail.subject) ? 'MANUAL_FORWARD' : 'NOT_LISTED'", "'NOT_LISTED'"], [RSN, 'listedSender(domain) !== null;', 'true;'],
  // F1: only the sender's own signature, verified, aligned and whole, makes a mail the sender's.
  [RSN, 'if (aligned.some(covers)) return', "if (proof.claimed.some((d) => under(d, sender)) || aligned.some(covers)) return"], [MPR, 'dkim: results.filter(valid)', 'dkim: results'],
  // Final review 2, N1: a listed sender vouches for itself only, not for another listed one.
  [RSN, 'under(s.domain, sender)', 'listedSender(s.domain) !== null'],
  // Final review 3 (R3-1, nit 1) and its sweep: whose mail it is, one key for one receipt, and each condition no test held.
  [RSN, "'blinkit.com', 'bookmyshow", "'bookmyshow"], [RSN, ", 'bookmyshow.com'", ''], [RSN, 'host.toLowerCase(), ', 'host, '], [RSN, '(?:fwd?|wg|tr|rv|enc', '(?:fwd?|tr|rv|enc'], [RSN, 'fwd?|wg|tr|rv|enc)', 'fwd?|wg|rv|enc)'], [RSN, 'fwd?|wg|tr|rv|enc)', 'fwd?|wg|tr|enc)'], [RSN, 'fwd?|wg|tr|rv|enc)', 'fwd?|wg|tr|rv)'],
  [RSN, '/^\\s*(?:', '/^(?:'], [RSN, '/^\\s*(?:', '/(?:'], [RSN, "['from', 'subject'", "['subject'"], [RSN, 'if (!mail.date || ', 'if ('], [RSN, ': true, sender, by', ': true, sender: SENDERS[0], by'], [RSN, ': true, sender, by', ': true, sender: aligned.find(covers)!.domain, by'],
  [RSN, ': true, sender, by', ': true, sender: mail.from.domain, by'], [RSN, '  if (aligned.some', "  if (proof.unsure) return no('TRY_AGAIN');\n  if (aligned.some"], [MIN, '`${v.sender} ${mail', '`${mail.from.domain} ${mail'], [MIN, 'sender: v.sender,', 'sender: mail.from.domain,'],
  [MIN, 'if (e instanceof MailRefused) return { ok: false, reason: e.reason }; throw e', "return { ok: false, reason: e instanceof MailRefused ? e.reason : 'MALFORMED' }"],
  [MIME, '[\\p{Cc}\\p{Cf}]', '[\\0-\\x1f\\x7f\\p{Cf}]'],
  // F3: what a draft shows is what was signed, and a quoted name may hold a <.
  [MIME, "open = bare.lastIndexOf('<')", "open = bare.indexOf('<')"], [MIME, '[\\p{Cc}\\p{Cf}]', '[\\p{Cc}]'], [MIME, '[\\p{Cc}\\p{Cf}]', '[\\p{Cf}]'], [MPR, "r.status.result === 'pass' && ", ''],
  [MPR, ' && r.status.testing !== true', ''], [MPR, 'const MIN_BITS = 1024', 'const MIN_BITS = 512'], [MPR, ', curTime: at', ''], [MPR, 'minBitLength: MIN_BITS, strict: true', 'minBitLength: MIN_BITS'], [MPR, "|| !askable(domainOf(domain))", ''], 
  [MPR, 'whole: r.canonBodyLengthLimited === false', 'whole: true'], [MPR, 'unsure = true;', ''],
  [MIN, 'if (early) return { ok: false, reason: early };', ''], [MIN, '        await inbox.discard(id);\n', ''], [MIN, 'settled++;', ''], [MIN, 'settled + busy < limit', 'true'], [MIN, ' && performance.now() < until', ''], [MIN, 'Array.from({ length: lanes }, lane)', '[lane()]'],
  [MIN, 'now().getTime() - at.getTime() < KEEP_MS;', 'true;'], [MIN, "(out === 'WAITING' || out === 'FAILED') && again", "out === 'WAITING' && again"], [MIN, '), at.getTime() + KEEP_MS));', '), Infinity));'], [MIN, ', 60_000), 3_600_000)', ', 60_000), Infinity)'], [MIN, 'await inbox.postpone(id, nextTry(at, now()));', ';'],
  [MIN, "out = 'FAILED'; log.error(kindOf(e), 'a forwarded mail could not be read; it is tried again');", "out = 'FAILED';"], [MIN, "error: e instanceof Error ? e.name : typeof e", 'error: String(e)'], [MIN, '`${v.sender} ${mail.id!}`', 'v.sender'], [MIN, 'await proofs.prove(raw, at, deadline)', 'await proofs.prove(raw, at)'],
  [DNSK, ", 'EBADNAME'", ''], [DNSK, "if (found.flat().join('').length > 4096) throw new MailKeyError(true, 'ENODATA');", ''], [DNSK, 'timeout: 900, tries: 2', 'timeout: 3000, tries: 2'], [DNSK, 'timeout: 900, tries: 2', 'timeout: 900, tries: 1'],
  [MPR, '[over, keys.txt(name)]', '[keys.txt(name)]'], [SHK, 'if (hit && hit.until > now()) return hit.answer;', ''], [SHK, 'hit && hit.until > now()', 'hit'], [SHK, 'if (seen.size >= MAX_NAMES) seen.delete(seen.keys().next().value!);', ''], [SHK, 'name.toLowerCase(), hit', 'name, hit'],
  [MIME, "if (signatures > MAX_SIGNATURES) refuse('TOO_LARGE');", ''], [MIME, 'back.getUTCDate() !== d', 'false'], [MIME, "m[7] === '-' ? -1 : 1", '1'],
  [MEMA, 'm.due <= now).sort', 'true).sort'], [SIN, '.filter((m) => m.due <= now.getTime())', ''], [SIN, 'Number(a.due !== a.at) - Number(b.due !== b.at) || ', ''], [SIN, 'if (until.getTime() !== m.due) await storage.delete(id);', ''],
  [MIME, "if (raw.length > MAX_MAIL) refuse('TOO_LARGE');", ''], [MIME, "if (head.length > MAX_HEADER) refuse('TOO_LARGE');", ''], [MIME, "if (fields.length > MAX_FIELDS) refuse('TOO_LARGE');", ''], [MIME, "if (depth > MAX_DEPTH) refuse('TOO_DEEP');", ''], [MIME, "if (++parts > MAX_PARTS) refuse('TOO_MANY_PARTS');", ''],
  [MIME, "if (SINGLE.has(name) && seen.has(name)) refuse('MALFORMED');", ''], [MIME, "if (out.has(name)) refuse('MALFORMED');", ''], [MIME, "s.includes('\\0') || ", ''], [MIME, '/\\r(?!\\n)|(?<!\\r)\\n/.test(s)', 'false'], [MIME, "place.value !== 'inline' || ", ''], [MIME, "place.params.has('filename') || ", ''], [MIME, " || type.params.has('name')", ''],
  [MIME, "if (type.value !== 'text/plain' && type.value !== 'text/html') refuse('ATTACHMENT');", ''], [MIME, "return refuse('MALFORMED'); // never closed", 'return out;'], [MIME, "quoted ? /[\"\\\\]/.test(name.slice(1, -1)) : /[\"<>@,;:()\\\\]/.test(name)", 'false'], [MIME, 'if (HIDDEN.has(tag)', 'if (false'], [MIME, 'Object.hasOwn(CHARSETS, charset)', 'charset in CHARSETS'],
  [MIME, 'html.replace(/[A-Z]/g, (c) => c.toLowerCase())', 'html.toLowerCase()'], [MIME, 'const words = tidy(', "const words = '' && tidy("],
  [DNSK, "new Set(['ENOTFOUND', 'ENODATA', 'EBADNAME'])", "new Set(['ENOTFOUND', 'ENODATA', 'ETIMEOUT'])"], [SIN, "if (!m) throw new Error('bad mail id');", ''], [SIN, "if (raw.length > MAX_MAIL) throw new Error('mail too large');", ''], [SIN, 'a.due - b.due ||', 'b.due - a.due ||'],
  // Slice 7: the confirmed candidates of the Claude Security scan (docs/reviews/claude-security-triage.md), by number.
  [V17, 'n := app.shred_security_keys(clock_timestamp(), lim)', 'n := app.shred_security_keys(app.clock(), lim)'], [V17, 'n := app.purge_security_events(clock_timestamp(), lim)', 'n := app.purge_security_events(app.clock(), lim)'],
  [PRX, 'n >= (v === 6 ? 16 : 8) && n <= all', 'n >= 0 && n <= all'], [PRX, 'more !== undefined', 'false'], [S, 'req.viaProxy = viaProxy(req.socket.remoteAddress);', 'req.viaProxy = true;'],
  [S, "const person = cfg.public && cls === 'auth' ? null : req.session;", 'const person = req.session;'], [S, "person.kind === 'EXTENSION' ? 'x' : 'u'", "'u'"],
  [V17, "  IF held >= p_wide_limit THEN RETURN 'WIDE'; END IF;\n", ''], [V17, "IF NOT app.rate_hit(p_key, p_limit, p_secs) THEN RETURN 'OWN'; END IF;", "IF NOT app.rate_hit(p_wide, p_wide_limit, p_secs) THEN RETURN 'WIDE'; END IF; IF NOT app.rate_hit(p_key, p_limit, p_secs) THEN RETURN 'OWN'; END IF;"],
  [V17, 'CREATE INDEX rate_windows_over_idx ON app.rate_windows (((win + 2) * secs));', ''], [V17, 'CREATE INDEX auth_flows_expires_at_idx ON app.auth_flows (expires_at);', ''],
  [DET, 'slice(0, SUBJECT_PAGES)', 'slice(0)'], [SEV, "method === 'HEAD' ? 'GET'", "method === 'HEAD' ? 'HEAD'"], [I, "req.securityOutcome = 'NONE'", 'void 0'],
  [SLOG, 'left.add(req); if (known.has(req)) record(req, rep);', 'left.add(req);'], [SLOG, 'if (logged.has(req)) return;', ''], [SLOG, 'known.add(req); if (left.has(req)) record(req, rep);', 'known.add(req);'],
  [S, 'if (forged || (crossRead && !cfg.fromAnotherSite)) req.session = null;', 'if (forged || crossRead) req.session = null;'], [S, 'if (forged || (crossRead && !cfg.fromAnotherSite)) req.session = null;', 'if (forged) req.session = null;'], [H, '.catch((e: unknown) => { req.session = null; throw e; })', ''], [S, ': crossRead && !cfg.public;', ': false;'],
  [FEEDM, 'const full = (uid: number) => (open.get(uid) ?? 0) >= MAX_STREAMS || total >= maxOpen;', 'const full = (uid: number) => (open.get(uid) ?? 0) >= MAX_STREAMS;'], [FEEDM, 'turn = turns(STREAM_READS)', 'turn = turns(1000)'],
  [FEEDM, 'if (stop.signal.aborted) return; // the client left during the read (candidate 20)', ''], [FEEDM, 'if (res.writableLength > MAX_BACKLOG) { stop.abort(); res.destroy(); }', ''],
  [FEEDM, 'if (stop.signal.aborted || !(await live())) return;', 'if (stop.signal.aborted) return;'], [FEEDM, 'void turn(live).then(', 'void turn(async () => true).then('],
  [R, "h.leave = () => { c.off('notification', heard);", 'h.leave = () => {'], [R, 'if (hub === h) hub = null; fail(e);', 'fail(e);'], [R, 'await Promise.race([h.lost, ', 'await Promise.race(['],
  [TURN, 'if (free > 0) free--; else await', 'if (true) free--; else await'], [TURN, 'if (next) next(); else free++;', 'free++; if (next) next();'],
  [V17, "power(2, least(failures, 12))", 'power(2, failures)'], [V17, "power(2, least(attempts, 12))", 'power(2, attempts)'], [V17, 'WHEN attempts >= 23 THEN now() END', 'WHEN false THEN now() END'], [V17, " AND sha256(convert_to(t.token, 'UTF8')) <> ALL (o.sent_to)", ''],
  [W, "r.reason === 'INVALID_TOKEN' || r.reason === 'REFUSED')", "r.reason === 'INVALID_TOKEN')"], [W, 'if (running) return;', ''], [W, 'if (r === null) return;', 'return;'],
  [XP, 'if (r && REFUSED.has(r.status)) {', 'if (false as boolean) {'], [XP, "if (left.tries-- <= 0) return all('FAILED');", ''],
  [V17, 'least(p_auth_at, now())', 'now()'], [V17, "CREATE INDEX captures_entity_id_idx ON app.captures (entity_id);", ''], [V17, "AND e.created_at < now() - interval '1 day'", ''], [V17, 'WHERE e.entity_id = ANY (unused) AND NOT app.entity_used(e.entity_id);', 'WHERE e.entity_id = ANY (unused);'],
  [V17, 'WHERE c.slug = p_slug FOR KEY SHARE;', 'WHERE c.slug = p_slug;'], [V17, 'CASE WHEN cardinality(seen) < page THEN 0 ELSE seen[page] END', '0'],
  [V17, 'IF t.opened_xact = pg_current_xact_id_if_assigned() THEN', 'IF false THEN'], [V17, " AND r.reader = session_user AND r.opened_at", ' AND r.opened_at'], [V17, " AND r.opened_at > clock_timestamp() - interval '1 hour'", ''], [V17, 'r.ticket = p_ticket AND r.kind = p_kind', 'r.ticket = p_ticket'],
  [CTX, "if (t.length > max) throw new HttpError(400, 'BAD_REQUEST');", ''], [O, ' || at.toISOString().slice(0, 19) !== e.occurred_at.slice(0, 19)', ''], [O, 'ext && WATCHED_HOSTS.includes(new URL(g.canonicalUrl).hostname)', 'ext'],
  [O, "await spendDaily(c, 'captures', 1);", ''], [V17, "p_cost < 1 THEN RAISE", 'false THEN RAISE'], [V17, "'day:' || p_what || ':u' || app.uid()", "'day:' || p_what"], [O, "await spendDaily(c, 'events', rows.length);", "await spendDaily(c, 'events', 1);"],
  [GRD, 'full.startsWith(name); };', 'name === full; };'], [GRD, "if (/[$`]/.test(name) && w.some((x) => JUDGED.has(x)))", 'if (false)'], [GRD, "word += SUBST; has = true; } };", '} };'],
  [GRD, "args.some((a) => long(a, '--admin') || long(a, '--auto'))", 'false'], [GRD, "if (/(^|\\/)(rulesets|protection|actions\\/permissions)(\\/|$)/.test(path)) return", 'if (false) return'], [GRD, ".trim() === dir\n      && Object", '.trim() === dir || Object'], [GRD, "sh('git', ['config', 'core.hooksPath', dir]);", "sh('git', ['config', 'core.hooksPath', HOOKS_PATH]);"],
  [RS, "if (rank(ALERTS, g?.alerts_threshold)", 'if (false && rank(ALERTS, g?.alerts_threshold)'],
  [RAP, '.filter(ours);', ';'], [RAP, "if (`${basename(inner)}.root` !== e.name || dirname(inner) !== dirname(root) || !ours(inner)) continue;", ''], [RAP, ' && (s.mode & 0o077) === 0', ''],
  [EXO, "if (env.NODE_ENV === 'production') throw", 'if (false) throw'], [EXO, "u.protocol !== 'https:' || ", ''],
  [SE, 'if (!(e instanceof ApiError && e.status === 401)) continue;', ''], [SE, 'if (t && !q.includes(t)) await keepUnsent([...q, t].slice(-10));', ''], [SE, '  await store.set(SHARES_OF, null);\n', ''], [APPX, 'of === who ? save : ask', 'save'],
  // Slice 6 recheck 2, nit 3: rules that had no planted bug.
  [SLOG, 'failed += j.repeats;', 'failed += 1;'], [SLOG, 'failLogged.set(j.type, m); ', ''], [S, 'if (minute === wideLast.minute) return;', ''], [S, 'bucketKey = null; throw e;', 'throw e;'],
  [H, 'await startSession(db, rep, Number(known), new Date(authTime * 1000));', 'await startSession(db, rep, Number(known));'],
  [MAPI, 'if (on && era === mine && queue.length < 200)', 'if (on && queue.length < 200)'], [MAPI, '  if (era !== mine) return;\n', ''],
  // The fixes of the independent review of slice 7, and the reviewer's own planted bugs that no test noticed (S7-M4, §6).
  [W, "if (name === 'PURGE_ENTITIES' && n * 2 >= ENTITY_PAGE)", 'if (false)'], [W, 'n * 2 >= ENTITY_PAGE', 'true'], [V18, 'least(next_run, now())', 'next_run'], [V18, 'last_error = left(p_note, 500)', 'last_error = NULL'],
  [W, "r.reason === 'REFUSED').length;", "r.reason === 'RATE_LIMITED').length;"], [W, "if (refused) log?.error({", 'if (false) log?.error({'], [W, 'topic: o.topic, refused, of: messages.length', 'topic: o.topic, refused, of: messages.length, token: messages[0]!.token'],
  ['apps/api/src/domain/refusedPushes.ts', 't.refused >= REFUSED_PAGE_MIN && ', ''], ['apps/api/src/domain/refusedPushes.ts', ' && t.refused * 2 >= t.answered', ''], [W, 'watch.paged(performance.now());', ''],
  ['apps/api/src/domain/refusedPushes.ts', ' || at - sum.at >= REFUSED_WINDOW_MS', ''], ['apps/api/src/domain/refusedPushes.ts', 'mostlyRefused(pass) ? { ...pass, from } : ', ''], ['apps/api/src/domain/refusedPushes.ts', 'from: sum.from } : owed;', 'from: sum.from } : null;'],
  ['apps/api/src/domain/refusedPushes.ts', 'at - pagedAt >= REFUSED_WINDOW_MS ? found : null', 'found'], ['apps/api/src/domain/refusedPushes.ts', 'owed = null; sum = null;', 'owed = null;'], [S, 'if (crossRead) req.session = null; // refused', '// refused'], [W, "if (!r.ok && r.reason === 'INVALID_TOKEN') await", 'if (!r.ok) await'],
  [GRD, 'pulls\\/\\d+\\/merge|merges', 'merges'], [GRD, ' || /\\bmutation\\b/i.test(literal(q))', ''], [GRD, '!queries.length || ', ''], [GRD, '/^@|[$`]/.test(q) || ', ''], [GRD, 'queries.some(', 'queries.slice(0, 1).some('], [GRD, ' || args.some((a) => /^--input/.test(a))) return', ') return'],
  [MAPI, 'if (queue.length) soon(); }', '}'], [MAPI, 'queue.unshift(...events); soon();', 'queue.unshift(...events);'], [MAPI, ' era++; clearTimeout(timer); timer = undefined;', ' era++;'], [UI, 'useEffect(() => () => clearTimeout(timer.current), []);', ''],
  [XP, "t.details?.error === 'MessageTooBig' ? 'REFUSED' : 'FAILED'", "'FAILED'"], [FEEDM, 'res.end(); setTimeout(() => res.destroy(), deps.streamCutMs ?? 10_000).unref();', 'res.end();'], [FEEDM, "res.on('error', () => stop.abort());", ''], [FEEDM, ' total--;', ''],
  [SLOG, 'await within(report(true));', 'await report(true);'], [H, "issuer: oidc.issuer, subject: claims.subject, authTime }", 'issuer: oidc.issuer, subject: claims.subject, authTime: Date.now() / 1000 }'],
  [V17, 'OR EXISTS (SELECT 1 FROM app.thread_messages x WHERE x.entity_id = p_entity)', ''], [V17, 'OR EXISTS (SELECT 1 FROM app.draft_inbox x WHERE x.entity_id = p_entity)', ''], [V17, 'OR EXISTS (SELECT 1 FROM app.draft_seen x WHERE x.entity_id = p_entity)', ''],
  [MIME, "MAX_SIGNATURES = 10;", 'MAX_SIGNATURES = 1000;'],
  // The recheck of slice 7: limits no test held (R-M2, R-L3), with the neighbours whose tests read the number they check.
  [RSN, 'MAX_AGE_MS = 3 * 24', 'MAX_AGE_MS = 365 * 24'], [RSN, 'MAX_AGE_MS = 3 * 24', 'MAX_AGE_MS = 2 * 24'], [RSN, 'MAX_AHEAD_MS = 3_600_000', 'MAX_AHEAD_MS = 7_200_000'],
  [MIN, 'RUN_MS = 45_000', 'RUN_MS = 3_600_000'], [MIN, 'MAIL_MS = 5_000', 'MAIL_MS = 50_000'], [MIN, 'KEEP_MS = 24 *', 'KEEP_MS = 72 *'], [MIN, "out = 'FAILED'; log.error(kindOf(e), 'a forwarded mail could not be put back or deleted');", "out = 'FAILED';"],
  [MIME, 'Number(m[9] ?? 0) > 59', 'Number(m[9] ?? 0) > 99'], [MIME, 'MAX_MAIL = 1024 * 1024', 'MAX_MAIL = 2048 * 1024'], [MIME, 'MAX_DEPTH = 5', 'MAX_DEPTH = 6'], [MIME, 'MAX_PARTS = 20', 'MAX_PARTS = 21'],
  [SHK, 'SHARE_MS = 5 * 60_000', 'SHARE_MS = 1440 * 60_000'], [SHK, 'MAX_NAMES = 1000', 'MAX_NAMES = 2000'], [W, 'onCall: onCall(detection.rota, to).primary', "onCall: ''"], ['apps/api/src/domain/refusedPushes.ts', 'REFUSED_WINDOW_MS = 15 *', 'REFUSED_WINDOW_MS = 60 *'],
  // How a catch is confirmed (R-M1), and a hook's failure told from a test's (R-L4).
  [MV, "if (planted === 'failed' && clean === 'passed') return v;", 'return v;'], [MV, "if (planted === 'failed' && clean === 'passed') return v;", "if (clean === 'passed') return v;"], [MV, "if (planted === 'failed' && clean === 'passed') return v;", "if (planted === 'failed') return v;"],
  [MV, 'const ROUNDS = 3;', 'const ROUNDS = 1;'], [MV, 'for (const alone of [true, false])', 'for (const alone of [true])'], [MV, "x.tests?.some((t) => t.status === 'skipped')", 'false'], [MV, "r.state === 'failed' && hook.has(said(r))", 'false'],
  [JDG, "code === 'planted' ? tryMutant(root, f, src, mutant, once) : once()", 'once()'], [MV, '...(JUDGE_FILES.some((f) => file.startsWith(f)) ? [] : [JUDGE_TEST])', ''], [MV, '(JUDGE_FILES.some((f) => file.startsWith(f)) ? [] : [JUDGE_TEST])', '[JUDGE_TEST]'], [JDG, "name.replaceAll(' ', '(?: > | )')", 'name'], [JDG, "t.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')", 't'],
  ['scripts/mutation-hooks/vitest.ts', '(r.errors?.length ?? 0) > hooks) return;', 'true) return;'], ['scripts/mutation-hooks/playwright.ts', 'if (hooks && r.errors.length <= hooks)', 'if (false)'], ['scripts/mutation-hooks/jest.mjs', '!event.test.errors.length || this.own.has(event.test)', 'true'],
  // The command guard's ordinary shell forms, GitHub writes, its own files, and the tools it judges (R-L1, R-L2).
  [GRD, "while (KEYWORDS.has(words[i] ?? '')) i++;", ''], [GRD, "words[0] === 'function' && words[2] === '{' ? 3 : 0", '0'], [GRD, "'timeout', 'gtimeout', 'caffeinate',", "'gtimeout',"], [GRD, "if (/^g?timeout$/.test(prefix ?? '')", 'if (false'],
  [GRD, 'end(); redirect = arrow;', 'end();'], [GRD, "if (/^(\\d+|\\{\\w+\\})$/.test(word)) { word = ''; has = false; }", ''], [GRD, "if (SHELL.test(words[afterPrefixes(words)] ?? '')) out.push(...given.map(literal).flatMap(commands));", ''], [GRD, "if (base(w[at] ?? '') === 'find') {", 'if (false) {'], [GRD, "if (w[at] === 'eval')", "if (w[0] === 'eval')"],
  [GRD, "if (/[$`]|\\/$|^$/.test(path)) return", 'if (false) return'], [GRD, '/[$`]|\\/$|^$/.test(path)', '/[$`]/.test(path)'], [GRD, "if (/(^|\\/)git\\/refs(\\/|$)/.test(path)) return", 'if (false) return'], [GRD, ".replace(/[?#].*$/s, '')", ''], [GRD, 'return decodeURIComponent(path);', 'return path;'],
  [GRD, "if (args[0] === 'alias' &&", 'if (false &&'], [GRD, "if (/^(curl|wget)$/.test(name) &&", 'if (false &&'], [GRD, ' ?? ownRefusal(w);', ';'], [GRD, "else if (redirect.includes('>')) out.push(['>', word]);", ''], [GRD, 'p === own[i] || matchesGlob(own[i]!, p)', 'p === own[i]'], [GRD, "'.git/echo-hooks/guards.mts', '.git/echo-hooks/pre-commit', '.git/echo-hooks/pre-push'", "'.git/echo-hooks/guards.mts'"], [GRD, 'ownFile(a, true)', 'ownFile(a, false)'], [GRD, "if (git && name !== 'rm' && name !== 'mv') return null;", 'if (git) return null;'],
  [GRD, '[into, ...from.map((f) => `${into}/${base(f)}`)]', '[into]'],
  // F2 and R2-L1: what the shell works out at run time is refused; what it takes as it is passes.
  [GRD, "if (c === '$' && (line[i + 1] === \"'\" || line[i + 1] === '\"')) {", 'if (false) {'], [GRD, "else if (quote === \"'\") word += lit(c);", "else if (quote === \"'\") word += c;"],
  [GRD, "[/^([0-7]{1,3})/, 8]", "[/^(9)/, 8]"], [GRD, 'return [w, ...commands(literal(w[shell + 1]!))];', 'return [w, ...commands(w[shell + 1]!)];'], [GRD, 'JUDGED.has(sub) ? args.filter((_, i) => !message(i)) : opts', 'opts'],
  [GRD, 'args.filter((_, i) => !message(i))', 'args'], [GRD, 'queries.some((q) => /^@|[$`]/.test(q)', 'queries.some((q) => /^[@$`]/.test(q)'], [GRD, "if (unread !== undefined) return", 'if (false) return'], [GRD, "!args[i]!.includes(SPLIT) && ", ''], [GRD, "word += c === '$' ? `$${SPLIT}` : c;", 'word += c;'],
  // Final review 2, N2: text handed to a shell is read again with its real $, and every word of a judged command counts.
  [GRD, '[/^u([0-9a-fA-F]{1,4})/, 16], ', ''], [GRD, 'given.map(literal).flatMap(commands)', 'given.flatMap(commands)'], [GRD, "commands(literal(w.slice(at + 1).join(' ')))", "commands(w.slice(at + 1).join(' '))"],
  [GRD, "commands(literal([...split, ...w.slice(at)].join(' ')))", "commands([...split, ...w.slice(at)].join(' '))"], [GRD, "a === ':/')).map(literal);", "a === ':/'));"],
  [GRD, "'push', 'merge', 'rebase', 'config', 'checkout'", "'push', 'rebase', 'config', 'checkout'"], [GRD, "'merge', 'rebase', 'config', 'checkout', 'restore'", "'merge', 'config', 'checkout', 'restore'"],
  [GRD, "'restore', 'switch', 'reset', 'clean']", "'restore', 'reset', 'clean']"], [GRD, "'switch', 'reset', 'clean']", "'switch', 'reset']"],
  [GRD, "/^(-[a-zA-Z]*[mFC]|--message|--file|--reuse-message)$/.test(args[i - 1] ?? '')", "/^-/.test(args[i - 1] ?? '')"],
  // Final review 3 (R3-2) and its sweep: each guard rule no test held, where the bug lets a refused command through.
  [GRD, ", 'config', 'checkout'", ", 'checkout'"], [GRD, "'checkout', 'restore', 'switch'", "'checkout', 'switch'"], [GRD, "'sudo', 'doas', 'builtin'", "'sudo', 'builtin'"], [GRD, "'doas', 'builtin', 'xargs'", "'doas', 'xargs'"], [GRD, "'nice', 'stdbuf', 'timeout'", "'nice', 'timeout'"],
  [GRD, "'setsid', 'ionice', 'watch'", "'setsid', 'watch'"], [GRD, "gtimeout: new Set(['-k', '-s'])", "gtimeout: new Set(['-k'])"], [GRD, " Set(['-t', '-w'])", " Set(['-t'])"], [GRD, "Set(['-c', '-n', '-", "Set(['-n', '-"], [GRD, "'-c', '-n', '-p'])", "'-c', '-p'])"], [GRD, " Set(['-o', '-f'])", " Set(['-f'])"],
  [GRD, " Set(['-o', '-f'])", " Set(['-o'])"], [GRD, "n: '\\n', ", ''], [GRD, "t: '\\t', ", ''], [GRD, "'\\\\': '\\\\', ", ''], [GRD, '"\'": "\'", ', ''], [GRD, '\'"\': \'"\', ', ''], [GRD, '[/^U([0-9a-fA-F]{1,8})/, 16], ', ''], [GRD, "c === 'c' && i + 1 < line.length", 'false'], [GRD, '([0-9a-fA-F]{1,2})', '([0-9a-fA-F]{1,4})'],
  [GRD, '^([0-7]{1,3})', '^([0-7]{1,6})'], [GRD, ".replaceAll(LITERAL['`']!, '`')", ''], [GRD, '\'$`"\\\\\\n\'.includes(line[i + 1]!)', 'true'], [GRD, '\'$`"\\\\\\n\'.includes', '\'$"\\\\\\n\'.includes'], [GRD, '\'$`"\\\\\\n\'.includes', "'$`\\\\\\n'.includes"], [GRD, '\'$`"\\\\\\n\'.includes', '\'$`"\\n\'.includes'],
  [GRD, '&>>?|<<<', '<<<'], [GRD, '|>&|', '|'], [GRD, '|[<>])/', '|>)/'], [GRD, 'end(); redirect = arrow', "word = ''; has = false; redirect = arrow"], [GRD, "); redirect = '';\n", ');\n'], [GRD, "''; has = false; redirect", "''; redirect"], [GRD, "; redirect = ''; given", '; given'],
  [GRD, '({ words, word, has, redirect, given } ', '({words,has,redirect,given} '], [GRD, '({ words, word, has, redirect, given } ', '({words,word,has,redirect} '], [GRD, "') { flush(); outer", "') { outer"], [GRD, "if (c === '`') {", 'if (false) {'], [GRD, '(exec|ok)', '(exec)'], [GRD, "= ';' || y === '+')", "= '+')"],
  [GRD, " ';' || y === '+')", " ';')"], [GRD, "base(w[at] ?? '') =", 'w[at] ='], [GRD, 'message(i)) : opts)]', 'message(i)) : [])]'], [GRD, 'x) => /[$`]/.test(x', 'x) => /[$]/.test(x'], [GRD, 'if (/[$`]/.test(name', 'if (/[$]/.test(name'], [GRD, "sub === 'commit' && !args", '!args'],
  [GRD, 'existsSync(literal(a))', 'existsSync(a)'], [GRD, 'existsSync(literal(a)) || ', ''], [GRD, ".' || a === ':/'))", ".'))"], [GRD, 'bapi\\.github\\.com\\b/i', 'bapi\\.github\\.com\\b/'], [GRD, '|--request.*|--method', '|--method'], [GRD, '].*|--(data|json|form', '].*|--(json|form'],
  [GRD, 'data|json|form|upload-', 'data|json|upload-'], [GRD, 'form|upload-file|post', 'form|post'], [GRD, 'upload-file|post|body).*', 'upload-file|body).*'], [GRD, 'file|post|body).*)', 'file|post).*)'], [GRD, '[dFT]', '[dT]'], [GRD, '[dFT]', '[dF]'], [GRD, 'fF]|--field|--raw-field', 'fF]|--raw-field'],
  [GRD, '|--raw-field|--input', '|--input'], [GRD, '(?:-[fF]|--(?:raw-', '(?:--(?:raw-'], [GRD, '(?:-[fF]|--(?:raw-', '(?:-F|--(?:raw-'], [GRD, 'fF]|--(?:raw-)?field', 'fF]|--raw-field'], [GRD, 'fF]|--(?:raw-)?field', 'fF]|--field'], [GRD, '=(.*)$/s.exec(a)', '=(.*)$/.exec(a)'],
  [GRD, '/[$`]|\\/$|^$/.test(', '/[$]|\\/$|^$/.test('], [GRD, '(method|field|raw-field', '(field|raw-field'], [GRD, 'method|field|raw-field', 'method|raw-field'], [GRD, 'field|raw-field|header', 'field|header'], [GRD, 'field|header|preview', 'field|preview'], [GRD, 'header|preview|jq|template', 'header|jq|template'],
  [GRD, 'preview|jq|template', 'preview|template'], [GRD, 'preview|jq|template|input', 'preview|jq|input'], [GRD, 'template|input|hostname', 'template|hostname'], [GRD, 'input|hostname|cache', 'input|cache'], [GRD, 'input|hostname|cache)', 'input|hostname)'], [GRD, '-[XfFHpqt]', '-[XfHpqt]'], [GRD, '-[XfFHpqt]', '-[XfFHqt]'],
  [GRD, '-[XfFHpqt]', '-[XfFHpt]'], [GRD, '-[XfFHpqt]', '-[XfFHpq]'], [GRD, 'rm|unlink|shred)$/', 'rm|unlink)$/'], [GRD, '^(cp|mv|ln|install|', '^(cp|mv|install|'], [GRD, 'mv|ln|install|rsync', 'mv|ln|rsync'], [GRD, 'ln|install|rsync)$/', 'ln|install)$/'], [GRD, "'string' || file === ''", "'string'"],
  // R2-L2: the tools that write a file may not write the guard's own.
  [GRD, 'if (EDITS.test(tool)) {', 'if (false) {'], [GRD, 'OWN.find((o) => real(o) === real(file)) ?? ownFile(file, false)', 'ownFile(file, false)'], [GRD, ' ?? input.tool_input?.notebook_path', ''], [GRD, "const EDITS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;", "const EDITS = /^(Write|Edit)$/;"],
  [GRD, "claude || exit 2' }", "claude' }"], [GRD, "matcher: 'Bash|Monitor|mcp__terminal__run_in_terminal|mcp__.*_git_.*'", "matcher: 'Bash'"], [GRD, 'if (git && !GIT_READS.has(git)) return', 'if (false) return'], [GRD, '/^(Bash|Monitor|mcp__terminal__run_in_terminal)$/', '/^Bash$/'],
  // A helper's parent that is already gone (R-L5), and two sweeps at once (nit 4).
  ['db/test/fixtures/with-parent.ts', 'Number(process.env.ECHO_PARENT_PID)', 'process.ppid'], [RAP, 'if (!mine) continue;', ''], [RAP, 'if (!by || same(by)) return null;', 'return null;'], [RAP, "{ flag: 'wx' }", '{}'], [RAP, '    renameSync(root, gone);\n    rmSync(gone,', '    rmSync(root,'], [RAP, ' || /^sweeper-\\d+\\.json$/.test(e)', ''],
];
// Vitest leaves apps/mobile out (vitest.config.ts) and no Vitest test imports it, so a mutation inside the phone app
// can only be caught by the phone's Jest suite; skipping Vitest for those saves minutes without losing a catch.
// A mutation is caught by its first failing test, so a run on mutated code stops there (--bail, as Stryker does by
// default); the baseline below runs every test on the unmodified code, with no bail.
/* Every child runs under one private root (db/test/reaper.ts): after each child the root is reaped, so a test
   process that a mutation crashed or hung cannot leave a Postgres server or a temp folder behind, and every way the
   runner ends (done, thrown, SIGINT, SIGTERM, SIGHUP) restores the file being mutated, stops the children and
   removes the root. Each mutant is journalled in the root before it is written, so after a hard kill (SIGKILL, the
   OOM killer) the next runner's start puts the file back (sweepStale, review of Wave 5A slices 1 to 3, M4). */
const ROOT = guardRoot();
const child = async (cmd: string, args: string[], opts: Parameters<typeof sh>[2] = {}) => { try { return await sh(cmd, args, opts); } finally { reap(ROOT); } };
/* A planted bug is caught only by a test that fails on it, fails on it again, and passes without it; the run names that
   test and prints both answers (judge.ts). */
const { vitest, jest, browser, tried } = judgeIn(ROOT);
const judge = async (file: string): Promise<Verdict> => {
  if (file.startsWith('apps/mobile/')) return jest();
  const v = await vitest(file);
  return v.caught ? v : jest();
};
const good = (v: Verdict): boolean => !v.caught && v.why === 'every test passed';
/* Changes that cannot alter any behaviour, one for each way a planted bug is judged. They must survive on every run: if
   one is "caught", something fails on any edit at all and no count can be believed, so the run stops (S7-H2). */
const HARMLESS: [file: string, from: string, to: string, browser?: true][] = [
  [RSN, 'Did this mail really come from', 'Did this letter really come from'],
  [V17, '-- 1. The security log\'s retention', '-- 1. The security journal\'s retention'],
  [MAPI, '/* Telemetry. Nothing', '/* The telemetry. Nothing'],
  ['apps/web/build.ts', '// The service worker\'s cache', '// The service worker\'s own cache', true],
];
// MUTATE_DRY=1 lists the defined count and any mutation whose text is no longer in its file, without running tests.
if (process.env.MUTATE_DRY === '1') {
  const MODS = ['identity/http', 'identity/auth', 'privacy/http', 'ingestion/http', 'feed/http', 'safety/http', 'taste-graph/http', 'release/http'].map((m) => `apps/api/src/modules/${m}.ts`);
  const missing = [...M, ...HARMLESS].filter(([f, from]) => !(f === O ? MODS : [f]).some((x) => { try { return readFileSync(x, 'utf8').includes(from); } catch { return false; } }));
  // A mutated SQL function body that a later migration re-creates never runs, so it would survive in CI.
  const shadowed = M.filter((m) => !missing.includes(m) && shadowedBy(m[0], m[1]) !== null);
  // A planted bug whose text holds an action pinned by SHA goes stale on Dependabot's next bump of that action, and
  // mutations-fresh then fails every such pull request (PR 1 and 2, run 47918472523): anchor on other lines.
  const pinned = M.filter((m) => !missing.includes(m) && !shadowed.includes(m) && /@[0-9a-f]{40}\b/.test(m[1]));
  const stale = [...missing, ...shadowed, ...pinned];
  const why = (f: string, from: string) => shadowed.some((m) => m[0] === f && m[1] === from) ? ` (re-created in ${shadowedBy(f, from)})` : pinned.some((m) => m[0] === f && m[1] === from) ? ' (holds an action pin that Dependabot rewrites)' : '';
  console.log(`${M.length} mutations defined; ${stale.length} stale${stale.map(([f, from]) => `\n  ${f} :: ${from.slice(0, 90)}${why(f, from)}`).join('')}`);
  process.exit(stale.length ? 1 : 0);
}
// A suite that is already failing would "catch" everything.
// The baseline's own output is kept and printed if it fails: a re-run that passes would hide a flaky test.
{
  const base = [await child('npx', ['vitest', 'run'], { capture: true }), await child('npx', ['jest', '--ci'], { cwd: 'apps/mobile', capture: true })];
  if (base.some((r) => r.status !== 0)) {
    for (const r of base) if (r.status !== 0) console.error(r.out.split('\n').filter((l) => /FAIL|×|✕|●|Error|expected|Expected|Received|Test Files|Tests:?/.test(l)).slice(0, 200).join('\n'));
    throw new Error('the unmodified code must pass first');
  }
}
fingerprint(); // of the unmodified code, before any mutation is written
// MUTATE_FILTER=<regex> re-checks only matching mutations (file and text), e.g. after retargeting some.
const only = process.env.MUTATE_FILTER ? new RegExp(process.env.MUTATE_FILTER) : null;
// MUTATE_SHARD=i/n runs shard i of n (1-based), dealt by measured cost (scripts/mutation-shards.ts), so CI can split the
// run across machines that finish together.
const shard = /^(\d+)\/(\d+)$/.exec(process.env.MUTATE_SHARD ?? '');
const wanted = only ? M.filter(([f, from]) => only.test(`${f} ${from}`)) : M;
const run = shard ? deal(wanted, Number(shard[2]), JSON.parse(readFileSync(COSTS, 'utf8')))[Number(shard[1]) - 1] ?? [] : wanted;
// The browser tests this run relies on must pass on the unmodified code first, like the unit suites above.
const greps = [...new Set(run.map((m) => m[3]).filter((g): g is string => !!g))];
for (const [kind, gs] of [['web', greps.filter((g) => !g.startsWith(PHONE))], ['phone', greps.filter((g) => g.startsWith(PHONE)).map((g) => g.slice(PHONE.length))]] as const) {
  if (gs.length && !good(await browser(`${kind === 'phone' ? PHONE : ''}${gs.join('|')}`, false))) throw new Error(`the unmodified code must pass the ${kind} browser tests first: ${gs.join(' | ')}`);
}
let survived = 0;
const survivors: string[] = [];
/** The test that noticed each one. */
const caughtBy: { bug: string; by: string }[] = [];
/** What each planted bug took, for the next deal of the shards. */
const seconds: { group: string; key: string; s: number }[] = [];
// O ("ROUTES") means whichever HTTP module holds the text; the routes were split into modules in Wave 2A.
const MODULES = ['identity/http', 'identity/auth', 'privacy/http', 'ingestion/http', 'feed/http', 'safety/http', 'taste-graph/http', 'release/http'].map((m) => `apps/api/src/modules/${m}.ts`)
  .filter((m) => { try { readFileSync(m); return true; } catch { return false; } });
for (const [f, from, to, web] of HARMLESS) {
  const gs = greps.filter((g) => !g.startsWith(PHONE));
  if (web && !gs.length) continue;
  const src = readFileSync(f, 'utf8');
  const v = await tried(f, src.replace(from, () => to), () => web ? browser(gs.join('|'), false) : f.startsWith('apps/mobile/') ? jest() : vitest(f), web ? '' : undefined);
  if (!good(v)) throw new Error(`a harmless change to ${f} did not survive, so this run proves nothing: ${v.caught ? said(v.by) : v.why}`);
  console.log('harmless', f, ':: survived, as it must');
}
for (const planted of run) {
  const [where, from, to, grep] = planted, began = performance.now();
  const f = where === O ? (MODULES.find((m) => readFileSync(m, 'utf8').includes(from)) ?? MODULES[0]!) : where;
  const src = readFileSync(f, 'utf8');
  if (!src.includes(from)) { console.log('STALE   ', f, from); survived++; survivors.push(`STALE ${f} :: ${from.slice(0, 90)}`); continue; }
  const v = await tried(f, src.replace(from, () => to), () => grep ? browser(grep) : judge(f), grep);
  if (v.caught) { console.log('caught  ', f, '::', from.slice(0, 90), '\n          by', said(v.by)); caughtBy.push({ bug: `${f} :: ${from.slice(0, 90)}`, by: said(v.by) }); }
  else { survived++; survivors.push(`${f} :: ${from.slice(0, 90)} (${v.why})`); console.log('SURVIVED', f, '::', from.slice(0, 90), `\n          ${v.why}`); }
  seconds.push({ group: costGroup(planted), key: costKey(planted), s: (performance.now() - began) / 1000 });
}
// Builds back to the unmodified code.
if (greps.some((g) => !g.startsWith(PHONE))) await child('npm', ['run', 'build']);
if (greps.some((g) => g.startsWith(PHONE))) await child('npm', ['run', '-w', '@echo/mobile', 'export:web']);
console.log(`${run.length - survived}/${run.length} mutations caught, each confirmed${only ? ' (filtered)' : ''}${shard ? ` (shard ${shard[1]} of ${shard[2]})` : ''}`);
// Reports from another shard count can never complete a set with this one; remove them so they cannot mislead.
const keep = shard ? new RegExp(`^mutation-\\d+-of-${shard[2]}\\.json$`) : /^mutation\.json$/;
if (!only && existsSync(REPORTS)) for (const f of readdirSync(REPORTS)) if (/^mutation(-\d+-of-\d+)?\.json$/.test(f) && !keep.test(f)) rmSync(`${REPORTS}/${f}`);
// The fingerprint was taken before the first mutation, so it names the unmodified code.
writeReport(shard ? `mutation-${shard[1]}-of-${shard[2]}` : 'mutation', { total: run.length, caught: run.length - survived, survivors, caughtBy, filtered: Boolean(only), shard: shard ? [Number(shard[1]), Number(shard[2])] : null, defined: M.length, seconds });
if (survived) process.exitCode = 1;
