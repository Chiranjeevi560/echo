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
import { load } from 'js-yaml';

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
 *  the name expanded from the job's own matrix. Read with a YAML 1.2 parser, as GitHub does, so quoting, indentation,
 *  flow style, folded text and aliases change nothing (slice 6 recheck 2, S6R2-L2). A name this cannot work out is
 *  null, for the caller to refuse; a file that is not a workflow throws. */
export function jobNames(src: string): (string | null)[] {
  const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const doc = load(src);
  if (!isMap(doc) || !isMap(doc.jobs)) throw new Error('jobs is not a map');
  // Any other expression in a name (`${{ format(...) }}`, a second matrix key) is evaluated by GitHub, not here, so
  // its check name is unknown: null (slice 6 recheck, S6R-L2).
  const unread = (n: string) => (n.includes('${{') ? null : n);
  return Object.entries(doc.jobs).flatMap(([id, job]): (string | null)[] => {
    if (!isMap(job)) return [null];
    const name = job.name ?? id, matrix = isMap(job.strategy) ? job.strategy.matrix : undefined;
    if (typeof name !== 'string') return [null];
    if (matrix === undefined) return [unread(name)];
    // With a matrix, GitHub adds the values to a name that does not use them ("Analyze" posts "Analyze (actions)").
    const t = /\$\{\{\s*matrix\.([A-Za-z0-9_-]+)\s*\}\}/.exec(name);
    if (!t || !isMap(matrix)) return [null];
    const listed = matrix[t[1]!], included = Array.isArray(matrix.include) ? matrix.include : [];
    const values = [...(Array.isArray(listed) ? listed : []), ...included.filter(isMap).map((i) => i[t[1]!]).filter((v) => v !== undefined)];
    if (!values.length || (listed !== undefined && !Array.isArray(listed))) return [null];
    return values.map((v) => (typeof v === 'string' ? unread(name.replace(t[0], () => v)) : null));
  });
}
/** Slice 6 review, S6-L4: a required check of the ruleset must be posted by exactly one job in all the workflows, so a
 *  pull request cannot add a second workflow with a job of the same name that passes in the gate's place. A job whose
 *  name this cannot read is refused, never assumed harmless. */
export function requiredCheckErrors(required: string[], workflows: Record<string, string>): string[] {
  const errors: string[] = [], where = new Map<string, string[]>();
  for (const [f, src] of Object.entries(workflows)) {
    let names: (string | null)[];
    try { names = jobNames(src); } catch (e) { errors.push(`${f}: not a workflow this check can read: ${(e as Error).message.split('\n')[0]}`); continue; }
    for (const n of names) {
      if (n === null) { errors.push(`${f}: a job's name is one this check cannot read`); continue; }
      where.set(n, [...(where.get(n) ?? []), f]);
    }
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
