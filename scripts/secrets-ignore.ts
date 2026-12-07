/* The secret scan's ignore list, .gitleaksignore (D11-14; re-review of slice 5, N-L1). An entry there silences a
   gitleaks finding, so a bare one added later would hide a real secret and still pass every check. Each entry must be
   a full gitleaks git fingerprint, <40-hex commit>:<file>:<rule>:<line>, so it names one immutable commit, one file,
   one rule and one line (a history rewrite changes the commit and fails closed). The line directly above each entry
   must be a "#" comment giving its reason. Blank lines and comments are otherwise free.

   gitleaks 8 has two more ways to silence a finding (re-review round 2, N2-L4): a line holding the text gitleaks:allow,
   and a .gitleaks.toml in the scanned folder (or --config, or GITLEAKS_CONFIG) whose [allowlist] can skip whole paths.
   Neither carries a reason or a pin, so neither is allowed: every gitleaks run Echo makes passes --ignore-gitleaks-allow
   and no config of its own, and no tracked file may be a gitleaks config. The scanned runs are the CI job and the git
   hooks (SCANNERS). This ignore list stays the one reviewed way to accept a finding.

   --check   (npm run check) fails on any entry that breaks a rule, naming its line, and on any other allow channel. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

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

/** Every file that runs gitleaks: each run in them must close the other allow channels. */
export const SCANNERS = ['.github/workflows/ci.yml', 'scripts/hooks/pre-commit'];
const CONFIG = /(^|\/)\.?gitleaks(\.config)?\.toml$/i;
/** What opens another allow channel: a tracked gitleaks config, or a gitleaks run that honours gitleaks:allow or
 *  loads a config. `scanners` maps each file that should run gitleaks to its text (null when it is missing). */
export function allowChannelErrors(tracked: string[], scanners: Record<string, string | null>): string[] {
  const errors: string[] = [];
  for (const f of tracked) if (CONFIG.test(f)) errors.push(`${f}: a gitleaks config can allow-list paths and patterns with no reason; accept a finding in ${IGNORE_FILE} instead`);
  for (const [f, text] of Object.entries(scanners)) {
    if (text === null) { errors.push(`${f}: missing; it must run gitleaks`); continue; }
    const runs = text.split('\n').map((l, i) => [l, i + 1] as const).filter(([l]) => /gitleaks["'}]*\s+(git|dir|detect|protect|stdin)\b/i.test(l) && !/^\s*(#|\/\/)/.test(l));
    if (!runs.length) errors.push(`${f}: runs no gitleaks scan`);
    for (const [l, n] of runs) {
      if (!/\s--ignore-gitleaks-allow\b/.test(l)) errors.push(`${f}:${n}: a gitleaks run must pass --ignore-gitleaks-allow, so a gitleaks:allow comment silences nothing`);
      if (/\s(--config|-c)(=|\s)/.test(l)) errors.push(`${f}:${n}: a gitleaks run must not load a config of its own (--config)`);
    }
    // An assignment loads a config; `unset GITLEAKS_CONFIG` (the hook clears a person's own setting) is the opposite.
    if (/GITLEAKS_CONFIG(_TOML)?=/.test(text)) errors.push(`${f}: GITLEAKS_CONFIG loads a config with its own allow list`);
  }
  return errors;
}

if (process.argv[2] === '--check') {
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const errors = [...ignoreErrors(readFileSync(IGNORE_FILE, 'utf8')),
    ...allowChannelErrors(tracked, Object.fromEntries(SCANNERS.map((f) => [f, existsSync(f) ? readFileSync(f, 'utf8') : null])))];
  for (const e of errors) console.error(e);
  if (errors.length) process.exit(1);
  const n = readFileSync(IGNORE_FILE, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).length;
  console.log(`secret scan ignore list: ${n} entr${n === 1 ? 'y' : 'ies'}, each pinned to a commit with a reason; no other allow channel in ${SCANNERS.join(' or ')}`);
}
