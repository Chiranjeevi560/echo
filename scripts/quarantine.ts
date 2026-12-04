/* Browser-test quarantine (ADR 0016), in the manner of Chromium's TestExpectations: a test that fails in one engine for
   a reason outside this codebase leaves that engine's blocking CI project, keeps running in a non-blocking job, and
   comes back when the cause is gone. Never a skip, a retry or a loosened assertion.

   --check            (npm run check) the registry e2e/quarantine.json is valid: every entry has a bug link that
                      resolves, at most 90 days from start to expiry and is not expired, and every @quarantine- tag in
                      a spec has an entry.
   --ci <engine> <f>  (CI quarantine job) reads the Playwright JSON report <f> of that engine's quarantined tests:
                      counts runs, passes and known crashes; fails on any other error or when nothing ran; and says
                      "remove quarantine" when a newer browser than the recorded one passes 20 of 20. */
import { appendFileSync, existsSync, globSync, readFileSync } from 'node:fs';
import { writeReport } from './report.ts';

/** knownStack: a frame the known failure's stack must contain, so the same message from elsewhere in the test is not
    counted as the known bug. knownCrashRate: the highest rate recorded in the bug entry; a run above it warns
    (review of Wave 2C, finding 11). */
export type Entry = { tag: string; engine: string; spec: string; test: string; bug: string; knownError: string; knownStack: string; knownCrashRate: number; browserVersion: string; since: string; expires: string };
export const MAX_DAYS = 90, CLEAN_RUNS = 20;
const ENGINES = ['chromium', 'firefox', 'webkit'];
const TAG = /^@quarantine-(chromium|firefox|webkit)-[a-z0-9]+(?:-[a-z0-9]+)*$/, USED = /@quarantine-[a-z0-9-]+/g;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (d: string): number => (DATE.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN);

/** What is wrong with the registry on `today` (YYYY-MM-DD). `read` returns a file's text, or null if it is missing;
    `specs` maps each spec file to its text. */
export function registryErrors(entries: Entry[], today: string, read: (f: string) => string | null, specs: Record<string, string>): string[] {
  const errors: string[] = [], tags = new Set<string>();
  for (const e of entries) {
    const t = e.tag ?? '(no tag)';
    if (!TAG.test(t)) { errors.push(`${t}: a tag is @quarantine-<chromium|firefox|webkit>-<name>`); continue; }
    if (tags.has(t)) errors.push(`${t}: listed twice`);
    tags.add(t);
    if (!ENGINES.includes(e.engine) || !t.startsWith(`@quarantine-${e.engine}-`)) errors.push(`${t}: engine "${e.engine}" does not match the tag`);
    const bug = /^(docs\/(?:[\w-]+\/)*[\w-]+\.md)#([a-z0-9-]+)$/.exec(e.bug ?? '');
    if (!bug) errors.push(`${t}: needs a bug link docs/<file>.md#<anchor>`);
    else if (!(read(bug[1]!) ?? '').includes(`id="${bug[2]}"`)) errors.push(`${t}: bug link ${e.bug} does not resolve (no id="${bug[2]}" in ${bug[1]})`);
    if (!e.knownError?.trim()) errors.push(`${t}: needs the known error text`);
    if (!e.knownStack?.trim()) errors.push(`${t}: needs a stack frame the known error happens in`);
    if (!(typeof e.knownCrashRate === 'number' && e.knownCrashRate > 0 && e.knownCrashRate <= 1)) errors.push(`${t}: needs the crash rate recorded in the bug entry, above 0 and at most 1`);
    if (!/^\d+(\.\d+)*$/.test(e.browserVersion ?? '')) errors.push(`${t}: needs the browser version it was seen on`);
    if (!e.test?.trim()) errors.push(`${t}: needs the test title`);
    const spec = specs[e.spec];
    if (spec === undefined) errors.push(`${t}: spec ${e.spec} not found`);
    else if (!spec.split('\n').some((l) => l.includes(`test('${e.test} `) && l.includes(` ${t}`))) errors.push(`${t}: no test "${e.test}" carries the tag in ${e.spec}`);
    const since = day(e.since), expires = day(e.expires), now = day(today);
    if (Number.isNaN(since) || Number.isNaN(expires)) { errors.push(`${t}: since and expires must be YYYY-MM-DD dates`); continue; }
    if (expires <= since) errors.push(`${t}: expires ${e.expires} is not after ${e.since}`);
    if (expires - since > MAX_DAYS * 86_400_000) errors.push(`${t}: expires ${e.expires} is more than ${MAX_DAYS} days after ${e.since}`);
    if (now >= expires) errors.push(`${t}: quarantine expired on ${e.expires}; fix the cause, or the owner renews it in a new ADR with a new bug check`);
  }
  for (const [f, text] of Object.entries(specs)) for (const used of new Set(text.match(USED) ?? [])) if (!tags.has(used)) errors.push(`${f}: ${used} is used but has no entry in e2e/quarantine.json`);
  return errors;
}

