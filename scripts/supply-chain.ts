/* Supply-chain checks on the lockfile (npm run check):
   - D11-14, licences: every installed package's SPDX licence expression is satisfied by the allowlist in
     docs/supply-chain/policy.json (an OR needs one allowed choice, an AND needs all). Copyleft (GPL, AGPL, LGPL, SSPL)
     and packages with no licence fail. Google's third-party licence policy works the same way: by category, reviewed.
   - D11-21, install scripts: a package that runs code when installed (hasInstallScript in the lockfile) must be on the
     reviewed list, so a dependency update that brings a new one is flagged for review instead of merged unseen
     (OpenSSF npm best practices). CI installs with --ignore-scripts either way.
   - D11-21, updates: .github/dependabot.yml covers npm and GitHub Actions, no workflow merges a pull request on its own
     (a person merges every update after CI), and every action is pinned to a full commit SHA (OpenSSF Scorecard,
     Pinned-Dependencies; GitHub's security hardening guide for Actions). */
import { globSync, readFileSync } from 'node:fs';

export interface Policy { licences: Record<string, string>; installScripts: Record<string, string> }
interface Pkg { license?: string | { type?: string }; hasInstallScript?: boolean; link?: boolean; version?: string }

/** Whether an SPDX licence expression is allowed: OR needs one allowed side, AND needs both, parentheses group. */
export function licenceAllowed(expr: string, allowed: ReadonlySet<string>): boolean {
  const tokens = expr.replace(/[()]/g, ' $& ').trim().split(/\s+/);
  let i = 0;
  const atom = (): boolean => {
    const t = tokens[i++];
    if (t === '(') { const v = or(); i++; return v; }
    return t !== undefined && allowed.has(t.replace(/\+$/, ''));
  };
  const and = (): boolean => { let v = atom(); while (tokens[i] === 'AND') { i++; const r = atom(); v = v && r; } return v; };
  const or = (): boolean => { let v = and(); while (tokens[i] === 'OR') { i++; const r = and(); v = v || r; } return v; };
  const v = or();
  return v && i === tokens.length;
}
/** Everything the lockfile breaks in the policy. Workspaces (the root and linked folders) are Echo's own code. */
export function supplyErrors(lock: { packages: Record<string, Pkg> }, policy: Policy): string[] {
  const allowed = new Set(Object.keys(policy.licences)), errors: string[] = [];
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path.includes('node_modules/') || p.link) continue;
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const lic = typeof p.license === 'string' ? p.license : p.license?.type;
    if (!lic) errors.push(`${name}@${p.version}: no licence; Echo ships nothing it may not use`);
    else if (!licenceAllowed(lic, allowed)) errors.push(`${name}@${p.version}: licence ${lic} is not on the allowlist (docs/supply-chain/policy.json)`);
    if (p.hasInstallScript && !(name in policy.installScripts)) errors.push(`${name}@${p.version}: runs an install script and is not on the reviewed list; review it before it is added`);
  }
  return errors;
}

/** What breaks the update policy, given dependabot.yml and each workflow's text. */
export function updateErrors(dependabot: string, workflows: Record<string, string>): string[] {
  const errors: string[] = [];
  for (const eco of ['npm', 'github-actions']) if (!new RegExp(`^\\s*- package-ecosystem: ${eco}\\s*$`, 'm').test(dependabot)) errors.push(`.github/dependabot.yml: no ${eco} updates`);
  for (const [f, src] of Object.entries(workflows)) {
    if (/gh\s+pr\s+merge[^\n]*--auto|auto-?merge|enablePullRequestAutoMerge/i.test(src)) errors.push(`${f}: merges pull requests on its own; a person merges every update`);
    for (const m of src.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)) if (!m[1]!.startsWith('./') && !/@[0-9a-f]{40}$/.test(m[1]!)) errors.push(`${f}: ${m[1]} is not pinned to a full commit SHA`);
  }
  return errors;
}
export const WORKFLOWS = (): Record<string, string> => Object.fromEntries(globSync('.github/workflows/*.yml').sort().map((f) => [f, readFileSync(f, 'utf8')]));

if (import.meta.url === `file://${process.argv[1]}`) {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')), policy = JSON.parse(readFileSync('docs/supply-chain/policy.json', 'utf8')) as Policy;
  const workflows = WORKFLOWS();
  const errors = [...supplyErrors(lock, policy), ...updateErrors(readFileSync('.github/dependabot.yml', 'utf8'), workflows)];
  for (const e of errors) console.error(`supply chain: ${e}`);
  if (errors.length) process.exit(1);
  console.log(`supply chain: ${Object.keys(lock.packages).length - 1} packages, every licence allowed, ${Object.keys(policy.installScripts).length} reviewed install scripts, ${Object.keys(workflows).length} workflow files pinned and never auto-merging`);
}
