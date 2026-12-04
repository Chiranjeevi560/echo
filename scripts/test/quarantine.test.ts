import { afterEach, describe, expect, it, vi } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { rate, registryErrors, summarize, verdict, type Entry } from '../quarantine.ts';

const E: Entry = { tag: '@quarantine-firefox-axe', engine: 'firefox', spec: 'e2e/web.spec.ts', test: 'scan the page', bug: 'docs/LOG.md#ff-axe', knownError: 'Page crashed', knownStack: 'AxeBuilder.analyze', knownCrashRate: 0.35, browserVersion: '159.0', since: '2026-12-04', expires: '2027-03-04' };
const LOG = 'text <a id="ff-axe"></a> more';
const SPEC = "test('scan the page @all @quarantine-firefox-axe', async () => {});\n";
const read = (f: string) => (f === 'docs/LOG.md' ? LOG : null);
const check = (e: Partial<Entry>, today = '2026-12-05', specs: Record<string, string> = { 'e2e/web.spec.ts': SPEC }) => registryErrors([{ ...E, ...e }], today, read, specs);

describe('quarantine registry (ADR 0016)', () => {
  it('accepts a valid entry until the day before it expires', () => {
    expect(check({})).toEqual([]);
    expect(check({}, '2027-03-03')).toEqual([]);
  });
  it('fails from the expiry day on', () => {
    expect(check({}, '2027-03-04')).toEqual(['@quarantine-firefox-axe: quarantine expired on 2027-03-04; fix the cause, or the owner renews it in a new ADR with a new bug check']);
    expect(check({}, '2027-06-01')).toHaveLength(1);
  });
  it('allows at most 90 days from start to expiry', () => {
    expect(check({ expires: '2027-03-05' })).toEqual(['@quarantine-firefox-axe: expires 2027-03-05 is more than 90 days after 2026-12-04']);
    expect(check({ expires: '2026-12-04' })).toContain('@quarantine-firefox-axe: expires 2026-12-04 is not after 2026-12-04');
    expect(check({ expires: 'soon' })).toEqual(['@quarantine-firefox-axe: since and expires must be YYYY-MM-DD dates']);
  });
  it('needs a bug link that resolves to an anchor', () => {
    expect(check({ bug: '' })).toEqual(['@quarantine-firefox-axe: needs a bug link docs/<file>.md#<anchor>']);
    expect(check({ bug: 'docs/LOG.md#other' })).toEqual(['@quarantine-firefox-axe: bug link docs/LOG.md#other does not resolve (no id="other" in docs/LOG.md)']);
    expect(check({ bug: 'docs/GONE.md#ff-axe' })).toHaveLength(1);
    expect(check({ bug: 'docs/../LOG.md#ff-axe' })).toEqual(['@quarantine-firefox-axe: needs a bug link docs/<file>.md#<anchor>']);
  });
  it('needs the tag on the named test, a matching engine, the known error and the browser version', () => {
    expect(check({ test: 'another test' })).toEqual(['@quarantine-firefox-axe: no test "another test" carries the tag in e2e/web.spec.ts']);
    // The named test exists but the tag sits on a different test.
    expect(check({}, '2026-12-05', { 'e2e/web.spec.ts': "test('scan the page @all', async () => {});\ntest('other @quarantine-firefox-axe', async () => {});\n" }))
      .toEqual(['@quarantine-firefox-axe: no test "scan the page" carries the tag in e2e/web.spec.ts']);
    expect(check({ engine: 'webkit' })).toEqual(['@quarantine-firefox-axe: engine "webkit" does not match the tag']);
    expect(check({ knownError: ' ' })).toEqual(['@quarantine-firefox-axe: needs the known error text']);
    expect(check({ knownStack: '' })).toEqual(['@quarantine-firefox-axe: needs a stack frame the known error happens in']);
    for (const knownCrashRate of [0, 1.5, Number.NaN]) expect(check({ knownCrashRate })).toEqual(['@quarantine-firefox-axe: needs the crash rate recorded in the bug entry, above 0 and at most 1']);
    expect(check({ knownCrashRate: 1 })).toEqual([]);
    expect(check({ browserVersion: '' })).toEqual(['@quarantine-firefox-axe: needs the browser version it was seen on']);
    expect(check({ tag: '@quarantine-axe' }, '2026-12-05', {})).toEqual(['@quarantine-axe: a tag is @quarantine-<chromium|firefox|webkit>-<name>']);
  });
  it('rejects a quarantine tag in a spec that has no entry', () => {
    expect(registryErrors([], '2026-12-05', read, { 'e2e/web.spec.ts': SPEC })).toEqual(['e2e/web.spec.ts: @quarantine-firefox-axe is used but has no entry in e2e/quarantine.json']);
  });
});

const AXE = 'Error: frame.evaluate: Page crashed\n    at AxeBuilder.analyze (node_modules/@axe-core/playwright/dist/index.mjs:228:28)';
const run = (status: string, message?: string, version = '159.0', stack = `${message}\n    at web.spec.ts:600:3`) => ({ status, annotations: [{ type: 'browser-version', description: version }], ...(message ? { error: { message, stack } } : {}) });
const crash = (version = '159.0') => run('failed', 'Error: frame.evaluate: Page crashed', version, AXE);
const report = (...results: ReturnType<typeof run>[]) => ({ suites: [{ suites: [{ specs: [{ title: 'scan the page @all @quarantine-firefox-axe', tests: [{ results }] }, { title: 'other test', tests: [{ results: [run('failed', 'boom')] }] }] }] }] });
const many = (n: number, status: string, message?: string, version?: string) => Array.from({ length: n }, () => run(status, message, version));

