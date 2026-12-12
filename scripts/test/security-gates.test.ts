/* The CodeQL and ZAP gates of D11-20: they fail on high findings, and never pass a scan that did not happen. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { analysed, CODEQL_CATEGORIES, codeqlErrors, codeqlGate, ZAP_RULES, zapErrors, zapRules } from '../security-gates.ts';

const an = (category: string, sha = 'abc') => ({ commit_sha: sha, category, tool: { name: 'CodeQL' } });
const alert = (number: number, level: string | null, state = 'open', severity = 'warning') => ({ number, state, rule: { id: 'js/x', severity, security_severity_level: level }, most_recent_instance: { location: { path: 'a.ts', start_line: 3 } } });
describe('the CodeQL gate', () => {
  it('waits until both languages of this commit are analysed', () => {
    expect(analysed(CODEQL_CATEGORIES.map((c) => an(c)), 'abc')).toBe(true);
    expect(analysed([an('/language:javascript-typescript')], 'abc')).toBe(false);
    expect(analysed(CODEQL_CATEGORIES.map((c) => an(c, 'old')), 'abc')).toBe(false);
  });
  it('fails on an open high, critical or error alert, and not on a lower or closed one', () => {
    expect(codeqlErrors([alert(1, 'high'), alert(2, 'critical'), alert(3, 'medium'), alert(4, 'low'), alert(5, 'high', 'dismissed'), alert(6, 'high', 'fixed'), alert(7, null, 'open', 'error'), alert(8, null, 'open', 'note')]))
      .toEqual(['CodeQL #1 js/x (high) at a.ts:3', 'CodeQL #2 js/x (critical) at a.ts:3', 'CodeQL #7 js/x (error) at a.ts:3']);
  });
});
/* The gate against a stand-in GitHub API on this machine. A request that hangs once held the gate step until GitHub
   killed the job at 25 minutes, with both analyses already there (CI run 48975754238, 2026-12-12). */
describe('the CodeQL gate asks GitHub with a deadline on every request', () => {
  type Reply = 'hang' | 'analysed' | 'none' | 'alerts' | 'high' | 500 | 403;
  const api = async (script: (path: string, n: number) => Reply) => {
    const held: ServerResponse[] = [];
    let n = 0;
    const server = createServer((req, res) => {
      const r = script(req.url!, n++);
      if (r === 'hang') return void held.push(res);
      if (typeof r === 'number') return void res.writeHead(r).end('{}');
      const body = r === 'analysed' ? CODEQL_CATEGORIES.map((c) => an(c)) : r === 'none' ? [] : r === 'high' ? [alert(9, 'high')] : [];
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { base, close: () => { for (const h of held) h.destroy(); server.closeAllConnections(); server.close(); } };
  };
  const run = async (script: (path: string, n: number) => Reply, deadlineMs = 1_500) => {
    const s = await api(script);
    const t = Date.now();
    try {
      const errors = await codeqlGate({ repo: 'o/r', sha: 'abc', ref: 'refs/heads/b', token: 't', api: s.base, deadlineMs, requestMs: 200, pollMs: 50 });
      return { errors, ms: Date.now() - t };
    } finally { s.close(); }
  };
  const analyses = (p: string) => p.includes('/analyses');
  it('a GitHub that never answers fails the gate within its deadline, never passes it', async () => {
    const r = await run(() => 'hang');
    expect(r.errors).toEqual([expect.stringMatching(/^CodeQL did not analyse abc in .*last request: .*(timeout|abort)/i)]);
    expect(r.ms).toBeLessThan(1_500 + 1_000);
  });
  it('a request that hangs once, or meets a 5xx, is one more poll: the gate passes when both analyses come and no alert is open', async () => {
    expect((await run((p, n) => analyses(p) ? (n === 0 ? 'hang' : n === 1 ? 500 : 'analysed') : 'alerts')).errors).toEqual([]);
  });
  it('still fails on an open high alert, and while the analyses never come', async () => {
    expect((await run((p) => analyses(p) ? 'analysed' : 'high')).errors).toEqual(['CodeQL #9 js/x (high) at a.ts:3']);
    // The verdict is fixed; whether the last poll started with too little time left to be answered depends on the
    // machine's load, so the note about it may follow (mutation shard 4 of run 48983878571, 2026-12-12).
    expect((await run(() => 'none', 400)).errors).toEqual([expect.stringMatching(/^CodeQL did not analyse abc in \d+ minutes( \(last request: [^)]*\))?$/)]);
  });
  it('a refusal (403) fails at once, and alerts that cannot be read fail closed', async () => {
    const r = await run(() => 403, 60_000);
    expect(r.errors).toEqual([expect.stringMatching(/^CodeQL analyses could not be read: .*HTTP 403/)]);
    expect(r.ms).toBeLessThan(2_000);
    expect((await run((p) => analyses(p) ? 'analysed' : 'hang')).errors).toEqual([expect.stringMatching(/^CodeQL alerts could not be read: /)]);
    expect((await run((p) => analyses(p) ? 'analysed' : 500)).errors).toEqual([expect.stringMatching(/^CodeQL alerts could not be read: .*HTTP 500/)]);
  });
});
describe('the ZAP gate', () => {
  const T = 'http://localhost:3000';
  const report = (riskcode: string, name = T) => ({ site: [{ '@name': name, alerts: [{ pluginid: '10038', alert: 'CSP Header Not Set', riskcode, instances: [{ uri: `${T}/` }] }] }] });
  it('fails on a High alert, and on a Medium one unless it was accepted with a reason; Low and below pass (review of slice 2, L5)', () => {
    expect(zapErrors(report('3'), T)).toEqual(['ZAP 10038 CSP Header Not Set (High) at http://localhost:3000/']);
    expect(zapErrors(report('2'), T)).toEqual(['ZAP 10038 CSP Header Not Set (Medium, not in .github/zap-rules.tsv) at http://localhost:3000/']);
    const ok = zapRules('# header\n10038\tthe API answers JSON only; reviewed 2026-12-07\n');
    expect(zapErrors(report('2'), T, ok)).toEqual([]);
    expect(zapErrors(report('3'), T, ok)).toEqual(['ZAP 10038 CSP Header Not Set (High) at http://localhost:3000/']); // High cannot be accepted
    expect(zapErrors(report('1'), T)).toEqual([]);
    expect(zapErrors(report('0'), `${T}/`)).toEqual([]);
  });
  it('an accepted finding needs a plugin id and a reason; the committed list parses', () => {
    expect(() => zapRules('10038\n')).toThrow(/a reason are required/);
    expect(() => zapRules('10038\tshort\n')).toThrow(/a reason are required/);
    expect(() => zapRules('csp\tthe API answers JSON only\n')).toThrow(/a plugin id/);
    expect(zapRules(readFileSync(ZAP_RULES, 'utf8')).size).toBe(0);
  });
  it('fails when the report holds no scan of the target', () => {
    expect(zapErrors({}, T)).toEqual(['ZAP: the report holds no scan of http://localhost:3000']);
    expect(zapErrors(report('0', 'http://other:1'), T)).toEqual(['ZAP: the report holds no scan of http://localhost:3000']);
  });
});
