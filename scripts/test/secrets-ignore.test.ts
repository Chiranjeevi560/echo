import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { IGNORE_FILE, ignoreErrors } from '../secrets-ignore.ts';

const C = 'a'.repeat(40), E = `${C}:docs/page.html:gcp-api-key:12`;
const WHY = '# The page is Google\'s, saved as a standards source; its keys are Google\'s own (CI run 1, review H1).';

describe('the secret scan ignore list (re-review of slice 5, N-L1)', () => {
  it('accepts an entry pinned to one commit, file, rule and line, with a reason directly above it', () => {
    expect(ignoreErrors(`# header\n\n${WHY}\n${E}\n`)).toEqual([]);
    expect(ignoreErrors(`${WHY}\n${E}\n\n${WHY}\n${C}:b.txt:generic-api-key:3\n`)).toEqual([]);
  });
  it('refuses an entry with no reason, a blank line between, an empty comment, or a second entry under one reason', () => {
    expect(ignoreErrors(`${E}\n`)).toEqual([`${IGNORE_FILE}:1: the line directly above an entry must be a # comment giving its reason`]);
    expect(ignoreErrors(`${WHY}\n\n${E}\n`)).toEqual([`${IGNORE_FILE}:3: the line directly above an entry must be a # comment giving its reason`]);
    expect(ignoreErrors(`#\n${E}\n`)).toEqual([`${IGNORE_FILE}:2: the line directly above an entry must be a # comment giving its reason`]);
    expect(ignoreErrors(`# ok\n${E}\n`)).toHaveLength(1);
    expect(ignoreErrors(`${WHY}\n${E}\n${C}:b.txt:generic-api-key:3\n`)).toEqual([`${IGNORE_FILE}:3: the line directly above an entry must be a # comment giving its reason`]);
  });
  it('refuses an entry that is not one finding in one commit: no commit, a short commit, no line, a pattern', () => {
    for (const bad of ['docs/page.html:gcp-api-key:12', `${C.slice(0, 7)}:docs/page.html:gcp-api-key:12`, `${C}:docs/page.html:gcp-api-key`, `${C}:docs/*:gcp-api-key:12x`, `${C}::gcp-api-key:12`, `${C}:docs/page.html:gcp-api-key:0`])
      expect([bad, ignoreErrors(`${WHY}\n${bad}\n`)]).toEqual([bad, [`${IGNORE_FILE}:2: an entry is <40-hex commit>:<file>:<rule>:<line>, one finding in one commit`]]);
  });
  it('the committed list passes, and npm run check runs it', () => {
    expect(ignoreErrors(readFileSync(IGNORE_FILE, 'utf8'))).toEqual([]);
    expect(STEPS).toContainEqual(['secrets-ignore', 'node scripts/secrets-ignore.ts --check']);
  });
});