type Result = { status: string; error?: { message?: string; stack?: string }; errors?: { message?: string; stack?: string }[]; annotations?: { type: string; description?: string }[] };
type Spec = { title: string; tags?: string[]; tests: { annotations?: { type: string; description?: string }[]; results: Result[] }[] };
type Suite = { specs?: Spec[]; suites?: Suite[] };
export type Summary = { tag: string; runs: number; passed: number; crashed: number; other: string[]; versions: string[] };

/** Counts the quarantined test's runs in a Playwright JSON report. */
export function summarize(report: { suites?: Suite[] }, e: Entry): Summary {
  const s: Summary = { tag: e.tag, runs: 0, passed: 0, crashed: 0, other: [], versions: [] };
  const versions = new Set<string>();
  const walk = (suite: Suite): void => {
    for (const spec of suite.specs ?? []) {
      if (!spec.title.includes(e.tag) && !(spec.tags ?? []).includes(e.tag.slice(1)) && !(spec.tags ?? []).includes(e.tag)) continue;
      for (const t of spec.tests) for (const r of t.results) {
        s.runs++;
        for (const a of [...(t.annotations ?? []), ...(r.annotations ?? [])]) if (a.type === 'browser-version' && a.description) versions.add(a.description);
        if (r.status === 'passed') { s.passed++; continue; }
        const msg = [r.error?.message, ...(r.errors ?? []).map((x) => x.message)].filter(Boolean).join('\n');
        const stack = [r.error?.stack, ...(r.errors ?? []).map((x) => x.stack)].filter(Boolean).join('\n');
        if (r.status === 'failed' && msg.includes(e.knownError) && stack.includes(e.knownStack)) s.crashed++;
        else s.other.push(`${r.status}: ${msg.split('\n')[0] || '(no message)'}${msg.includes(e.knownError) ? ` (not in ${e.knownStack})` : ''}`);
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  s.versions = [...versions].sort();
  return s;
}

const newer = (a: string, b: string): boolean => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export const rate = (s: Summary): number => (s.runs ? Math.round((s.crashed / s.runs) * 100) / 100 : 0);

/** The job's verdict: it fails on an error other than the known one, or when the test did not run. */
export function verdict(s: Summary, e: Entry): { fail: boolean; lines: string[] } {
  const lines = [`${s.tag}: ${s.runs} runs, ${s.passed} passed, ${s.crashed} known crashes ("${e.knownError}" in ${e.knownStack}; rate ${rate(s)}, recorded ${e.knownCrashRate}), ${s.other.length} other errors; browser ${s.versions.join(', ') || 'unknown'} (quarantined on ${e.browserVersion}), expires ${e.expires}`];
  let fail = false;
  if (s.runs === 0) { fail = true; lines.push(`::error::${s.tag}: the quarantined test did not run`); }
  if (s.runs && rate(s) > e.knownCrashRate) lines.push(`::warning::${s.tag}: the crash rate rose to ${rate(s)}, above the ${e.knownCrashRate} recorded in ${e.bug}; look for a new cause before the quarantine hides it`);
  for (const o of s.other) { fail = true; lines.push(`::error::${s.tag}: an error other than the known "${e.knownError}": ${o}`); }
  if (!fail && s.runs >= CLEAN_RUNS && s.passed === s.runs && s.versions.some((v) => newer(v, e.browserVersion))) {
    lines.push(`::notice::${s.tag}: remove quarantine: ${s.passed} of ${s.runs} passed on ${s.versions.join(', ')}, newer than ${e.browserVersion}`);
  }
  return { fail, lines };
}

const entries = (): Entry[] => (JSON.parse(readFileSync('e2e/quarantine.json', 'utf8')) as { entries: Entry[] }).entries;

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, engine, file] = process.argv.slice(2);
  if (mode === '--check') {
    const specs = Object.fromEntries(globSync('e2e/**/*.spec.ts').sort().map((f) => [f.split('\\').join('/'), readFileSync(f, 'utf8')]));
    const errors = registryErrors(entries(), new Date().toISOString().slice(0, 10), (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null), specs);
    for (const e of errors) console.error(`quarantine: ${e}`);
    if (errors.length) process.exit(1);
    console.log(`quarantine: ${entries().length} entries valid`);
  } else if (mode === '--ci' && engine && file) {
    const report = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { suites?: Suite[] }) : {};
    const mine = entries().filter((e) => e.engine === engine);
    const results = mine.map((e) => { const s = summarize(report, e); return { ...s, ...verdict(s, e) }; });
    for (const r of results) for (const l of r.lines) console.log(l);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Quarantine (${engine})\n\n${results.flatMap((r) => r.lines.map((l) => `- ${l.replace(/^::\w+::/, '')}`)).join('\n')}\n`);
    writeReport('quarantine', { engine, results: results.map((r) => ({ tag: r.tag, runs: r.runs, passed: r.passed, crashed: r.crashed, crashRate: rate(r), knownCrashRate: mine.find((e) => e.tag === r.tag)!.knownCrashRate, other: r.other, versions: r.versions, fail: r.fail })) });
    if (!mine.length || results.some((r) => r.fail)) process.exit(1);
  } else {
    console.error('usage: node scripts/quarantine.ts --check | --ci <engine> <playwright-report.json>');
    process.exit(2);
  }
}
