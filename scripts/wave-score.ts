/* The wave quality scorecard, computed only from results measured on this exact code (reports/*.json, each stamped
   with the source fingerprint by scripts/report.ts). Nothing in this file is a typed-in score.

   It fails closed (review of Wave 2B, finding 2). Every report a complete run must produce is expected: one that is
   missing, stale (measured on other code), filtered or incomplete scores 0 and fails --gate. Deleting a report that
   shows a failure can only lower the card. "Not measured" is kept for what no tool here can measure at all (speed
   on a real phone, screen readers, native compile, how the app feels in the hand), each listed by name.

   node scripts/wave-score.ts                       print, and write reports/scorecard.md (scope: full)
   node scripts/wave-score.ts --write <wave>        also write docs/scorecards/<wave>.md
   node scripts/wave-score.ts --gate                exit 1 if any gate fails, a missing expected report included
   node scripts/wave-score.ts --scope check         expect only what npm run check writes; the total is then partial
   node scripts/wave-score.ts --ci <run id>         read that GitHub Actions run with gh; it must be for the code being
                                                    scored (checked with git, never taken from the environment) and
                                                    include every job in ci.yml, all green
   node scripts/wave-score.ts --refresh-crosswalk <wave>
                                                    recompute only the crosswalk section of docs/scorecards/<wave>.md
                                                    from the matrix at HEAD (after the close-out moves controls);
                                                    every measured line is left as computed */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fingerprint, REPORTS } from './report.ts';
import { CHECK_REPORTS, digest, STEPS, testFiles } from './check-steps.ts';
import { crosswalkSection, mdCell, refreshCrosswalk, ATTACK, ciJobs, ciMetric, shardMetric, slowTimeout, completeMutationSet, countIn, headline, MARKER_WORDS, MARKERS, mergeOf, jestLike, pct, uncovered, type M, type T } from './score-rules.ts';

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const WAVE = arg('--write'), GATE = process.argv.includes('--gate'), CI = arg('--ci');
const REFRESH = arg('--refresh-crosswalk');
if (REFRESH) {
  // The note names the commit whose matrix was read, so a matrix or crosswalk with uncommitted changes is refused.
  if (execFileSync('git', ['status', '--porcelain', 'docs/DOMAIN_MASTERY_MATRIX.md', 'docs/BRIEF_CROSSWALK.md'], { encoding: 'utf8' }).trim()) throw new Error('commit the matrix and crosswalk first');
  const card = `docs/scorecards/${REFRESH}.md`, at = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim();
  const note = `Recomputed from the matrix at commit \`${at}\` on ${new Date().toISOString().slice(0, 10)} (\`--refresh-crosswalk\`); the measured sections above are unchanged.`;
  writeFileSync(card, refreshCrosswalk(readFileSync(card, 'utf8'), crosswalkSection(REFRESH, readFileSync('docs/BRIEF_CROSSWALK.md', 'utf8'), readFileSync('docs/DOMAIN_MASTERY_MATRIX.md', 'utf8'), note)));
  console.log(`Refreshed the crosswalk section of ${card}`);
  process.exit(0);
}
const SCOPE = arg('--scope') === 'check' ? 'check' : 'full';
if (WAVE && SCOPE !== 'full') throw new Error('a published card is always scored in full scope');
/** Is this report part of what this run must have produced? */
const expected = (name: string) => SCOPE === 'full' || CHECK_REPORTS.includes(name);
const FP = fingerprint();

