/* The default branch's GitHub ruleset, kept as code (ADR 0031): .github/rulesets/default-branch.json. Every change
   reaches the branch through a pull request whose required checks passed on the latest base (strict), with no one able
   to bypass it, as Google's submit queue and Meta's land-blocking checks require. GitHub offers a merge queue only to
   organisation-owned repositories, so "strict" (up to date with the base) stands in for it until the repository moves.
   The checks are posted by GitHub Actions only (integration 15368), so a status set by anyone else counts for nothing.

   --check   compares the live ruleset with the file (needs gh); exit 1 on any difference that weakens it.
   --apply   creates the ruleset, or updates the one of the same name, from the file. Owner-approved (ADR 0031). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const FILE = '.github/rulesets/default-branch.json';
export const ACTIONS_APP = 15368;
/** GitHub's thresholds of a code scanning rule, the weakest first. */
const ALERTS = ['none', 'errors', 'errors_and_warnings', 'all'], SECURITY = ['none', 'critical', 'high_or_higher', 'medium_or_higher', 'all'];
interface Check { context: string; integration_id?: number }
interface Rule { type: string; parameters?: Record<string, unknown> & { required_status_checks?: Check[] } }
export interface Ruleset { id?: number; name: string; target: string; enforcement: string; bypass_actors: unknown[]; conditions: { ref_name: { include: string[]; exclude: string[] } }; rules: Rule[] }

/** Ways the live ruleset is weaker than the wanted one: missing, not active, bypassable, a rule or a check missing,
 *  a check from another app, or a weaker pull request or status-check setting. Stricter settings pass. */
export function rulesetErrors(live: Ruleset | undefined, want: Ruleset): string[] {
  if (!live) return [`no ruleset named "${want.name}"`];
  const errors: string[] = [];
  if (live.enforcement !== 'active') errors.push(`enforcement is ${live.enforcement}, not active`);
  if (live.bypass_actors.length) errors.push(`${live.bypass_actors.length} bypass actor(s); no one may bypass it`);
  for (const ref of want.conditions.ref_name.include) if (!live.conditions.ref_name.include.includes(ref)) errors.push(`does not cover ${ref}`);
  for (const ref of live.conditions.ref_name.exclude) errors.push(`excludes ${ref}`);
  for (const w of want.rules) {
    const l = live.rules.find((r) => r.type === w.type);
    if (!l) { errors.push(`rule ${w.type} is missing`); continue; }
    if (w.type === 'required_status_checks') {
      const got = l.parameters?.required_status_checks ?? [];
      for (const c of w.parameters!.required_status_checks!) {
        const g = got.find((x) => x.context === c.context);
        if (!g) errors.push(`required check "${c.context}" is missing`);
        else if (c.integration_id !== undefined && g.integration_id !== c.integration_id) errors.push(`required check "${c.context}" may be posted by any app, not only GitHub Actions`);
      }
      if (w.parameters!.strict_required_status_checks_policy && !l.parameters?.strict_required_status_checks_policy) errors.push('a pull request need not be up to date with the base');
      // Nit n6 of the slice 6 review: a branch created with commits must pass the checks too.
      if (w.parameters!.do_not_enforce_on_create === false && l.parameters?.do_not_enforce_on_create !== false) errors.push('the checks are not enforced when a branch is created');
    }
    // GitHub's own verdict on CodeQL, which no file of a pull request can change (scan candidates 42 and 43).
    if (w.type === 'code_scanning') {
      type Tool = { tool: string; alerts_threshold: string; security_alerts_threshold: string };
      const tools = (r: Rule) => (r.parameters?.code_scanning_tools ?? []) as Tool[], rank = (list: string[], v: string | undefined) => list.indexOf(v ?? 'none');
      for (const t of tools(w)) {
        const g = tools(l).find((x) => x.tool === t.tool);
        if (rank(ALERTS, g?.alerts_threshold) < rank(ALERTS, t.alerts_threshold) || rank(SECURITY, g?.security_alerts_threshold) < rank(SECURITY, t.security_alerts_threshold)) errors.push(`code scanning lets more ${t.tool} alerts through`);
      }
    }
    if (w.type === 'pull_request') {
      const n = (k: string) => Number(l.parameters?.[k] ?? 0) < Number(w.parameters?.[k] ?? 0);
      if (n('required_approving_review_count')) errors.push('fewer approving reviews than wanted');
      for (const k of ['dismiss_stale_reviews_on_push', 'required_review_thread_resolution']) if (w.parameters?.[k] && !l.parameters?.[k]) errors.push(`pull_request.${k} is off`);
      // Nit n6: a merge method the file does not allow (GitHub allows all three when the list is absent).
      const wanted = (w.parameters?.allowed_merge_methods as string[] | undefined) ?? ['merge', 'squash', 'rebase'];
      for (const m of (l.parameters?.allowed_merge_methods as string[] | undefined) ?? ['merge', 'squash', 'rebase']) if (!wanted.includes(m)) errors.push(`merge method ${m} is allowed`);
    }
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = JSON.parse(readFileSync(FILE, 'utf8')) as Ruleset;
  const repo = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], { encoding: 'utf8' }).trim();
  const gh = (args: string[], input?: string) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', ...(input ? { input } : {}) }) || 'null') as unknown;
  const list = gh([`repos/${repo}/rulesets`]) as { id: number; name: string }[];
  const found = list.find((r) => r.name === want.name);
  if (process.argv[2] === '--check') {
    const errors = rulesetErrors(found ? gh([`repos/${repo}/rulesets/${found.id}`]) as Ruleset : undefined, want);
    for (const e of errors) console.error(`ruleset: ${e}`);
    if (errors.length) process.exit(1);
    console.log(`ruleset "${want.name}": live and at least as strict as ${FILE}`);
  } else if (process.argv[2] === '--apply') {
    const body = JSON.stringify(want);
    gh(found ? ['-X', 'PUT', `repos/${repo}/rulesets/${found.id}`, '--input', '-'] : ['-X', 'POST', `repos/${repo}/rulesets`, '--input', '-'], body);
    console.log(`ruleset "${want.name}" ${found ? 'updated' : 'created'}`);
  } else {
    console.error('usage: node scripts/guards/ruleset.ts --check | --apply');
    process.exit(2);
  }
}
