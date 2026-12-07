/* The steps of npm run check, shared by the runner (check.ts) and the scorecard (wave-score.ts), so the scorecard
   knows how many steps a complete run has instead of assuming a number (review finding 10). */
import { createHash } from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { REPORTS } from './report.ts';

export const STEPS: [string, string][] = [
  ['matrix', 'node scripts/matrix-score.ts --check > /dev/null'],
  ['crosswalk', 'node scripts/crosswalk-check.ts'],
  ['quarantine', 'node scripts/quarantine.ts --check'],
  ['migration-lock', 'node scripts/migration-lock.ts --check'],
  ['standards', 'node scripts/standards.ts --check'],
  ['skips', 'node scripts/skips.ts --check'],
  ['secrets-ignore', 'node scripts/secrets-ignore.ts --check'],
  ['guards', 'node scripts/guards/guards.ts status --strict'],
  ['supply-chain', 'node scripts/supply-chain.ts'],
  ['openapi', 'node scripts/openapi.ts --check'],
  ['mutations-fresh', 'MUTATE_DRY=1 node db/test/mutate.ts > /dev/null || MUTATE_DRY=1 node db/test/mutate.ts'],
  ['typecheck', 'npm run typecheck'],
  ['lint', `npx eslint . -f json -o ${REPORTS}/eslint.json || (npx eslint . ; exit 1)`],
  ['lint-mobile', `cd apps/mobile && npx eslint . -f json -o ../../${REPORTS}/eslint-mobile.json || (npx eslint . ; exit 1)`],
  ['test', `npx vitest run --reporter=default --reporter=json --outputFile.json=${REPORTS}/vitest.json`],
  ['test-mobile', `cd apps/mobile && npx jest --ci --json --outputFile=../../${REPORTS}/jest.json`],
  ['build', 'npm run build'],
  ['audit', `npm audit --audit-level=moderate --json > ${REPORTS}/audit.json || (npm audit --audit-level=moderate ; exit 1)`],
];
/** Reports a complete check run writes (stamped ones and tool output it vouches for). */
export const CHECK_REPORTS = ['check', 'vitest', 'jest', 'eslint', 'eslint-mobile', 'plans', 'continuity', 'bundle', 'audit'];
/** Tool output a check run vouches for but cannot stamp itself (review of the fixes, finding 1): check.json records each
    file's SHA-256, so a file rewritten after the run (a single-file Vitest run, a hand-cut report) no longer counts. */
export const TOOL_OUTPUTS = ['vitest', 'jest', 'eslint', 'eslint-mobile', 'audit'];
export const digest = (f: string): string | null => existsSync(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : null;

/** The test files each runner must report on, found the way each runner finds them (vitest.config.ts imports the Vitest
    patterns; the phone's Jest testMatch is every .test.ts or .test.tsx under apps/mobile/test). A report that leaves any out is incomplete. */
export const VITEST_INCLUDE = ['**/*.test.ts'], VITEST_EXCLUDE = ['**/node_modules/**', '**/dist/**', 'apps/mobile/**'];
const skipDir = (p: string) => /(^|\/)(node_modules|dist|\.git)$/.test(p) || p === 'apps/mobile';
export function testFiles(runner: 'vitest' | 'jest', root = '.'): string[] {
  const found = runner === 'vitest' ? globSync(VITEST_INCLUDE, { cwd: root, exclude: skipDir }) : globSync('apps/mobile/test/**/*.test.{ts,tsx}', { cwd: root, exclude: (p) => /(^|\/)node_modules$/.test(p) });
  return found.map((f) => f.split('\\').join('/')).sort();
}