describe('quarantine job verdict', () => {
  it('counts known crashes and passes, and does not fail on them', () => {
    const s = summarize(report(...many(13, 'passed'), ...Array.from({ length: 7 }, () => crash())), E);
    expect(s).toMatchObject({ runs: 20, passed: 13, crashed: 7, other: [], versions: ['159.0'] });
    expect(verdict(s, E)).toMatchObject({ fail: false });
    expect(verdict(s, E).lines.some((l) => l.startsWith('::warning::'))).toBe(false);
  });
  it('fails loudly on any other error, a timeout or a skip', () => {
    for (const r of [run('failed', 'expect(received).toEqual(expected)'), run('timedOut', 'Test timeout of 30000ms exceeded'), run('skipped')]) {
      const v = verdict(summarize(report(...many(19, 'passed'), r), E), E);
      expect(v.fail).toBe(true);
      expect(v.lines.some((l) => l.startsWith('::error::@quarantine-firefox-axe: an error other than the known'))).toBe(true);
    }
  });
  it('a crash outside the axe scan is not the known bug, and fails the job (review of Wave 2C, finding 11)', () => {
    const v = verdict(summarize(report(...many(19, 'passed'), run('failed', 'Error: locator.click: Page crashed')), E), E);
    expect(v.fail).toBe(true);
    expect(v.lines).toContain('::error::@quarantine-firefox-axe: an error other than the known "Page crashed": failed: Error: locator.click: Page crashed (not in AxeBuilder.analyze)');
  });
  it('warns when the crash rate rises above the rate recorded in the bug entry, and only then', () => {
    const warns = (crashes: number) => verdict(summarize(report(...many(20 - crashes, 'passed'), ...Array.from({ length: crashes }, () => crash())), E), E).lines.filter((l) => l.startsWith('::warning::'));
    expect(warns(7)).toEqual([]);
    expect(warns(8)).toEqual(['::warning::@quarantine-firefox-axe: the crash rate rose to 0.4, above the 0.35 recorded in docs/LOG.md#ff-axe; look for a new cause before the quarantine hides it']);
    expect(rate({ tag: 't', runs: 20, passed: 13, crashed: 7, other: [], versions: [] })).toBe(0.35);
    expect(rate({ tag: 't', runs: 0, passed: 0, crashed: 0, other: [], versions: [] })).toBe(0);
  });
  it('fails when the quarantined test did not run', () => {
    expect(verdict(summarize({ suites: [] }, E), E)).toMatchObject({ fail: true });
  });
  it('says remove quarantine only for 20 of 20 passes on a newer browser', () => {
    const remove = (rs: ReturnType<typeof run>[]) => verdict(summarize(report(...rs), E), E).lines.some((l) => l.includes('remove quarantine'));
    expect(remove(many(20, 'passed', undefined, '160.0'))).toBe(true);
    expect(remove(many(20, 'passed', undefined, '159.0.1'))).toBe(true);
    expect(remove(many(20, 'passed', undefined, '159.0'))).toBe(false);
    expect(remove(many(20, 'passed', undefined, '158.2'))).toBe(false);
    expect(remove(many(19, 'passed', undefined, '160.0'))).toBe(false);
    expect(remove([...many(19, 'passed', undefined, '160.0'), crash('160.0')])).toBe(false);
  });
});

describe('quarantine wiring', () => {
  const title = 'appearance: the You page passes axe @all @quarantine-firefox-axe';
  const env = { CI: process.env.CI, Q: process.env.E2E_QUARANTINE };
  afterEach(() => { process.env.CI = env.CI; if (env.Q === undefined) delete process.env.E2E_QUARANTINE; else process.env.E2E_QUARANTINE = env.Q; });
  const config = async (q?: string) => {
    vi.resetModules(); process.env.CI = '1';
    if (q) process.env.E2E_QUARANTINE = q; else delete process.env.E2E_QUARANTINE;
    const projects = (await import('../../playwright.config.ts')).default.projects!;
    return Object.fromEntries(projects.map((p) => [p.name!, (t: string) => (!p.grep || (p.grep as RegExp).test(t)) && !(p.grepInvert && (p.grepInvert as RegExp).test(t))]));
  };
  it('a quarantined test leaves only its own engine\'s blocking project', async () => {
    const runs = await config();
    expect(runs.firefox!(title)).toBe(false);
    expect(runs.chromium!(title)).toBe(true);
    expect(runs.webkit!(title)).toBe(true);
    expect(runs.firefox!('appearance: System follows the device @all')).toBe(true);
  });
  it('E2E_QUARANTINE runs only that engine\'s quarantined tests', async () => {
    const runs = await config('firefox');
    expect(Object.keys(runs)).toEqual(['firefox-quarantine']);
    expect(runs['firefox-quarantine']!(title)).toBe(true);
    expect(runs['firefox-quarantine']!('appearance: System follows the device @all')).toBe(false);
  });
  it('npm run check runs the registry check', () => {
    expect(STEPS).toContainEqual(['quarantine', 'node scripts/quarantine.ts --check']);
  });
});
