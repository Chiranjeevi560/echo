/* The steps of npm run check, shared by the runner (check.ts) and the scorecard (wave-score.ts), so the scorecard
   knows how many steps a complete run has instead of assuming a number (review finding 10). */
import { REPORTS } from './report.ts';

export const STEPS: [string, string][] = [
  ['matrix', 'node scripts/matrix-score.ts --check > /dev/null'],
  ['openapi', 'node scripts/openapi.ts --check'],
  ['typecheck', 'npm run typecheck'],
  ['lint', `npx eslint . -f json -o ${REPORTS}/eslint.json || (npx eslint . ; exit 1)`],
  ['lint-mobile', `cd apps/mobile && npx eslint . -f json -o ../../${REPORTS}/eslint-mobile.json || (npx eslint . ; exit 1)`],
  ['test', `npx vitest run --reporter=default --reporter=json --outputFile.json=${REPORTS}/vitest.json`],
  ['test-mobile', `cd apps/mobile && npx jest --ci --json --outputFile=../../${REPORTS}/jest.json`],
  ['build', 'npm run build'],
  ['audit', `npm audit --audit-level=high --json > ${REPORTS}/audit.json || (npm audit --audit-level=high ; exit 1)`],
];
/** Reports a complete check run writes (stamped ones and tool output it vouches for). */
export const CHECK_REPORTS = ['check', 'vitest', 'jest', 'eslint', 'eslint-mobile', 'plans', 'continuity', 'bundle', 'audit'];
