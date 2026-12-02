/* npm run check: runs every fast gate in order, stops at the first failure, and records what each step actually
   returned in reports/check.json, so the scorecard reads results rather than assuming them. Ends with the scorecard. */
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { REPORTS, writeReport } from './report.ts';

const env = { ...process.env, ECHO_REPORT: '1' };
const STEPS: [string, string][] = [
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
for (const f of ['check', 'vitest', 'jest', 'eslint', 'eslint-mobile', 'plans', 'continuity', 'bundle', 'audit']) rmSync(`${REPORTS}/${f}.json`, { force: true });

const steps: { step: string; ok: boolean; ms: number }[] = [];
let failed = false;
for (const [step, cmd] of STEPS) {
  const t = performance.now();
  console.log(`\n▶ ${step}`);
  const ok = spawnSync('sh', ['-c', `mkdir -p ${REPORTS} && ${cmd}`], { stdio: 'inherit', env }).status === 0;
  steps.push({ step, ok, ms: Math.round(performance.now() - t) });
  if (!ok) { failed = true; break; }
}
writeReport('check', { steps, complete: !failed });
if (failed) { console.error(`\n✖ check failed at ${steps.at(-1)!.step}`); process.exit(1); }
const score = spawnSync('node', ['scripts/wave-score.ts', '--gate'], { stdio: 'inherit', env });
process.exit(score.status ?? 1);
