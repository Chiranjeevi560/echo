/* The flaky-test policy check (D11-22). Fixtures are joined at run time so this file itself holds none of them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFIGS, retryErrors, skipErrors, TEST_FILES } from '../skips.ts';
import { STEPS } from '../check-steps.ts';

const t = (...p: string[]) => p.join('');
describe('the flaky-test policy', () => {
  it('every test file in the repository passes, and the check is a step of npm run check', () => {
    const files = TEST_FILES();
    expect(files.length).toBeGreaterThan(30);
    expect(files).toEqual(expect.arrayContaining(['e2e/web.spec.ts', 'apps/mobile/test/app.test.tsx', 'db/test/vector.test.ts']));
    expect(files.flatMap((f) => skipErrors(f, readFileSync(f, 'utf8')))).toEqual([]);
    expect(CONFIGS.flatMap((f) => retryErrors(f, readFileSync(f, 'utf8')))).toEqual([]);
    expect(STEPS).toContainEqual(['skips', 'node scripts/skips.ts --check']);
  });
  it('allows a run-time skip only with a condition and a written reason', () => {
    expect(skipErrors('a.spec.ts', t("test('x', async ({ browserName }) => {\n  test", ".skip(browserName !== 'chromium', 'needs a virtual authenticator');\n});"))).toEqual([]);
    expect(skipErrors('a.spec.ts', t("test", ".skip(browserName !== 'chromium' || Boolean(process.env.CI), 'pictures for people, not a check');"))).toEqual([]);
    expect(skipErrors('a.test.ts', t("if (!ok) ctx", ".skip('pgvector is not installed here');"))).toEqual([]);
    expect(skipErrors('a.spec.ts', t("test", ".skip(browserName !== 'chromium');"))).toEqual(['a.spec.ts:1: test.skip needs a condition and a written reason of at least 10 characters']);
    expect(skipErrors('a.spec.ts', t("\ntest", ".skip(browserName !== 'chromium', 'webkit');"))[0]).toMatch(/^a\.spec\.ts:2: test\.skip needs/);
    expect(skipErrors('a.test.ts', t("ctx", ".skip();"))).toEqual(['a.test.ts:1: ctx.skip needs a written reason of at least 10 characters']);
  });
  it('refuses a skipped declaration, a to-do, a fix-me, a focus and a conditional skip', () => {
    const bad = [t('it', ".skip('does a thing', () => {});"), t('describe', ".skip('group', () => {});"), t('test', ".skip('signs in on a phone', async ({ page }) => { await page.goto('/'); });"),
      t('test.describe', ".skip('a group with a long enough title', function () {});"), t('it', ".todo('later');"), t('test', ".fixme('x', async () => {});"),
      t('it', ".only('x', () => {});"), t('test.describe', ".only('x', () => {});"), t('x', "it('x', () => {});"), t('it', '.skip', "If(process.env.CI)('x', () => {});")];
    for (const src of bad) expect([src, skipErrors('a.test.ts', src).length]).toEqual([src, 1]);
  });
  it('refuses any retry of a failed test', () => {
    expect(retryErrors('playwright.config.ts', t('export default { retr', 'ies: 2, workers: 1 }'))).toEqual(['playwright.config.ts: retries: 2 retries failed tests; a flake is fixed at its cause (ADR 0016)']);
    expect(retryErrors('playwright.config.ts', t('{ retr', 'ies: process.env.CI ? 2 : 0 }'))).toHaveLength(1);
    expect(retryErrors('vitest.config.ts', t('test: { ret', 'ry: 3 }'))).toHaveLength(1);
    expect(retryErrors('playwright.config.ts', t('{ retr', 'ies: 0 }'))).toEqual([]);
    expect(skipErrors('a.test.ts', t('jest.retry', 'Times(3);'))).toEqual(['a.test.ts: jest.retryTimes hides failures']);
    expect(skipErrors('a.spec.ts', t('test.describe.configure({ mode: "serial", retr', 'ies: 2 });'))).toEqual(['a.spec.ts: per-describe retries hide failures']);
  });
});
