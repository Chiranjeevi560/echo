/* The secret scan's ignore list, .gitleaksignore (D11-14; re-review of slice 5, N-L1). An entry there silences a
   gitleaks finding, so a bare one added later would hide a real secret and still pass every check. Each entry must be
   a full gitleaks git fingerprint, <40-hex commit>:<file>:<rule>:<line>, so it names one immutable commit, one file,
   one rule and one line (a history rewrite changes the commit and fails closed). The line directly above each entry
   must be a "#" comment giving its reason. Blank lines and comments are otherwise free.

   --check   (npm run check) fails on any entry that breaks a rule, naming its line. */
import { readFileSync } from 'node:fs';

export const IGNORE_FILE = '.gitleaksignore';
const FINGERPRINT = /^[0-9a-f]{40}:[^\s:][^\s]*:[a-z0-9][a-z0-9-]*:[1-9]\d*$/;
/** A reason is a comment with at least this many characters of text. */
export const MIN_REASON = 10;
const reason = (line: string | undefined) => line !== undefined && /^#/.test(line) && line.replace(/^#+/, '').trim().length >= MIN_REASON;

/** What is wrong with the text of an ignore file: one message per bad entry, naming its line. */
export function ignoreErrors(text: string): string[] {
  const lines = text.split('\n').map((l) => l.trimEnd()), errors: string[] = [];
  lines.forEach((line, i) => {
    if (line.trim() === '' || line.startsWith('#')) return;
    const at = `${IGNORE_FILE}:${i + 1}`;
    if (!FINGERPRINT.test(line)) errors.push(`${at}: an entry is <40-hex commit>:<file>:<rule>:<line>, one finding in one commit`);
    else if (!reason(lines[i - 1])) errors.push(`${at}: the line directly above an entry must be a # comment giving its reason`);
  });
  return errors;
}

if (process.argv[2] === '--check') {
  const errors = ignoreErrors(readFileSync(IGNORE_FILE, 'utf8'));
  for (const e of errors) console.error(e);
  if (errors.length) process.exit(1);
  const n = readFileSync(IGNORE_FILE, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).length;
  console.log(`secret scan ignore list: ${n} entr${n === 1 ? 'y' : 'ies'}, each pinned to a commit with a reason`);
}
