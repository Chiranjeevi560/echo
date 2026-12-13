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
/** The check names a workflow's jobs post: each job's name, or its id when it has none, with a `${{ matrix.key }}` in
 *  the name expanded from the job's own strategy block (flow or block style). A name whose matrix values cannot be read
 *  comes back as null, so a caller can refuse what it cannot judge. */
export function jobNames(src: string): (string | null)[] {
  const lines = src.split('\n'), start = lines.indexOf('jobs:'), out: (string | null)[] = [];
  if (start < 0) return out;
  for (let i = start + 1; i < lines.length;) {
    const id = /^ {2}([A-Za-z0-9_-]+):\s*(#.*)?$/.exec(lines[i]!);
    if (!id) { if (/^\S/.test(lines[i]!)) break; i++; continue; }
    let j = i + 1;
    while (j < lines.length && !/^ {0,2}\S/.test(lines[j]!)) j++;
    const block = lines.slice(i + 1, j), unquote = (v: string) => v.trim().replace(/^(['"])(.*)\1$/, '$2');
    const raw = block.map((l) => /^ {4}name:\s*(.+?)\s*$/.exec(l)?.[1]).find((v) => v !== undefined);
    const name = raw === undefined ? id[1]! : unquote(raw);
    const t = /\$\{\{\s*matrix\.([A-Za-z0-9_-]+)\s*\}\}/.exec(name);
    // Any other expression in a name (`${{ format(...) }}`, a second matrix key) is evaluated by GitHub, not here, so
    // its check name is unknown: null, refused by the caller (slice 6 recheck, S6R-L2).
    const unread = (n: string) => (n.includes('${{') ? null : n);
    if (!t) out.push(unread(name));
    else {
      const s0 = block.findIndex((l) => /^ {4}strategy:/.test(l));
      let s1 = s0 + 1;
      while (s0 >= 0 && s1 < block.length && !/^ {0,4}\S/.test(block[s1]!)) s1++;
      const strategy = s0 >= 0 ? block.slice(s0, s1).join('\n') : '';
      const values: string[] = [];
      for (const m of strategy.matchAll(new RegExp(`(?:^|[{,\\s])${t[1]}:[ \\t]*(\\[[^\\]]*\\]|[^,}\\n]+)`, 'g')))
        values.push(...(m[1]!.startsWith('[') ? m[1]!.slice(1, -1).split(',') : [m[1]!]).map(unquote).filter(Boolean));
      if (!values.length) out.push(null);
      for (const v of values) out.push(unread(name.replace(t[0], v)));
    }
    i = j;
  }
  return out;
}
/** Slice 6 review, S6-L4: a required check of the ruleset must be posted by exactly one job in all the workflows, so a
 *  pull request cannot add a second workflow with a job of the same name that passes in the gate's place. A job whose
 *  name this cannot read is refused, never assumed harmless. */
export function requiredCheckErrors(required: string[], workflows: Record<string, string>): string[] {
  const errors: string[] = [], where = new Map<string, string[]>();
  for (const [f, src] of Object.entries(workflows)) for (const n of jobNames(src)) {
    if (n === null) { errors.push(`${f}: a job's name holds an expression this check cannot read`); continue; }
    where.set(n, [...(where.get(n) ?? []), f]);
  }
  for (const c of required) {
    const at = where.get(c) ?? [];
    if (at.length !== 1) errors.push(`required check "${c}" is posted by ${at.length} jobs (${at.join(', ') || 'none'}); it must be exactly one`);
  }
  return errors;
}
/** Every workflow file GitHub runs: `.yml` and `.yaml` alike (slice 6 recheck, S6R-L2), for the pin, auto-merge and
 *  required-check rules. */
export const WORKFLOWS = (dir = '.github/workflows'): Record<string, string> =>
  Object.fromEntries([...globSync(`${dir}/*.yml`), ...globSync(`${dir}/*.yaml`)].sort().map((f) => [f, readFileSync(f, 'utf8')]));

if (import.meta.url === `file://${process.argv[1]}`) {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')), policy = JSON.parse(readFileSync('docs/supply-chain/policy.json', 'utf8')) as Policy;
  const workflows = WORKFLOWS();
  const required = (JSON.parse(readFileSync('.github/rulesets/default-branch.json', 'utf8')) as { rules: { type: string; parameters?: { required_status_checks?: { context: string }[] } }[] })
    .rules.flatMap((r) => r.parameters?.required_status_checks ?? []).map((c) => c.context);
  const errors = [...supplyErrors(lock, policy), ...updateErrors(readFileSync('.github/dependabot.yml', 'utf8'), workflows), ...requiredCheckErrors(required, workflows)];
  for (const e of errors) console.error(`supply chain: ${e}`);
  if (errors.length) process.exit(1);
  console.log(`supply chain: ${Object.keys(lock.packages).length - 1} packages, every licence allowed, ${Object.keys(policy.installScripts).length} reviewed install scripts, ${Object.keys(workflows).length} workflow files pinned and never auto-merging, ${required.length} required checks each posted by one job`);
}
