/* Licence allowlist (D11-14) and reviewed install scripts (D11-21) on the lockfile. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { jobNames, licenceAllowed, requiredCheckErrors, supplyErrors, updateErrors, WORKFLOWS, type Policy } from '../supply-chain.ts';
import { STEPS } from '../check-steps.ts';
import { CODEQL_CATEGORIES } from '../security-gates.ts';

const policy = JSON.parse(readFileSync('docs/supply-chain/policy.json', 'utf8')) as Policy;
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const ok = new Set(Object.keys(policy.licences));
describe('the supply-chain policy', () => {
  it('the lockfile meets it, and npm run check runs it', () => {
    expect(supplyErrors(lock, policy)).toEqual([]);
    expect(STEPS).toContainEqual(['supply-chain', 'node scripts/supply-chain.ts']);
  });
  it('reads SPDX expressions: one allowed choice of an OR, every part of an AND', () => {
    expect(licenceAllowed('MIT', ok)).toBe(true);
    expect(licenceAllowed('(BSD-3-Clause OR GPL-2.0)', ok)).toBe(true);
    expect(licenceAllowed('(MIT AND GPL-3.0)', ok)).toBe(false);
    expect(licenceAllowed('GPL-3.0-or-later', ok)).toBe(false);
    expect(licenceAllowed('AGPL-3.0', ok)).toBe(false);
    expect(licenceAllowed('(MIT OR CC0-1.0) AND Apache-2.0', ok)).toBe(true);
    expect(licenceAllowed('SSPL-1.0 OR LGPL-2.1', ok)).toBe(false);
    expect(licenceAllowed('MIT GPL', ok)).toBe(false);
  });
  it('flags a copyleft or unlicensed package, and a new install script, but not Echo\'s own workspaces', () => {
    const pkgs = (extra: Record<string, object>) => ({ packages: { '': {}, 'apps/web': {}, 'node_modules/@echo/web': { link: true }, 'node_modules/a': { license: 'MIT', version: '1.0.0' }, ...extra } });
    expect(supplyErrors(pkgs({}), policy)).toEqual([]);
    expect(supplyErrors(pkgs({ 'node_modules/x/node_modules/gpl': { license: 'GPL-3.0', version: '2.0.0' } }), policy)).toEqual(['gpl@2.0.0: licence GPL-3.0 is not on the allowlist (docs/supply-chain/policy.json)']);
    expect(supplyErrors(pkgs({ 'node_modules/none': { version: '1.0.0' } }), policy)).toEqual(['none@1.0.0: no licence; Echo ships nothing it may not use']);
    expect(supplyErrors(pkgs({ 'node_modules/evil-postinstall': { license: 'MIT', version: '0.0.1', hasInstallScript: true } }), policy))
      .toEqual(['evil-postinstall@0.0.1: runs an install script and is not on the reviewed list; review it before it is added']);
    expect(supplyErrors(pkgs({ 'node_modules/esbuild': { license: 'MIT', version: '0.28.2', hasInstallScript: true } }), policy)).toEqual([]);
  });
  it('dependency updates: Dependabot covers npm and Actions, nothing auto-merges, every action is pinned (D11-21)', () => {
    const bot = readFileSync('.github/dependabot.yml', 'utf8');
    expect(updateErrors(bot, WORKFLOWS())).toEqual([]);
    const pin = 'actions/checkout@' + 'd23441a48e516b6c34aea4fa41551a30e30af803';
    expect(updateErrors(bot.replace('- package-ecosystem: github-actions', '- package-ecosystem: docker'), {})).toEqual(['.github/dependabot.yml: no github-actions updates']);
    expect(updateErrors(bot.replace('- package-ecosystem: npm', '- package-ecosystem: pip'), {})).toEqual(['.github/dependabot.yml: no npm updates']);
    expect(updateErrors(bot, { 'w.yml': `steps:\n  - uses: ${pin} # v6\n  - run: gh pr merge --auto --squash "$PR"` })).toEqual(['w.yml: merges pull requests on its own; a person merges every update']);
    expect(updateErrors(bot, { 'w.yml': 'steps:\n  - uses: actions/checkout@v6\n  - uses: ./local' })).toEqual(['w.yml: actions/checkout@v6 is not pinned to a full commit SHA']);
  });
});

describe('each required check is posted by exactly one job (slice 6 review, S6-L4)', () => {
  const required = (JSON.parse(readFileSync('.github/rulesets/default-branch.json', 'utf8')) as { rules: { parameters?: { required_status_checks?: { context: string }[] } }[] })
    .rules.flatMap((r) => r.parameters?.required_status_checks ?? []).map((c) => c.context);
  it('holds for the committed workflows, whose job names (matrix ones expanded) are read exactly', () => {
    const w = WORKFLOWS();
    expect(requiredCheckErrors(required, w)).toEqual([]);
    expect(jobNames(w['.github/workflows/codeql.yml']!)).toEqual(['Analyze (actions)', 'Analyze (javascript-typescript)']);
    expect(jobNames(w['.github/workflows/ci.yml']!)).toEqual(expect.arrayContaining(['check', 'mutation 20 of 20', 'database in IST', 'codeql-gate', 'scorecard']));
  });
  it('refuses a second workflow that posts a required check, by job id, by name, or through a matrix; and a job name it cannot read', () => {
    const w = WORKFLOWS(), extra = (src: string) => requiredCheckErrors(required, { ...w, '.github/workflows/extra.yml': `on: pull_request\njobs:\n${src}` });
    expect(extra('  scorecard:\n    runs-on: x\n    steps:\n      - run: "true"\n')).toEqual(['required check "scorecard" is posted by 2 jobs (.github/workflows/ci.yml, .github/workflows/extra.yml); it must be exactly one']);
    expect(extra('  fast:\n    name: dependency-review\n    runs-on: x\n')).toEqual([expect.stringMatching(/^required check "dependency-review" is posted by 2 jobs/)]);
    expect(extra("  fast:\n    name: 'Analyze (${{ matrix.l }})'\n    strategy:\n      matrix:\n        l: [actions]\n    runs-on: x\n")).toEqual([expect.stringMatching(/^required check "Analyze \(actions\)" is posted by 2 jobs/)]);
    expect(extra('  fast:\n    strategy:\n      matrix: { include: [{ n: scorecard }] }\n    name: ${{ matrix.n }}\n')).toEqual([expect.stringMatching(/^required check "scorecard" is posted by 2 jobs/)]);
    expect(extra('  fast:\n    name: ${{ matrix.n }}\n    strategy:\n      matrix: ${{ fromJSON(needs.a.outputs.m) }}\n')).toEqual(['.github/workflows/extra.yml: a job\'s name is one this check cannot read']);
    const without = Object.fromEntries(Object.entries(w).filter(([f]) => f !== '.github/workflows/dependency-review.yml'));
    expect(requiredCheckErrors(required, without)).toEqual(['required check "dependency-review" is posted by 0 jobs (none); it must be exactly one']);
    expect(extra('  other:\n    name: lint\n    runs-on: x\n')).toEqual([]);
  });
  it('reads .yaml workflows too, and refuses any job name built from an expression it does not expand (slice 6 recheck, S6R-L2)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wf-'));
    writeFileSync(join(dir, 'a.yml'), 'on: push\njobs:\n  a:\n    runs-on: x\n');
    writeFileSync(join(dir, 'b.yaml'), 'on: pull_request\njobs:\n  scorecard:\n    runs-on: x\n');
    writeFileSync(join(dir, 'c.txt'), 'not a workflow');
    expect(Object.keys(WORKFLOWS(dir))).toEqual([join(dir, 'a.yml'), join(dir, 'b.yaml')]);
    rmSync(dir, { recursive: true });
    expect(Object.keys(WORKFLOWS()).every((f) => /\.ya?ml$/.test(f))).toBe(true);
    const w = WORKFLOWS(), extra = (src: string) => requiredCheckErrors(required, { ...w, '.github/workflows/extra.yaml': `on: pull_request\njobs:\n${src}` });
    expect(extra('  scorecard:\n    runs-on: x\n')).toEqual([expect.stringMatching(/^required check "scorecard" is posted by 2 jobs \(.*extra\.yaml\)/)]);
    // GitHub posts `scorecard` for this job; this check cannot evaluate format(), so it refuses the name.
    const fmt = "  fast:\n    name: ${{ format('score{0}', 'card') }}\n    runs-on: x\n";
    expect(jobNames(`jobs:\n${fmt}`)).toEqual([null]);
    expect(extra(fmt)).toEqual(['.github/workflows/extra.yaml: a job\'s name is one this check cannot read']);
    // A matrix name with a second expression is refused too; a matrix name alone is still expanded.
    expect(jobNames("jobs:\n  m:\n    name: '${{ matrix.l }} ${{ github.ref }}'\n    strategy:\n      matrix:\n        l: [a]\n")).toEqual([null]);
    for (const l of ['[]', 'null', '{ }']) expect([l, jobNames(`jobs:\n  m:\n    name: 'x \${{ matrix.l }}'\n    strategy:\n      matrix:\n        l: ${l}\n`)]).toEqual([l, [null]]); // a list with nothing in it posts nothing, so it is refused, not passed over
    expect(jobNames("jobs:\n  m:\n    name: 'x ${{ matrix.l }}'\n    strategy:\n      matrix:\n        l: [a, b]\n")).toEqual(['x a', 'x b']);
  });
  it('reads a workflow as GitHub does, whatever its YAML looks like, and refuses one it cannot read (slice 6 recheck 2, S6R2-L2)', () => {
    const w = WORKFLOWS(), extra = (src: string) => requiredCheckErrors(required, { ...w, '.github/workflows/extra.yml': `on: pull_request\n${src}` });
    const twice = [expect.stringMatching(/^required check "scorecard" is posted by 2 jobs/)];
    for (const [form, src] of Object.entries({
      'four spaces': 'jobs:\n    evil:\n        name: scorecard\n        runs-on: x\n',
      'an alias': 'env: { N: &sc scorecard }\njobs:\n  evil:\n    name: *sc\n    runs-on: x\n',
      'folded text': 'jobs:\n  evil:\n    name: >-\n      scorecard\n    runs-on: x\n',
      'a quoted id': 'jobs:\n  "scorecard":\n    runs-on: x\n',
      'flow style': 'jobs: {evil: {name: scorecard, runs-on: x}}\n',
      'a comment': 'jobs: # c\n  scorecard:\n    runs-on: x\n',
      'an escape': 'jobs:\n  evil:\n    name: "score\\x63ard"\n    runs-on: x\n',
    })) expect([form, extra(src)]).toEqual([form, twice]);
    const file = '.github/workflows/extra.yml';
    for (const src of ['jobs: [scorecard]\n', 'jobs:\n', 'name: none\n']) expect([src, extra(src)]).toEqual([src, [`${file}: not a workflow this check can read: jobs is not a map`]]);
    expect(extra('jobs:\n  a: {name: x\n')).toEqual([expect.stringMatching(/^\.github\/workflows\/extra\.yml: not a workflow this check can read: /)]);
    // A name that is not text, a job that is not a map, and a matrix whose values GitHub adds to the name itself.
    const unread = [`${file}: a job's name is one this check cannot read`];
    for (const src of ['jobs:\n  a:\n    name: [scorecard]\n', 'jobs:\n  a: scorecard\n', 'jobs:\n  Analyze:\n    strategy: { matrix: { l: [actions] } }\n',
      "jobs:\n  a:\n    name: 'x ${{ matrix.l }}'\n    strategy: { matrix: { l: '${{ fromJSON(1) }}', include: [{ l: b }] } }\n", "jobs:\n  a:\n    name: 'x ${{ matrix.l }}'\n    strategy: { matrix: { l: [[1]] } }\n"])
      expect([src, extra(src)]).toEqual([src, unread]);
    expect(jobNames("jobs:\n  m:\n    name: '${{ matrix.l }}'\n    strategy: { matrix: { l: ['${{ github.ref }}'] } }\n")).toEqual([null]);
  });
});

describe('CodeQL on every pull request and dependency review (Option A, ADR 0032)', () => {
  const codeql = readFileSync('.github/workflows/codeql.yml', 'utf8'), review = readFileSync('.github/workflows/dependency-review.yml', 'utf8'), ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const job = (yml: string, name: string) => yml.split(/\n(?=  [a-z][a-z0-9-]*:\n)/).find((b) => b.startsWith(`  ${name}:`) || b.includes(`\n  ${name}:\n`)) ?? '';
  it('CodeQL analyses every push and every pull request, Dependabot\'s included, in exactly the categories codeql-gate waits for', () => {
    // Every pull request, Dependabot's included; pushes only to the default branch the ruleset protects, so a pull
    // request's head never carries a second, push-run set of the required checks (CI run 48975754238).
    const trunk = (JSON.parse(readFileSync('.github/rulesets/default-branch.json', 'utf8')) as { conditions: { ref_name: { include: string[] } } }).conditions.ref_name.include.find((r) => r.startsWith('refs/heads/'))!.slice('refs/heads/'.length);
    // Compared as plain text, with no pattern built from the branch name (CodeQL alert #12, js/incomplete-sanitization).
    for (const yml of [codeql, ci]) {
      const on = yml.split('\n').filter((l) => l === 'on:');
      expect(on).toHaveLength(1);
      expect(yml).toContain(`\non:\n  push:\n    branches: [${trunk}]\n  pull_request:\n`);
    }
    expect(codeql).not.toMatch(/pull_request_target|branches-ignore|paths-ignore|github\.actor|dependabot\[bot\]/);
    expect(job(codeql, 'analyze')).toContain('permissions: { contents: read, actions: read, security-events: write }');
    const langs = /language: \[([^\]]+)\]/.exec(codeql)![1]!.split(',').map((l) => `/language:${l.trim()}`).sort();
    expect(langs).toEqual([...CODEQL_CATEGORIES].sort());
    expect(codeql).toContain('category: "/language:${{ matrix.language }}"');
  });
  it('codeql-gate stays fail-closed for every author: no condition, no actor exception, no continue-on-error', () => {
    const gate = job(ci, 'codeql-gate');
    expect(gate).toContain('run: node scripts/security-gates.ts codeql');
    expect(gate).not.toMatch(/\bif:|continue-on-error|github\.actor|dependabot/i);
    expect(job(ci, 'scorecard')).toMatch(/needs: \[[^\]]*codeql-gate/);
  });
  it('dependency review fails a pull request on any known vulnerability and on any licence outside Echo\'s allowlist', () => {
    expect(review).toMatch(/^on: pull_request$/m);
    expect(review).toContain('fail-on-severity: low');
    expect(review).not.toMatch(/warn-only: true|allow-ghsas|continue-on-error|github\.actor/);
    const allowed = /allow-licenses: (.+)/.exec(review)![1]!.split(',').map((l) => l.trim()).sort();
    expect(allowed).toEqual(Object.keys(policy.licences).sort());
  });
});
