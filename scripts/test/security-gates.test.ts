/* The CodeQL and ZAP gates of D11-20: they fail on high findings, and never pass a scan that did not happen. */
import { describe, expect, it } from 'vitest';
import { analysed, CODEQL_CATEGORIES, codeqlErrors, zapErrors } from '../security-gates.ts';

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
describe('the ZAP gate', () => {
  const T = 'http://localhost:3000';
  const report = (riskcode: string, name = T) => ({ site: [{ '@name': name, alerts: [{ pluginid: '10038', alert: 'CSP Header Not Set', riskcode, instances: [{ uri: `${T}/` }] }] }] });
  it('fails on a High alert and passes Medium and below', () => {
    expect(zapErrors(report('3'), T)).toEqual(['ZAP 10038 CSP Header Not Set (High) at http://localhost:3000/']);
    expect(zapErrors(report('2'), T)).toEqual([]);
    expect(zapErrors(report('0'), `${T}/`)).toEqual([]);
  });
  it('fails when the report holds no scan of the target', () => {
    expect(zapErrors({}, T)).toEqual(['ZAP: the report holds no scan of http://localhost:3000']);
    expect(zapErrors(report('0', 'http://other:1'), T)).toEqual(['ZAP: the report holds no scan of http://localhost:3000']);
  });
});
