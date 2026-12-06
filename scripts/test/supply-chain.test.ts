/* Licence allowlist (D11-14) and reviewed install scripts (D11-21) on the lockfile. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { licenceAllowed, supplyErrors, updateErrors, WORKFLOWS, type Policy } from '../supply-chain.ts';
import { STEPS } from '../check-steps.ts';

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
