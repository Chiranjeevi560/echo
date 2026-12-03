/* The wave quality scorecard, computed only from results measured on this exact code (reports/*.json, each stamped
   with the source fingerprint by scripts/report.ts). A result that is missing, or was measured on other code, is
   shown as "not measured" and scores nothing; so is anything no tool here can measure (how the app feels in the
   hand, speed on a real phone). Nothing in this file is a typed-in score.
   node scripts/wave-score.ts                       print, and write reports/scorecard.md
   node scripts/wave-score.ts --write <wave>        also write docs/scorecards/<wave>.md
   node scripts/wave-score.ts --gate                exit 1 if any measured gate fails (npm run check uses this)
   node scripts/wave-score.ts --ci <run id>         read that GitHub Actions run's result with gh (GITHUB_RUN_ID in CI) */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprint, REPORTS } from './report.ts';

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const WAVE = arg('--write'), GATE = process.argv.includes('--gate'), CI = arg('--ci') ?? process.env.GITHUB_RUN_ID;
const FP = fingerprint();

type Json = ReturnType<typeof JSON.parse>; // output of several tools, read field by field below
const stale: string[] = [], missing: string[] = [];
/** A stamped report, or null if it is missing or was measured on different code. */
function report(name: string, ext = 'json'): Json | null {
  const f = `${REPORTS}/${name}.${ext}`;
  if (!existsSync(f)) { missing.push(f); return null; }
  const j = JSON.parse(readFileSync(f, 'utf8')) as Json;
  if (j.fingerprint !== FP) { stale.push(`${f} (measured on ${String(j.fingerprint)}, code is ${FP})`); return null; }
  return j;
}
/** Tool output written during a check run (no stamp of its own): trusted only if that run is current and complete. */
const check = report('check');
function fromCheck(name: string): Json | null {
  const f = `${REPORTS}/${name}.json`;
  if (!existsSync(f)) { missing.push(f); return null; }
  if (!check) { stale.push(`${f} (its check run is missing or was on other code)`); return null; }
  return JSON.parse(readFileSync(f, 'utf8')) as Json;
}
const axeLines = existsSync(`${REPORTS}/axe.jsonl`) ? readFileSync(`${REPORTS}/axe.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Json) : [];
const axe = axeLines.filter((l) => l.fingerprint === FP);
if (axeLines.length && !axe.length) stale.push(`${REPORTS}/axe.jsonl`);
const shardFiles = existsSync(REPORTS) ? readdirSync(REPORTS).filter((f) => /^mutation(-\d+-of-\d+)?\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')) : [];

const vitest = fromCheck('vitest'), jest = fromCheck('jest'), eslint = fromCheck('eslint'), eslintMobile = fromCheck('eslint-mobile'), audit = fromCheck('audit');
const pwRun = report('playwright-run'), pw = pwRun ? (existsSync(`${REPORTS}/playwright.json`) ? JSON.parse(readFileSync(`${REPORTS}/playwright.json`, 'utf8')) as Json : null) : null;
const plans = report('plans'), continuity = report('continuity'), bundle = report('bundle'), vitals = report('vitals'), bench = report('bench-ingest');
const native = report('native');
const mutations = shardFiles.map((f) => report(f)).filter((m): m is Json => m !== null && !m.filtered);

/* Flattened test results from each runner. */
type T = { name: string; status: 'passed' | 'failed' | 'skipped'; engine?: string; file: string };
const jestLike = (j: Json | null): T[] => !j ? [] : (j.testResults as Json[]).flatMap((f) => (f.assertionResults as Json[]).map((a) => ({
  name: a.fullName as string, file: String(f.name).replace(process.cwd() + '/', ''),
  status: a.status === 'passed' ? 'passed' : a.status === 'failed' ? 'failed' : 'skipped' }) as T));
const pwTests: T[] = [];
const walk = (s: Json, file: string): void => {
  for (const sp of (s.specs ?? []) as Json[]) for (const t of sp.tests as Json[])
    pwTests.push({ name: sp.title as string, engine: t.projectName as string, file: s.file ?? file,
      status: t.status === 'expected' || t.status === 'flaky' ? 'passed' : t.status === 'skipped' ? 'skipped' : 'failed' });
  for (const c of (s.suites ?? []) as Json[]) walk(c, s.file ?? file);
};
for (const s of (pw?.suites ?? []) as Json[]) walk(s, s.file as string);
const back = jestLike(vitest), mobile = jestLike(jest);
const all = [...back, ...mobile, ...pwTests];

/* Metrics. score: 0..100, or null when the thing was not measured. gate: a measured failure fails --gate. */
type M = { cat: string; name: string; value: string; target: string; score: number | null; gate?: boolean; pass?: boolean; source: string };
const metrics: M[] = [];
const add = (m: M) => metrics.push(m);
const pct = (n: number, d: number) => d ? Math.round(1000 * n / d) / 10 : 0;
const none = (cat: string, name: string, why: string, target = '') => add({ cat, name, value: `not measured: ${why}`, target, score: null, source: '' });
const tally = (ts: T[]) => ({ p: ts.filter((t) => t.status === 'passed').length, f: ts.filter((t) => t.status === 'failed').length, s: ts.filter((t) => t.status === 'skipped').length });
const suite = (cat: string, name: string, ts: T[] | null, source: string, why: string) => {
  if (!ts || !ts.length) return none(cat, name, why, 'all pass');
  const { p, f, s } = tally(ts);
  add({ cat, name, value: `${p} passed, ${f} failed${s ? `, ${s} skipped` : ''}`, target: 'all pass', score: pct(p, p + f), gate: true, pass: f === 0, source });
};
const named = (cat: string, name: string, re: RegExp, ts: T[], source: string, why: string) => {
  const hit = ts.filter((t) => re.test(t.name) || re.test(t.file));
  suite(cat, name, hit.length ? hit : null, source, why);
};

// Correctness
suite('Correctness', 'Backend, database, API and property tests (Vitest, Postgres 17)', vitest ? back : null, 'reports/vitest.json', 'run npm run check');
suite('Correctness', 'Phone unit and component tests (Jest)', jest ? mobile : null, 'reports/jest.json', 'run npm run check');
suite('Correctness', 'Browser tests (Playwright)', pw ? pwTests : null, 'reports/playwright.json', 'run npm run e2e');

// Test strength
{
  const shards = mutations.filter((m) => m.shard), full = mutations.find((m) => !m.shard);
  const n = shards[0]?.shard?.[1] as number | undefined;
  const complete = full ? [full] : n && shards.length === n && new Set(shards.map((m) => m.shard[0])).size === n ? shards : null;
  if (!complete) none('Test strength', 'Mutation kill rate', shards.length ? `only ${shards.length} of ${n} shards measured on this code` : 'run npm run mutate', '100%');
  else {
    const total = complete.reduce((a, m) => a + (m.total as number), 0), caught = complete.reduce((a, m) => a + (m.caught as number), 0);
    add({ cat: 'Test strength', name: 'Mutation kill rate (deliberate breakages caught)', value: `${caught} of ${total} (${pct(caught, total)}%)`, target: '100%', score: pct(caught, total), gate: true, pass: caught === total, source: complete.length > 1 ? `reports/mutation-*-of-${n}.json` : 'reports/mutation.json' });
  }
  // A skip is allowed only with a stated reason here; anything else counts against the suite.
  const ALLOWED: [RegExp, string][] = [[/pgvector|HNSW/i, 'needs the pgvector extension; required in CI'], [/screenshot/i, 'screenshot-only check, run by hand'], [/throttl|Core Web Vitals/i, 'CPU throttling exists only in Chromium']];
  const skipped = all.filter((t) => t.status === 'skipped');
  if (!vitest && !jest && !pw) none('Test strength', 'Skipped tests', 'no test results', 'none without a reason');
  else {
    const bad = skipped.filter((t) => !ALLOWED.some(([re]) => re.test(t.name)));
    add({ cat: 'Test strength', name: 'Skipped tests without a stated reason', value: `${skipped.length} skipped, ${bad.length} without a reason${bad.length ? `: ${bad.map((t) => t.name).slice(0, 5).join('; ')}` : ''}`,
      target: '0', score: bad.length ? Math.max(0, 100 - 25 * bad.length) : 100, gate: true, pass: bad.length === 0, source: 'test reports' });
  }
  const props = countIn(['packages', 'apps', 'db'], /fc\.assert\(/g, /\.test\.tsx?$/);
  add({ cat: 'Test strength', name: 'Property-based tests (fast-check assertions)', value: String(props), target: 'informational', score: null, source: 'test files' });
}

// Security
if (audit) {
  const v = (audit.metadata?.vulnerabilities ?? {}) as Json, hi = (v.high ?? 0) + (v.critical ?? 0);
  add({ cat: 'Security', name: 'Known high or critical vulnerabilities (npm audit)', value: `${hi} (${v.moderate ?? 0} moderate, ${v.low ?? 0} low)`, target: '0 high or critical', score: hi ? 0 : 100, gate: true, pass: hi === 0, source: 'reports/audit.json' });
} else none('Security', 'Known vulnerabilities (npm audit)', 'run npm run check', '0 high or critical');
if (eslint && eslintMobile) {
  const files = [...eslint as unknown as Json[], ...eslintMobile as unknown as Json[]];
  const rules = files.flatMap((f) => (f.messages as Json[]).filter((m) => m.severity === 2).map((m) => String(m.ruleId)));
  const arch = rules.filter((r) => /no-restricted-imports|boundar/.test(r)).length;
  add({ cat: 'Security', name: 'Architecture and commercial-firewall lint violations', value: String(arch), target: '0', score: arch ? 0 : 100, gate: true, pass: arch === 0, source: 'reports/eslint*.json' });
} else none('Security', 'Architecture and firewall lint', 'run npm run check', '0');
named('Security', 'Exploit tests: IDOR, forgery, injection, SSRF, replay, races, escalation', /IDOR|forg|origin|inject|XSS|SSRF|replay|race|lock|escalat|bypass|permission|someone else|another (person|user)|cannot read|step-up|rate limit|nonce/i, back.concat(pwTests), 'test reports', 'run npm run check');
if (continuity) {
  const t = continuity.tables as Json[];
  const ok = t.filter((r) => r.rls).length;
  add({ cat: 'Security', name: 'Person tables with row-level security forced', value: `${ok} of ${t.length}`, target: 'all', score: pct(ok, t.length), gate: true, pass: ok === t.length, source: 'reports/continuity.json' });
} else none('Security', 'Row-level security on person tables', 'run npm run check', 'all');

// Privacy
if (continuity) {
  const t = continuity.tables as Json[];
  for (const [name, ok] of [['in the export (app.export_me)', (r: Json) => r.exported], ['erased or unlinked on account deletion', (r: Json) => !String(r.deletion).startsWith('missing')],
    ['with a retention rule (age job or stated reason)', (r: Json) => r.retention !== 'missing'], ['named by an isolation or deletion test', (r: Json) => r.tested]] as const) {
    const n = t.filter(ok).length;
    add({ cat: 'Privacy', name: `Person tables ${name}`, value: `${n} of ${t.length}`, target: 'all', score: pct(n, t.length), gate: true, pass: n === t.length, source: 'reports/continuity.json' });
  }
  const kept = t.filter((r) => String(r.deletion).startsWith('kept')).map((r) => r.table);
  if (kept.length) add({ cat: 'Privacy', name: 'Tables kept after deletion by design (reason in continuity.test.ts)', value: kept.join(', '), target: 'informational', score: null, source: 'reports/continuity.json' });
} else for (const n of ['export', 'deletion', 'retention', 'isolation tests']) none('Privacy', `Person tables: ${n}`, 'run npm run check', 'all');
named('Privacy', 'Consent, Ghost Mode, Sec-GPC, block and mute tests', /ghost|GPC|consent|withdraw|block|mute|sensitive|erasure|export/i, back.concat(pwTests, mobile), 'test reports', 'run npm run check');

// Performance
if (plans) {
  const q = plans.queries as Json[], ok = q.filter((x) => x.ms < plans.budgetMs && !x.largeSeqScans.length && !x.jit);
  const worst = Math.max(...q.map((x) => x.ms as number));
  add({ cat: 'Performance', name: `Hot query plans at scale (${Object.entries(plans.rows as Json).map(([k, v]) => `${v} ${k}`).join(', ')})`, value: `${ok.length} of ${q.length} under ${plans.budgetMs} ms with no large sequential scan; slowest ${worst} ms`,
    target: `all under ${plans.budgetMs} ms`, score: pct(ok.length, q.length), gate: true, pass: ok.length === q.length, source: 'reports/plans.json' });
} else none('Performance', 'Hot query plans at scale', 'run npm run check', 'all under 50 ms');
if (bundle) {
  const over = Object.entries(bundle.gzipKB as Record<string, number>).filter(([k, v]) => v > bundle.budgetKB[k]);
  add({ cat: 'Performance', name: 'Web bundle, gzip', value: Object.entries(bundle.gzipKB as Json).map(([k, v]) => `${k} ${v} KB of ${bundle.budgetKB[k]}`).join(', '), target: 'within budget', score: over.length ? 0 : 100, gate: true, pass: !over.length, source: 'reports/bundle.json' });
} else none('Performance', 'Web bundle size', 'run npm run build', 'within budget');
if (vitals) {
  const b = vitals.budget as Json, ok = [vitals.lcp < b.lcp, vitals.inp < b.inp, vitals.cls < b.cls].filter(Boolean).length;
  add({ cat: 'Performance', name: `Core Web Vitals, ${vitals.profile}`, value: `LCP ${vitals.lcp} ms, INP ${vitals.inp} ms, CLS ${vitals.cls}`, target: `LCP < ${b.lcp}, INP < ${b.inp}, CLS < ${b.cls}`, score: pct(ok, 3), gate: true, pass: ok === 3, source: 'reports/vitals.json' });
} else none('Performance', 'Core Web Vitals (throttled)', 'run npm run e2e', 'LCP < 1800 ms, INP < 100 ms');
if (bench) add({ cat: 'Performance', name: 'Event ingest throughput (durable)', value: `${bench.eventsPerSecond} events/s, batch p99 ${bench.batchP99ms} ms (${bench.cpu})`, target: 'informational', score: null, source: 'reports/bench-ingest.json' });
else none('Performance', 'Event ingest throughput', 'run node scripts/bench-ingest.ts');
none('Performance', 'Speed on a real phone (cold start, scroll smoothness)', 'needs a device; Maestro flows are written for the owner\'s phones');

// Accessibility
if (axe.length) {
  const clean = axe.filter((a) => !a.violations.length).length, engines = [...new Set(axe.map((a) => a.engine))].join(', ');
  add({ cat: 'Accessibility', name: `axe WCAG 2.2 AA scans (${engines})`, value: `${clean} of ${axe.length} scans with no violation`, target: 'all clean', score: pct(clean, axe.length), gate: true, pass: clean === axe.length, source: 'reports/axe.jsonl' });
} else none('Accessibility', 'axe WCAG 2.2 AA scans', 'run npm run e2e', 'all clean');
named('Accessibility', 'Keyboard-only flows', /keyboard only/i, pwTests, 'reports/playwright.json', 'run npm run e2e');
named('Accessibility', 'Phone text at 200% size and dark mode', /200%|200 percent|font scale|fontScale/i, mobile, 'reports/jest.json', 'run npm run check');
none('Accessibility', 'VoiceOver and TalkBack', 'needs a person with a real screen reader');

// Reliability
if (check) add({ cat: 'Reliability', name: 'Check steps (matrix, OpenAPI, typecheck, lint, tests, build, audit)', value: (check.steps as Json[]).map((s) => `${s.step} ${s.ok ? 'ok' : 'FAILED'}`).join(', '), target: 'all ok', score: pct((check.steps as Json[]).filter((s) => s.ok).length, 9), gate: true, pass: Boolean(check.complete), source: 'reports/check.json' });
else none('Reliability', 'Check steps', 'run npm run check', 'all ok');
named('Reliability', 'Idempotency, outbox, offline replay, timeouts and retries', /idempot|outbox|replay|offline|timeout|retry|retries|shutdown|reconnect/i, all, 'test reports', 'run npm run check');
if (CI) {
  try {
    const r = JSON.parse(execFileSync('gh', ['run', 'view', CI, '--json', 'conclusion,status,jobs'], { encoding: 'utf8' })) as Json;
    const others = (r.jobs as Json[]).filter((j) => j.name !== 'scorecard'); // the job running this script is still going
    const ok = others.filter((j) => j.conclusion === 'success').length;
    add({ cat: 'Reliability', name: `GitHub Actions run ${CI}`, value: `${ok} of ${others.length} jobs green (${r.status}${r.conclusion ? `, ${r.conclusion}` : ''})`, target: 'all green', score: pct(ok, others.length), gate: false, pass: ok === others.length, source: 'gh run view' });
  } catch (e) { none('Reliability', `GitHub Actions run ${CI}`, `gh could not read it (${(e as Error).message.split('\n')[0]})`, 'all green'); }
} else none('Reliability', 'GitHub Actions run', 'pass --ci <run id>', 'all green');

// Integration
named('Integration', 'Port contract tests (real and in-memory adapters)', /ports?\.test|contract/i, back, 'reports/vitest.json', 'run npm run check');
if (pw) {
  const engines = ['chromium', 'firefox', 'webkit'].filter((e) => pwTests.some((t) => t.engine === e && t.status === 'passed') && !pwTests.some((t) => t.engine === e && t.status === 'failed'));
  add({ cat: 'Integration', name: 'Browser engines passing', value: engines.join(', ') || 'none', target: 'chromium, firefox, webkit', score: pct(engines.length, 3), gate: false, source: 'reports/playwright.json' });
} else none('Integration', 'Browser engines', 'run npm run e2e', 'chromium, firefox, webkit');
if (native) {
  const c = (native.checks as string[]).length, p = (native.problems as string[]).length;
  add({ cat: 'Integration', name: 'Native projects from expo prebuild (permissions, share targets, SQLCipher)', value: `${c} of ${c + p} checks pass${p ? `; failing: ${(native.problems as string[]).join('; ')}` : ''}`, target: 'all pass', score: pct(c, c + p), gate: true, pass: p === 0, source: 'reports/native.json' });
} else none('Integration', 'Native projects from expo prebuild', 'run node scripts/native-check.ts', 'all pass');
none('Integration', 'Native compile (Xcode and Gradle builds)', 'needs EAS or a macOS runner with Xcode; prebuild output is checked instead');
named('Integration', 'Phone app against the real API (web build)', /mobile\.spec/, pwTests, 'reports/playwright.json', 'run npm run e2e');
{
  const flows = existsSync('apps/mobile/.maestro') ? readdirSync('apps/mobile/.maestro').filter((f) => f.endsWith('.yaml')).length : 0;
  none('Integration', `Native flows on real phones (${flows} Maestro flows written)`, 'they run on the owner\'s iPhone and Android phone', 'all pass');
}

// Code health
if (check) {
  const ok = (s: string) => (check.steps as Json[]).some((x) => x.step === s && x.ok);
  for (const [s, label] of [['typecheck', 'Typecheck (API, web, extension, phone)'], ['openapi', 'OpenAPI spec matches the routes'], ['matrix', 'Mastery matrix scores match its rows']] as const)
    add({ cat: 'Code health', name: label, value: ok(s) ? 'pass' : 'not reached or failed', target: 'pass', score: ok(s) ? 100 : 0, gate: true, pass: ok(s), source: 'reports/check.json' });
} else none('Code health', 'Typecheck, OpenAPI, matrix', 'run npm run check', 'pass');
if (eslint && eslintMobile) {
  const files = [...eslint as unknown as Json[], ...eslintMobile as unknown as Json[]];
  const e = files.reduce((a, f) => a + (f.errorCount as number), 0), w = files.reduce((a, f) => a + (f.warningCount as number), 0);
  add({ cat: 'Code health', name: 'Lint errors and warnings', value: `${e} errors, ${w} warnings`, target: '0 errors', score: e ? 0 : Math.max(0, 100 - 2 * w), gate: true, pass: e === 0, source: 'reports/eslint*.json' });
}
{
  const todo = countIn(['apps', 'packages', 'db', 'scripts', 'e2e'], /\b(TODO|FIXME|XXX)\b/g, /\.(ts|tsx|sql|swift|kt|js)$/);
  add({ cat: 'Code health', name: 'TODO, FIXME or XXX left in code', value: String(todo), target: '0', score: todo ? 0 : 100, gate: true, pass: todo === 0, source: 'source scan' });
}
none('Code health', 'How the app feels in the hand', 'judged by a person on a device');

function countIn(dirs: string[], re: RegExp, file: RegExp): number {
  let n = 0;
  const visit = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'dist', 'dist-web', '.expo', 'ios', 'android'].includes(e.name)) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) visit(p); else if (file.test(e.name) && p !== 'scripts/wave-score.ts') n += (readFileSync(p, 'utf8').match(re) ?? []).length;
    }
  };
  for (const d of dirs) if (existsSync(d)) visit(d);
  return n;
}

/* Scores: a category is the mean of its measured metrics; the total is the mean of measured categories. */
const CATS = ['Correctness', 'Test strength', 'Security', 'Privacy', 'Performance', 'Accessibility', 'Reliability', 'Integration', 'Code health'];
const catScore = (c: string) => { const s = metrics.filter((m) => m.cat === c && m.score !== null).map((m) => m.score!); return s.length ? Math.round(10 * s.reduce((a, b) => a + b, 0) / s.length) / 10 : null; };
const scored = CATS.map(catScore).filter((x): x is number => x !== null);
const total = scored.length === CATS.length ? Math.round(10 * scored.reduce((a, b) => a + b, 0) / scored.length) / 10 : null;
const measured = metrics.filter((m) => m.score !== null).length, unmeasured = metrics.filter((m) => m.value.startsWith('not measured')).length;
const failed = metrics.filter((m) => m.gate && m.pass === false);
const head = (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const dirty = (() => { try { return execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== ''; } catch { return false; } })();

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const md = [
  `# Quality scorecard${WAVE ? `: ${WAVE}` : ''}`, '',
  `Computed by \`scripts/wave-score.ts\` from results measured on this code; nothing here is typed in. Commit \`${head}\`${dirty ? ' plus uncommitted changes' : ''}, source fingerprint \`${FP}\`, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. CI run: ${CI ?? 'none given'}.`, '',
  `**Overall ${total ?? `incomplete: ${scored.length} of ${CATS.length} categories measured`}${total === null ? '' : ' / 100'}** (${scored.length} of ${CATS.length} categories, ${measured} scored metrics, ${unmeasured} not measured). ${failed.length ? `**${failed.length} gate${failed.length > 1 ? 's' : ''} failing.**` : 'No measured gate is failing.'}`, '',
  '| Category | Score |', '|---|---|', ...CATS.map((c) => `| ${c} | ${catScore(c) ?? 'not measured'} |`), '',
  ...CATS.flatMap((c) => [`## ${c}`, '', '| Metric | Measured | Target | Score | Source |', '|---|---|---|---|---|',
    ...metrics.filter((m) => m.cat === c).map((m) => `| ${cell(m.name)} | ${cell(m.value)} | ${cell(m.target)} | ${m.score === null ? '—' : `${m.score}${m.pass === false ? ' ✗' : ''}`} | ${cell(m.source)} |`), '']),
  '## Results not counted', '', ...(stale.length || missing.length ? [...stale.map((s) => `- stale: ${s}`), ...[...new Set(missing)].map((s) => `- missing: ${s}`)] : ['- none']), '',
];
mkdirSync(REPORTS, { recursive: true });
writeFileSync(`${REPORTS}/scorecard.md`, md.join('\n'));
if (WAVE) { mkdirSync('docs/scorecards', { recursive: true }); writeFileSync(`docs/scorecards/${WAVE}.md`, md.join('\n')); }
console.log(`\nScorecard: ${total === null ? `incomplete (${scored.length} of ${CATS.length} categories)` : `${total} / 100`} (${measured} measured, ${unmeasured} not measured)${failed.length ? `; failing: ${failed.map((m) => m.name).join('; ')}` : ''}`);
console.log(CATS.map((c) => `  ${c.padEnd(14)} ${catScore(c) ?? 'not measured'}`).join('\n'));
if (WAVE) console.log(`Wrote docs/scorecards/${WAVE}.md`);
if (GATE && failed.length) process.exit(1);
