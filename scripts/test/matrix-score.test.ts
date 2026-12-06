/* The score sentence in PROJECT_REPORT.md and docs/BIGTECH_MASTER_PROMPT.md is written by the matrix script, and the
   check fails when either disagrees with the matrix (review of slice 2, L6: the documents said 34 and 36 at once). */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const check = (env: Record<string, string> = {}) => {
  try { execFileSync('node', ['scripts/matrix-score.ts', '--check'], { env: { ...process.env, ...env }, stdio: 'pipe' }); return 'ok'; }
  catch (e) { return String((e as { stderr: Buffer }).stderr); }
};
describe('the score sentence (L6)', () => {
  it('both documents carry the computed sentence once, and the check passes on them', () => {
    const all = /\| \*\*All\*\* \| (\d+) \| (\d+) \| (\d+) \| (\d+) \| (\d+) \| \*\*(\d+)\*\* \|/.exec(readFileSync('docs/DOMAIN_MASTERY_MATRIX.md', 'utf8'))!;
    for (const f of ['PROJECT_REPORT.md', 'docs/BIGTECH_MASTER_PROMPT.md']) {
      const spans = readFileSync(f, 'utf8').match(/<!-- score:start -->[\s\S]*?<!-- score:end -->/g) ?? [];
      expect(spans, f).toEqual([`<!-- score:start -->Matrix score **${all[6]} / 100** over ${all[1]} controls (${all[2]} verified, ${all[3]} partial, ${all[4]} not started, ${all[5]} external), computed by \`npm run matrix -- --write\`<!-- score:end -->`]);
    }
    expect(check()).toBe('ok');
  });
  it('fails on a document whose sentence was typed, and on one that lost it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'score-')), good = readFileSync('PROJECT_REPORT.md', 'utf8');
    const typed = join(dir, 'typed.md'), gone = join(dir, 'gone.md');
    writeFileSync(typed, good.replace(/Matrix score \*\*\d+ \/ 100\*\*/, 'Matrix score **99 / 100**'));
    writeFileSync(gone, good.replace(/<!-- score:start -->[\s\S]*?<!-- score:end -->/, 'Matrix score 99'));
    expect(check({ ECHO_SCORE_DOCS: typed })).toMatch(/score sentence is stale/);
    expect(check({ ECHO_SCORE_DOCS: gone })).toMatch(/no <!-- score:start --> sentence/);
  });
});