type Json = ReturnType<typeof JSON.parse>; // output of several tools, read field by field below
const stale: string[] = [], missing: string[] = [];
/** Why a report could not be used, by report name; a metric that needed it says so in its row. */
const why = new Map<string, string>();
const refuse = (name: string, list: string[], text: string): null => { list.push(text); why.set(name, text); return null; };
/** Reads a JSON file; an unreadable one counts as missing (it can never pass as measured). */
function readJson(f: string, name: string): Json | null {
  try { return JSON.parse(readFileSync(f, 'utf8')) as Json; } catch (e) { return refuse(name, missing, `${f} (unreadable: ${(e as Error).message.split('\n')[0]})`); }
}
/** A stamped report, or null if it is missing, unreadable or was measured on different code. */
function report(name: string, ext = 'json'): Json | null {
  const f = `${REPORTS}/${name}.${ext}`;
  if (!existsSync(f)) return refuse(name, missing, f);
  const j = readJson(f, name);
  if (!j) return null;
  if (j.fingerprint !== FP) return refuse(name, stale, `${f} (measured on ${String(j.fingerprint)}, code is ${FP})`);
  return j;
}
/** Tool output written during a check run (no stamp of its own): trusted only if that run is current and complete. */
const check = report('check');
function fromCheck(name: string): Json | null {
  const f = `${REPORTS}/${name}.json`;
  if (!existsSync(f)) return refuse(name, missing, f);
  if (!check) return refuse(name, stale, `${f} (its check run is missing or was on other code)`);
  // Review of the fixes, finding 1: the check run recorded each output's SHA-256; a file rewritten since is not its.
  if ((check.outputs ?? {})[name] !== digest(f)) return refuse(name, stale, `${f} (not the file its check run wrote: changed since, or not recorded)`);
  return readJson(f, name);
}
const axeLines = (() => {
  if (!existsSync(`${REPORTS}/axe.jsonl`)) { refuse('axe', missing, `${REPORTS}/axe.jsonl`); return []; }
  try { return readFileSync(`${REPORTS}/axe.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Json); }
  catch (e) { refuse('axe', missing, `${REPORTS}/axe.jsonl (unreadable: ${(e as Error).message})`); return []; }
})();
const axe = axeLines.filter((l) => l.fingerprint === FP);
if (axeLines.length && axe.length !== axeLines.length) refuse('axe', stale, `${REPORTS}/axe.jsonl (${axeLines.length - axe.length} lines from other code)`);
const shardFiles = existsSync(REPORTS) ? readdirSync(REPORTS).filter((f) => /^mutation(-\d+-of-\d+)?\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')) : [];

const vitest = fromCheck('vitest'), jest = fromCheck('jest'), eslint = fromCheck('eslint'), eslintMobile = fromCheck('eslint-mobile'), audit = fromCheck('audit');
const pwRun = report('playwright-run');
const pw = (() => {
  if (!pwRun) return null;
  if (pwRun.filtered !== false) return refuse('playwright', stale, `${REPORTS}/playwright-run.json (a filtered run: some files, a grep or the last failures only)`);
  if (!existsSync(`${REPORTS}/playwright.json`)) return refuse('playwright', missing, `${REPORTS}/playwright.json`);
  return readJson(`${REPORTS}/playwright.json`, 'playwright');
})();
if (!pwRun) why.set('playwright', why.get('playwright-run') ?? 'no browser run');
const plans = report('plans'), continuity = report('continuity'), bundle = report('bundle'), vitals = report('vitals'), bench = report('bench-ingest');
const native = (() => { const n = report('native'); return n && n.prebuild !== true ? refuse('native', stale, `${REPORTS}/native.json (run with --no-prebuild: the native folders may come from older config)`) : n; })();
const mutations = shardFiles.map((f) => report(f)).filter((m): m is Json => m !== null && !m.filtered);

/* Flattened test results from each runner. */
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
const metrics: M[] = [];
// A metric that did not pass never shows 100 (review of the fixes, finding 6).
const add = (m: M) => metrics.push(m.pass === false && m.score !== null ? { ...m, score: Math.min(m.score, 99.9) } : m);
/** Something no tool here can measure (a phone in the hand, a screen reader). Listed, never scored. */
const none = (cat: string, name: string, reason: string, target = '') => add({ cat, name, value: `not measured: ${reason}`, target, score: null, source: '' });
/** A metric whose report should exist and does not (or cannot be used): 0 and a failing gate, unless this run's
    scope does not include that report, in which case it is left out and the total is marked partial. */
const absent = (cat: string, name: string, needs: string, how: string, target = '') => {
  if (!expected(needs)) return add({ cat, name, value: `outside this run (scope ${SCOPE})`, target, score: null, source: '' });
  add({ cat, name, value: `MISSING: ${why.get(needs) ?? `reports/${needs}`}; ${how}`, target, score: 0, gate: true, pass: false, source: `reports/${needs}` });
};
const tally = (ts: T[]) => ({ p: ts.filter((t) => t.status === 'passed').length, f: ts.filter((t) => t.status === 'failed').length, s: ts.filter((t) => t.status === 'skipped').length });
const suite = (cat: string, name: string, ts: T[] | null, source: string, needs: string, how: string) => {
  if (!ts) return absent(cat, name, needs, how, 'all pass');
  if (!ts.length) return add({ cat, name, value: 'no matching tests', target: 'all pass', score: 0, gate: true, pass: false, source });
  const { p, f, s } = tally(ts);
  add({ cat, name, value: `${p} passed, ${f} failed${s ? `, ${s} skipped` : ''}`, target: 'all pass', score: pct(p, p + f), gate: true, pass: f === 0, source });
};
const named = (cat: string, name: string, re: RegExp, ts: T[] | null, source: string, needs: string, how: string) => {
  suite(cat, name, ts && ts.filter((t) => re.test(t.name) || re.test(t.file)), source, needs, how);
};

// Correctness
/* Review of the fixes, finding 1: a Vitest or Jest report must have results for every test file its runner finds,
   as the browser run must for every spec; a report cut down to a few files is incomplete, not a pass. */
const whole = (cat: string, name: string, j: Json | null, runner: 'vitest' | 'jest', ts: T[], source: string) => {
  const gaps = j ? uncovered(j, testFiles(runner)) : [];
  if (gaps.length) add({ cat, name, value: `incomplete report: no results for ${gaps.length} test file${gaps.length > 1 ? 's' : ''} (${gaps.slice(0, 6).join(', ')}${gaps.length > 6 ? ', …' : ''})`, target: 'all pass', score: 0, gate: true, pass: false, source });
  else suite(cat, name, j ? ts : null, source, runner, 'run npm run check');
};
whole('Correctness', 'Backend, database, API and property tests (Vitest, Postgres 17)', vitest, 'vitest', back, 'reports/vitest.json');
whole('Correctness', 'Phone unit and component tests (Jest)', jest, 'jest', mobile, 'reports/jest.json');
// A browser run must cover every spec file on every engine it was asked for; anything less is incomplete.
const pwGaps = (() => {
  if (!pw || !pwRun) return [] as string[];
  const specs = readdirSync('e2e').filter((f) => f.endsWith('.spec.ts'));
  return [...(pwRun.engines as string[]).filter((e) => !pwTests.some((t) => t.engine === e)).map((e) => `no results for ${e}`),
    ...specs.filter((f) => !pwTests.some((t) => t.engine === 'chromium' && t.file.endsWith(f))).map((f) => `no chromium results for ${f}`)];
})();
if (pw && pwGaps.length) add({ cat: 'Correctness', name: 'Browser tests (Playwright)', value: `incomplete run: ${pwGaps.join('; ')}`, target: 'all pass', score: 0, gate: true, pass: false, source: 'reports/playwright.json' });
else suite('Correctness', 'Browser tests (Playwright)', pw ? pwTests : null, 'reports/playwright.json', 'playwright', 'run npm run e2e');

// Test strength
{
  /* Review finding 6: a set counts only if it is a full run, or shards 1..n of one n, all agreeing on how many
     mutations are defined, and their totals add up to exactly that many. Anything else is incomplete. */
  const set = completeMutationSet(mutations, why.get('mutation'));
  if (!set.ok) {
    if (!expected('mutation')) add({ cat: 'Test strength', name: 'Mutation kill rate', value: `outside this run (scope ${SCOPE})`, target: '100%', score: null, source: '' });
    else add({ cat: 'Test strength', name: 'Mutation kill rate', value: `MISSING: ${set.why}; run npm run mutate`, target: '100%', score: 0, gate: true, pass: false, source: 'reports/mutation*.json' });
  } else {
    const total = set.reports.reduce((a, m) => a + (m.total as number), 0), caught = set.reports.reduce((a, m) => a + (m.caught as number), 0);
    add({ cat: 'Test strength', name: 'Mutation kill rate (deliberate breakages caught)', value: `${caught} of ${total} (${pct(caught, total)}%)${set.reports.length > 1 ? ` in ${set.reports.length} shards` : ''}`, target: '100%', score: pct(caught, total), gate: true, pass: caught === total, source: set.reports.length > 1 ? `reports/mutation-*-of-${set.reports.length}.json` : 'reports/mutation.json' });
  }
  // A skip is allowed only with a stated reason here; anything else counts against the suite.
  // Each allowed skip names the runner and file it applies to (and the engines, for browsers), so another test
  // cannot borrow a reason by its name (review finding 11).
  const ALLOWED: { re: RegExp; file: RegExp; engine?: RegExp; reason: string }[] = [
    { re: /pgvector|HNSW/i, file: /^db\/test\/vector\.test\.ts$/, reason: 'needs the pgvector extension; required in CI' },
    { re: /throttl|Core Web Vitals/i, file: /(^|\/)web\.spec\.ts$/, engine: /^(firefox|webkit)$/, reason: 'CPU throttling exists only in Chromium' },
    { re: /^screenshots$/, file: /(^|\/)web\.spec\.ts$/, engine: /^chromium$/, reason: 'screenshot-only check, run by hand; skipped in CI' },
  ];
  const skipped = all.filter((t) => t.status === 'skipped');
  if (!vitest && !jest && !pw) absent('Test strength', 'Skipped tests without a stated reason', 'vitest', 'run npm run check', '0');
  else {
    const bad = skipped.filter((t) => !ALLOWED.some((a) => a.re.test(t.name) && a.file.test(t.file) && (a.engine ? a.engine.test(t.engine ?? '') : !t.engine)));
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
} else absent('Security', 'Known vulnerabilities (npm audit)', 'audit', 'run npm run check', '0 high or critical');
if (eslint && eslintMobile) {
  const files = [...eslint as unknown as Json[], ...eslintMobile as unknown as Json[]];
  const rules = files.flatMap((f) => (f.messages as Json[]).filter((m) => m.severity === 2).map((m) => String(m.ruleId)));
  const arch = rules.filter((r) => /no-restricted-imports|boundar/.test(r)).length;
  add({ cat: 'Security', name: 'Architecture and commercial-firewall lint violations', value: String(arch), target: '0', score: arch ? 0 : 100, gate: true, pass: arch === 0, source: 'reports/eslint*.json' });
} else absent('Security', 'Architecture and firewall lint', eslint ? 'eslint-mobile' : 'eslint', 'run npm run check', '0');
/* Review finding 8: whole words only, so "block", "clock" and "unlock" are not "lock", and a play counter's "replay"
   is not a replay attack. This counts tests whose names say they attack something; it is a pass rate over those
   tests, not proof that every route has each attack (gate 3 is checked per route in the wave review). */
named('Security', 'Tests named for an attack (IDOR, forgery, injection, SSRF, replayed requests, races, escalation)',
  ATTACK,
  vitest && pw ? back.concat(pwTests) : null, 'test reports', vitest ? 'playwright' : 'vitest', 'run npm run check and npm run e2e');
if (continuity) {
  const t = continuity.tables as Json[];
  const ok = t.filter((r) => r.rls).length;
  add({ cat: 'Security', name: 'Person tables with row-level security forced', value: `${ok} of ${t.length}`, target: 'all', score: pct(ok, t.length), gate: true, pass: ok === t.length, source: 'reports/continuity.json' });
} else absent('Security', 'Row-level security on person tables', 'continuity', 'run npm run check', 'all');

// Privacy
if (continuity) {
  const t = continuity.tables as Json[];
  for (const [name, ok] of [['in the export (app.export_me)', (r: Json) => r.exported], ['erased or unlinked on account deletion', (r: Json) => !String(r.deletion).startsWith('missing')],
    ['with a retention rule (age job or stated reason)', (r: Json) => r.retention !== 'missing'], ['named by the isolation and erasure suite (rls.test.ts)', (r: Json) => r.tested]] as const) {
    const n = t.filter(ok).length;
    add({ cat: 'Privacy', name: `Person tables ${name}`, value: `${n} of ${t.length}`, target: 'all', score: pct(n, t.length), gate: true, pass: n === t.length, source: 'reports/continuity.json' });
  }
  // Review finding 14: every table must be classified, and those holding a person's key briefly must be unreadable by
  // people, aged out by a job and named by the isolation suite.
  const brief = (continuity.brief ?? []) as Json[], unclassified = (continuity.unclassified ?? ['(report has no classification)']) as string[];
  const okBrief = brief.filter((b) => !b.readableByPeople && b.agedOut && b.tested).length;
  add({ cat: 'Privacy', name: 'Tables that hold a person\'s key briefly (rate limits, sign-in ceremonies): unreadable by people, aged out, tested', value: `${okBrief} of ${brief.length}${unclassified.length ? `; unclassified tables: ${unclassified.join(', ')}` : ''}`,
    target: 'all, and no table unclassified', score: unclassified.length ? 0 : pct(okBrief, brief.length), gate: true, pass: !unclassified.length && okBrief === brief.length, source: 'reports/continuity.json' });
  const kept = t.filter((r) => String(r.deletion).startsWith('kept')).map((r) => r.table);
  if (kept.length) add({ cat: 'Privacy', name: 'Tables kept after deletion by design (reason in continuity.test.ts)', value: kept.join(', '), target: 'informational', score: null, source: 'reports/continuity.json' });
} else for (const n of ['export', 'deletion', 'retention', 'isolation tests']) absent('Privacy', `Person tables: ${n}`, 'continuity', 'run npm run check', 'all');
named('Privacy', 'Consent, Ghost Mode, Sec-GPC, block, mute, export and erasure tests', /\b(ghost|GPC|consent\w*|withdraw\w*|block(s|ed|ing)?|mute(s|d)?|sensitive|erasure|erase[sd]?|export(s|ed)?|wipe[sd]?)\b/i,
  vitest && jest && pw ? back.concat(pwTests, mobile) : null, 'test reports', !vitest ? 'vitest' : !jest ? 'jest' : 'playwright', 'run npm run check and npm run e2e');

// Performance
if (plans) {
  const q = plans.queries as Json[], ok = q.filter((x) => x.ms < plans.budgetMs && !x.largeSeqScans.length && !x.jit);
  const worst = Math.max(...q.map((x) => x.ms as number));
  add({ cat: 'Performance', name: `Hot query plans at scale (${Object.entries(plans.rows as Json).map(([k, v]) => `${v} ${k}`).join(', ')})`, value: `${ok.length} of ${q.length} under ${plans.budgetMs} ms with no large sequential scan; slowest ${worst} ms`,
    target: `all under ${plans.budgetMs} ms`, score: pct(ok.length, q.length), gate: true, pass: ok.length === q.length, source: 'reports/plans.json' });
} else absent('Performance', 'Hot query plans at scale', 'plans', 'run npm run check', 'all under 50 ms');
if (bundle) {
  // Files with a budget are a gate; the web app's JavaScript has none (ADR 0014) and is shown as information only.
  const sizes = Object.entries(bundle.gzipKB as Record<string, number>), capped = sizes.filter(([k]) => bundle.budgetKB[k] !== undefined);
  const over = capped.filter(([k, v]) => v > bundle.budgetKB[k]);
  add({ cat: 'Performance', name: 'Stylesheet and extension script, gzip', value: capped.map(([k, v]) => `${k} ${v} KB of ${bundle.budgetKB[k]}`).join(', '), target: 'within budget', score: over.length ? 0 : 100, gate: true, pass: !over.length, source: 'reports/bundle.json' });
  const free = sizes.filter(([k]) => bundle.budgetKB[k] === undefined);
  if (free.length) add({ cat: 'Performance', name: 'Web JavaScript, gzip (speed budget instead, ADR 0014)', value: free.map(([k, v]) => `${k} ${v} KB`).join(', '), target: 'informational', score: null, source: 'reports/bundle.json' });
} else absent('Performance', 'Web bundle size', 'bundle', 'run npm run build', 'within budget');
if (vitals) {
  const b = vitals.budget as Json, ok = [vitals.lcp < b.lcp, vitals.inp < b.inp, vitals.cls < b.cls].filter(Boolean).length;
  add({ cat: 'Performance', name: `Core Web Vitals, ${vitals.profile}`, value: `LCP ${vitals.lcp} ms, INP ${vitals.inp} ms, CLS ${vitals.cls}`, target: `LCP < ${b.lcp}, INP < ${b.inp}, CLS < ${b.cls}`, score: pct(ok, 3), gate: true, pass: ok === 3, source: 'reports/vitals.json' });
} else absent('Performance', 'Core Web Vitals (throttled)', 'vitals', 'run npm run e2e', 'LCP < 1800 ms, INP < 100 ms');
if (bench) add({ cat: 'Performance', name: 'Event ingest throughput (durable)', value: `${bench.eventsPerSecond} events/s, batch p99 ${bench.batchP99ms} ms (${bench.cpu})`, target: 'informational', score: null, source: 'reports/bench-ingest.json' });
else none('Performance', 'Event ingest throughput', 'run node scripts/bench-ingest.ts');
none('Performance', 'Speed on a real phone (cold start, scroll smoothness)', 'needs a device; Maestro flows are written for the owner\'s phones');

// Accessibility
if (axe.length) {
  const clean = axe.filter((a) => !a.violations.length).length, engines = [...new Set(axe.map((a) => a.engine))].join(', ');
  add({ cat: 'Accessibility', name: `axe WCAG 2.2 AA scans (${engines})`, value: `${clean} of ${axe.length} scans with no violation`, target: 'all clean', score: pct(clean, axe.length), gate: true, pass: clean === axe.length, source: 'reports/axe.jsonl' });
} else absent('Accessibility', 'axe WCAG 2.2 AA scans', 'axe', 'run npm run e2e', 'all clean');
named('Accessibility', 'Keyboard-only flows', /keyboard only/i, pw ? pwTests : null, 'reports/playwright.json', 'playwright', 'run npm run e2e');
named('Accessibility', 'Phone text at 200% size and dark mode', /200%|200 percent|font scale|fontScale/i, jest ? mobile : null, 'reports/jest.json', 'jest', 'run npm run check');
none('Accessibility', 'VoiceOver and TalkBack', 'needs a person with a real screen reader');

// Reliability
// Scored against the steps a complete run has (check-steps.ts), never a fixed number (review finding 10).
if (check) {
  const ran = check.steps as Json[], ok = STEPS.filter(([name]) => ran.some((x) => x.step === name && x.ok)).length;
  add({ cat: 'Reliability', name: 'Check steps (matrix, OpenAPI, typecheck, lint, tests, build, audit)', value: `${ok} of ${STEPS.length} ok: ${ran.map((x) => `${x.step} ${x.ok ? 'ok' : 'FAILED'}`).join(', ')}`, target: 'all ok',
    score: pct(ok, STEPS.length), gate: true, pass: Boolean(check.complete) && ok === STEPS.length, source: 'reports/check.json' });
} else absent('Reliability', 'Check steps', 'check', 'run npm run check', 'all ok');
named('Reliability', 'Idempotency, outbox, offline replay, timeouts and retries', /idempot|outbox|replay|offline|timeout|retry|retries|shutdown|reconnect/i, vitest && jest ? all : null, 'test reports', vitest ? 'jest' : 'vitest', 'run npm run check');
/* Review finding 3: the run must be for the commit being scored and must include every job ci.yml defines. */
const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const HEAD = (() => { try { return git('rev-parse', 'HEAD'); } catch { return 'unknown'; } })();
const MERGE_OF = mergeOf();
if (CI && SCOPE === 'full') {
  try {
    const r = JSON.parse(execFileSync('gh', ['run', 'view', CI, '--json', 'conclusion,status,jobs,headSha,event'], { encoding: 'utf8' })) as Json;
    add(ciMetric(CI, r, HEAD, ciJobs(readFileSync('.github/workflows/ci.yml', 'utf8')), MERGE_OF));
    add(shardMetric(CI, r, slowTimeout(readFileSync('.github/workflows/ci.yml', 'utf8'))));
  } catch (e) { add({ cat: 'Reliability', name: `GitHub Actions run ${CI}`, value: `MISSING: gh could not read it (${(e as Error).message.split('\n')[0]})`, target: 'all green', score: 0, gate: true, pass: false, source: 'gh run view' }); }
} else if (SCOPE === 'full') add({ cat: 'Reliability', name: 'GitHub Actions run', value: 'MISSING: pass --ci <run id> (a published card names the run it came from)', target: 'all green', score: 0, gate: WAVE !== undefined, pass: false, source: '' });
else add({ cat: 'Reliability', name: 'GitHub Actions run', value: `outside this run (scope ${SCOPE})`, target: 'all green', score: null, source: '' });

// Integration
named('Integration', 'Port contract tests (real and in-memory adapters)', /ports?\.test|contract/i, vitest ? back : null, 'reports/vitest.json', 'vitest', 'run npm run check');
if (pw) {
  const engines = ['chromium', 'firefox', 'webkit'].filter((e) => pwTests.some((t) => t.engine === e && t.status === 'passed') && !pwTests.some((t) => t.engine === e && t.status === 'failed'));
  add({ cat: 'Integration', name: 'Browser engines passing', value: engines.join(', ') || 'none', target: 'chromium, firefox, webkit', score: pct(engines.length, 3), gate: WAVE !== undefined, pass: engines.length === 3, source: 'reports/playwright.json' });
} else absent('Integration', 'Browser engines', 'playwright', 'run npm run e2e', 'chromium, firefox, webkit');
if (native) {
  const c = (native.checks as string[]).length, p = (native.problems as string[]).length;
  add({ cat: 'Integration', name: 'Native projects from expo prebuild (permissions, share targets, SQLCipher)', value: `${c} of ${c + p} checks pass${p ? `; failing: ${(native.problems as string[]).join('; ')}` : ''}`, target: 'all pass', score: pct(c, c + p), gate: true, pass: p === 0, source: 'reports/native.json' });
} else absent('Integration', 'Native projects from expo prebuild', 'native', 'run node scripts/native-check.ts', 'all pass');
none('Integration', 'Native compile (Xcode and Gradle builds)', 'needs EAS or a macOS runner with Xcode; prebuild output is checked instead');
named('Integration', 'Phone app against the real API (web build)', /mobile\.spec/, pw ? pwTests : null, 'reports/playwright.json', 'playwright', 'run npm run e2e');
{
  const flows = existsSync('apps/mobile/.maestro') ? readdirSync('apps/mobile/.maestro').filter((f) => f.endsWith('.yaml')).length : 0;
  none('Integration', `Native flows on real phones (${flows} Maestro flows written)`, 'they run on the owner\'s iPhone and Android phone', 'all pass');
}

// Code health
if (check) {
  const ok = (s: string) => (check.steps as Json[]).some((x) => x.step === s && x.ok);
  for (const [s, label] of [['typecheck', 'Typecheck (API, web, extension, phone)'], ['openapi', 'OpenAPI spec matches the routes'], ['matrix', 'Mastery matrix scores match its rows']] as const)
    add({ cat: 'Code health', name: label, value: ok(s) ? 'pass' : 'not reached or failed', target: 'pass', score: ok(s) ? 100 : 0, gate: true, pass: ok(s), source: 'reports/check.json' });
} else absent('Code health', 'Typecheck, OpenAPI, matrix', 'check', 'run npm run check', 'pass');
if (!eslint || !eslintMobile) absent('Code health', 'Lint errors and warnings', eslint ? 'eslint-mobile' : 'eslint', 'run npm run check', '0 errors');
if (eslint && eslintMobile) {
  const files = [...eslint as unknown as Json[], ...eslintMobile as unknown as Json[]];
  const e = files.reduce((a, f) => a + (f.errorCount as number), 0), w = files.reduce((a, f) => a + (f.warningCount as number), 0);
  add({ cat: 'Code health', name: 'Lint errors and warnings', value: `${e} errors, ${w} warnings`, target: '0 errors', score: e ? 0 : Math.max(0, 100 - 2 * w), gate: true, pass: e === 0, source: 'reports/eslint*.json' });
}
{
  const todo = countIn(['apps', 'packages', 'db', 'scripts', 'e2e'], MARKERS, /\.(ts|tsx|sql|swift|kt|kts|java|m|mm|js|mjs)$/);
  add({ cat: 'Code health', name: `${MARKER_WORDS.join(', ')} left in code`, value: String(todo), target: '0', score: todo ? 0 : 100, gate: true, pass: todo === 0, source: 'source scan' });
}
none('Code health', 'How the app feels in the hand', 'judged by a person on a device');


/* Scores: a category is the mean of its measured metrics; the total is the mean of measured categories. */
const CATS = ['Correctness', 'Test strength', 'Security', 'Privacy', 'Performance', 'Accessibility', 'Reliability', 'Integration', 'Code health'];
const failed = metrics.filter((m) => m.gate && m.pass === false);
// Never rounded up, and never 100 while a gate in it fails (review of the fixes, finding 6).
const catScore = (c: string) => { const s = metrics.filter((m) => m.cat === c && m.score !== null).map((m) => m.score!); return s.length ? headline(s, failed.some((m) => m.cat === c)) : null; };
const scored = CATS.map(catScore).filter((x): x is number => x !== null);
// Only a full-scope card has a total; in full scope every category has a score, since a missing report scores 0.
const total = SCOPE === 'full' && scored.length === CATS.length ? headline(scored, failed.length > 0) : null;
const measured = metrics.filter((m) => m.score !== null).length, unmeasured = metrics.filter((m) => m.value.startsWith('not measured')).length;
const head = HEAD.slice(0, 7);
const dirty = (() => { try { return execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== ''; } catch { return false; } })();

const cell = mdCell;
const md = [
  `# Quality scorecard${WAVE ? `: ${WAVE}` : ''}`, '',
  `Computed by \`scripts/wave-score.ts\` from results measured on this code; nothing here is typed in. Commit \`${head}\`${dirty ? ' plus uncommitted changes' : ''}, source fingerprint \`${FP}\`, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. CI run: ${CI ?? 'none given'}.`, '',
  `**Overall ${total ?? (SCOPE === 'full' ? `incomplete: ${scored.length} of ${CATS.length} categories measured` : `partial (scope ${SCOPE}): no total`)}${total === null ? '' : ' / 100'}** (${scored.length} of ${CATS.length} categories, ${measured} scored metrics, ${unmeasured} not measured). ${failed.length ? `**${failed.length} gate${failed.length > 1 ? 's' : ''} failing.**` : 'No measured gate is failing.'}`, '',
  '| Category | Score |', '|---|---|', ...CATS.map((c) => `| ${c} | ${catScore(c) ?? 'not measured'} |`), '',
  ...CATS.flatMap((c) => [`## ${c}`, '', '| Metric | Measured | Target | Score | Source |', '|---|---|---|---|---|',
    ...metrics.filter((m) => m.cat === c).map((m) => `| ${cell(m.name)} | ${cell(m.value)} | ${cell(m.target)} | ${m.score === null ? '—' : `${m.score}${m.pass === false ? ' ✗' : ''}`} | ${cell(m.source)} |`), '']),
  ...(WAVE ? crosswalkSection(WAVE, readFileSync('docs/BRIEF_CROSSWALK.md', 'utf8'), readFileSync('docs/DOMAIN_MASTERY_MATRIX.md', 'utf8')) : []),
  '## Results not counted', '', ...(stale.length || missing.length ? [...stale.map((s) => `- stale: ${s}`), ...[...new Set(missing)].map((s) => `- missing: ${s}`)] : ['- none']), '',
];
mkdirSync(REPORTS, { recursive: true });
writeFileSync(`${REPORTS}/scorecard.md`, md.join('\n'));
if (WAVE) { mkdirSync('docs/scorecards', { recursive: true }); writeFileSync(`docs/scorecards/${WAVE}.md`, md.join('\n')); }
console.log(`\nScorecard${SCOPE === 'full' ? '' : ` (scope ${SCOPE})`}: ${total === null ? `no total (${scored.length} of ${CATS.length} categories)` : `${total} / 100`} (${measured} measured, ${unmeasured} not measured)${failed.length ? `; failing: ${failed.map((m) => m.name).join('; ')}` : ''}`);
console.log(CATS.map((c) => `  ${c.padEnd(14)} ${catScore(c) ?? 'not measured'}`).join('\n'));
if (WAVE) console.log(`Wrote docs/scorecards/${WAVE}.md`);
if (GATE && failed.length) process.exit(1);

