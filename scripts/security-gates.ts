/* Two CI gates of D11-20 (static and dynamic security scans, failing on high findings).

   codeql  GitHub's CodeQL default setup analyses every push (JavaScript/TypeScript and the Actions workflows). This
           waits for both analyses of this exact commit, then fails on any open alert of high or critical security
           severity, or of error severity. A dismissed alert counts only if a person dismissed it with a reason.
   zap     reads an OWASP ZAP baseline report (passive scan of the running web app and API) and fails on any High
           alert, and on any Medium alert not accepted with a reason in .github/zap-rules.tsv (a ratchet, review of
           slice 2, L5); it also fails when the report did not scan the target, so a scan that never ran cannot pass. */
import { readFileSync } from 'node:fs';

export const CODEQL_CATEGORIES = ['/language:actions', '/language:javascript-typescript'];
interface Analysis { commit_sha: string; category: string; tool: { name: string } }
interface Alert { number: number; state: string; rule: { id: string; severity?: string; security_severity_level?: string | null }; most_recent_instance?: { location?: { path?: string; start_line?: number } } }
const SERIOUS = new Set(['high', 'critical']);

/** Whether CodeQL has analysed this commit in every category yet. */
export const analysed = (analyses: Analysis[], sha: string): boolean =>
  CODEQL_CATEGORIES.every((c) => analyses.some((a) => a.commit_sha === sha && a.category === c && a.tool.name === 'CodeQL'));
/** The open alerts that fail the gate. */
export function codeqlErrors(alerts: Alert[]): string[] {
  return alerts.filter((a) => a.state === 'open' && (SERIOUS.has(a.rule.security_severity_level ?? '') || a.rule.severity === 'error'))
    .map((a) => `CodeQL #${a.number} ${a.rule.id} (${a.rule.security_severity_level ?? a.rule.severity}) at ${a.most_recent_instance?.location?.path}:${a.most_recent_instance?.location?.start_line}`);
}

interface ZapReport { site?: { '@name': string; alerts: { pluginid: string; alert: string; riskcode: string; instances?: { uri: string }[] }[] }[] }
export const ZAP_RULES = '.github/zap-rules.tsv';
/** The accepted Medium findings: plugin id to reason. A line without a reason of at least 10 characters is an error. */
export function zapRules(tsv: string): Map<string, string> {
  const rules = new Map<string, string>();
  for (const [i, line] of tsv.split('\n').entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [id, reason = ''] = line.split('\t');
    if (!/^\d+$/.test(id!) || reason.trim().length < 10) throw new Error(`${ZAP_RULES}:${i + 1}: a plugin id, a tab and a reason are required`);
    rules.set(id!, reason.trim());
  }
  return rules;
}
/** What fails the ZAP gate: no scan of the target, any High (riskcode 3) alert, or a Medium (riskcode 2) alert whose
 *  plugin is not accepted. */
export function zapErrors(report: ZapReport, target: string, accepted: ReadonlyMap<string, string> = new Map()): string[] {
  const sites = (report.site ?? []).filter((s) => s['@name'].replace(/\/$/, '') === target.replace(/\/$/, ''));
  if (!sites.length) return [`ZAP: the report holds no scan of ${target}`];
  return sites.flatMap((s) => s.alerts).filter((a) => Number(a.riskcode) >= 3 || (Number(a.riskcode) === 2 && !accepted.has(a.pluginid)))
    .map((a) => `ZAP ${a.pluginid} ${a.alert} (${Number(a.riskcode) >= 3 ? 'High' : 'Medium, not in ' + ZAP_RULES}) at ${a.instances?.[0]?.uri ?? target}`);
}

/** Where and how long the CodeQL gate asks. Every request carries its own deadline, never past the gate's: a request
 *  that hangs once held the step until GitHub killed the job at 25 minutes, with both analyses already there (CI run
 *  48975754238, 2026-12-12). Each call has a deadline, as Google's SRE book asks of every remote call. */
export interface CodeqlGateOptions { repo: string; sha: string; ref: string; token: string; api?: string; deadlineMs?: number; requestMs?: number; pollMs?: number }
export const CODEQL_DEADLINE_MS = 20 * 60_000, CODEQL_REQUEST_MS = 30_000, CODEQL_POLL_MS = 20_000;

/** Fails closed: it passes only after both analyses of the commit are seen and every open alert is read. While it waits,
 *  a request that times out or meets a GitHub server error (5xx) is one more poll, never a pass; any other refusal
 *  (401, 403, 404) fails at once, because waiting will not mend it. */
export async function codeqlGate(o: CodeqlGateOptions): Promise<string[]> {
  const api = o.api ?? 'https://api.github.com', deadline = Date.now() + (o.deadlineMs ?? CODEQL_DEADLINE_MS);
  const requestMs = o.requestMs ?? CODEQL_REQUEST_MS, pollMs = o.pollMs ?? CODEQL_POLL_MS;
  const left = () => deadline - Date.now();
  class Refused extends Error {}
  const get = async <T>(path: string, ms: number): Promise<T> => {
    const r = await fetch(`${api}/repos/${o.repo}/${path}`, { headers: { authorization: `Bearer ${o.token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }, signal: AbortSignal.timeout(Math.max(1, ms)) });
    if (r.status >= 500) throw new Error(`${path}: HTTP ${r.status}`);
    if (!r.ok) throw new Refused(`${path}: HTTP ${r.status} ${await r.text()}`);
    return r.json() as Promise<T>;
  };
  const minutes = Math.round((o.deadlineMs ?? CODEQL_DEADLINE_MS) / 60_000);
  for (let last = '', first = true; ; first = false) {
    if (!first && left() <= 0) return [`CodeQL did not analyse ${o.sha} in ${minutes} minutes${last ? ` (last request: ${last})` : ''}`];
    try {
      if (analysed(await get<Analysis[]>(`code-scanning/analyses?ref=${encodeURIComponent(o.ref)}&per_page=50`, Math.min(requestMs, left())), o.sha)) break;
      last = '';
    } catch (e) {
      if (e instanceof Refused) return [`CodeQL analyses could not be read: ${e.message}`];
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, Math.max(0, Math.min(pollMs, left()))));
  }
  const alerts: Alert[] = [];
  try {
    for (let page = 1; ; page++) {
      const batch = await get<Alert[]>(`code-scanning/alerts?ref=${encodeURIComponent(o.ref)}&state=open&per_page=100&page=${page}`, requestMs);
      alerts.push(...batch);
      if (batch.length < 100) break;
    }
  } catch (e) {
    return [`CodeQL alerts could not be read: ${e instanceof Error ? e.message : String(e)}`];
  }
  return codeqlErrors(alerts);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [what, file, target] = process.argv.slice(2);
  const errors = what === 'codeql' ? await codeqlGate({ repo: process.env.GITHUB_REPOSITORY!, sha: process.env.GITHUB_SHA!, ref: process.env.GITHUB_REF!, token: process.env.GH_TOKEN! }) : what === 'zap' ? zapErrors(JSON.parse(readFileSync(file!, 'utf8')) as ZapReport, target!, zapRules(readFileSync(ZAP_RULES, 'utf8'))) : null;
  if (!errors) { console.error('usage: node scripts/security-gates.ts codeql | zap <report.json> <target>'); process.exit(2); }
  for (const e of errors) console.error(e);
  if (errors.length) process.exit(1);
  console.log(`${what}: no high finding${what === 'zap' ? ' and no new medium one' : ''}`);
}
