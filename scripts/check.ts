/* npm run check: runs every fast gate in order, stops at the first failure, and records what each step actually
   returned in reports/check.json, so the scorecard reads results rather than assuming them. Ends with the scorecard. */
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { REPORTS, writeReport } from './report.ts';
import { CHECK_REPORTS, digest, STEPS, TOOL_OUTPUTS } from './check-steps.ts';

const env = { ...process.env, ECHO_REPORT: '1' };
for (const f of CHECK_REPORTS) rmSync(`${REPORTS}/${f}.json`, { force: true });

const steps: { step: string; ok: boolean; ms: number }[] = [];
let failed = false;
for (const [step, cmd] of STEPS) {
  const t = performance.now();
  console.log(`\n▶ ${step}`);
  const ok = spawnSync('sh', ['-c', `mkdir -p ${REPORTS} && ${cmd}`], { stdio: 'inherit', env }).status === 0;
  steps.push({ step, ok, ms: Math.round(performance.now() - t) });
  if (!ok) { failed = true; break; }
}
// The SHA-256 of each tool output this run wrote: the scorecard refuses one that has changed since.
const outputs = Object.fromEntries(TOOL_OUTPUTS.map((n) => [n, digest(`${REPORTS}/${n}.json`)]).filter(([, d]) => d !== null));
writeReport('check', { steps, complete: !failed, outputs });
if (failed) { console.error(`\n✖ check failed at ${steps.at(-1)!.step}`); process.exit(1); }
const score = spawnSync('node', ['scripts/wave-score.ts', '--gate', '--scope', 'check'], { stdio: 'inherit', env });
process.exit(score.status ?? 1);
