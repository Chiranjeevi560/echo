import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { execFileSync, spawnSync } from 'node:child_process';
import { allowChannelErrors, IGNORE_FILE, ignoreErrors, SCANNERS } from '../secrets-ignore.ts';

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

describe('gitleaks has no other allow channel (re-review round 2, N2-L4)', () => {
  const RUN = './gitleaks git --log-opts=--all --ignore-gitleaks-allow --redact --no-banner --exit-code 1 .';
  const HOOK = '"$GITLEAKS" git --pre-commit --staged --ignore-gitleaks-allow --redact --no-banner --exit-code 1 .';
  it('passes runs that ignore gitleaks:allow and load no config, with no config tracked', () => {
    expect(allowChannelErrors(['a.ts', 'docs/x.md'], { 'ci.yml': `steps:\n  - run: |\n      ${RUN}\n`, hook: `#!/bin/sh\nunset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML\n${HOOK}\n` })).toEqual([]);
  });
  it('refuses a tracked gitleaks config anywhere, which could allow-list paths with no reason', () => {
    for (const f of ['.gitleaks.toml', 'sub/dir/.gitleaks.toml', 'gitleaks.toml', '.GITLEAKS.toml', '.gitleaks.config.toml'])
      expect([f, allowChannelErrors([f], {})]).toEqual([f, [`${f}: a gitleaks config can allow-list paths and patterns with no reason; accept a finding in ${IGNORE_FILE} instead`]]);
    expect(allowChannelErrors(['docs/gitleaks.md', 'gitleaks-report.json'], {})).toEqual([]);
  });
  it('refuses a run that honours gitleaks:allow, loads a config, sets GITLEAKS_CONFIG, or a scanner that runs nothing', () => {
    expect(allowChannelErrors([], { 'ci.yml': './gitleaks git --log-opts=--all --redact .' })).toEqual(['ci.yml:1: a gitleaks run must pass --ignore-gitleaks-allow, so a gitleaks:allow comment silences nothing']);
    expect(allowChannelErrors([], { 'ci.yml': `${RUN} --config x.toml` })).toEqual(['ci.yml:1: a gitleaks run must not load a config of its own (--config)']);
    expect(allowChannelErrors([], { 'ci.yml': `${RUN} -c=x.toml` })).toEqual(['ci.yml:1: a gitleaks run must not load a config of its own (--config)']);
    expect(allowChannelErrors([], { hook: `export GITLEAKS_CONFIG=x.toml\n${HOOK}` })).toEqual(['hook: GITLEAKS_CONFIG loads a config with its own allow list']);
    expect(allowChannelErrors([], { hook: `GITLEAKS_CONFIG_TOML='[allowlist]' ${HOOK}` })).toEqual(['hook: GITLEAKS_CONFIG loads a config with its own allow list']);
    expect(allowChannelErrors([], { hook: '# gitleaks git --redact .\necho hi' })).toEqual(['hook: runs no gitleaks scan']);
    expect(allowChannelErrors([], { hook: null })).toEqual(['hook: missing; it must run gitleaks']);
  });
  it('the repository passes: no config tracked, and the CI job and the pre-commit hook close both channels', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
    expect(SCANNERS).toEqual(['.github/workflows/ci.yml', 'scripts/hooks/pre-commit']);
    expect(allowChannelErrors(tracked, Object.fromEntries(SCANNERS.map((f) => [f, readFileSync(f, 'utf8')])))).toEqual([]);
  });
  it('npm run check\'s step fails on a checkout that tracks a .gitleaks.toml, and passes without it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-sig-'));
    try {
      const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
      git('init', '-q');
      for (const f of [IGNORE_FILE, ...SCANNERS]) { mkdirSync(join(dir, f, '..'), { recursive: true }); cpSync(f, join(dir, f)); }
      git('add', IGNORE_FILE, ...SCANNERS);
      const run = () => spawnSync(process.execPath, [resolve('scripts/secrets-ignore.ts'), '--check'], { cwd: dir, encoding: 'utf8' });
      expect(run().status).toBe(0);
      writeFileSync(join(dir, '.gitleaks.toml'), '[allowlist]\npaths = ["docs/"]\n');
      git('add', '.gitleaks.toml');
      const red = run();
      expect([red.status, red.stderr]).toEqual([1, `.gitleaks.toml: a gitleaks config can allow-list paths and patterns with no reason; accept a finding in ${IGNORE_FILE} instead\n`]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
