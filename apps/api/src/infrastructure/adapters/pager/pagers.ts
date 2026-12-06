/* Pagers (LR-03, D12-14): the local pager keeps pages in memory and writes each to the log; the webhook pager posts
   them as JSON to PAGER_WEBHOOK_URL (PagerDuty, Opsgenie or any incident tool's generic webhook), with a bearer token.
   Both pass the same contract tests (apps/api/test/security-log.test.ts). */
import type { Page, PagerPort } from '../../../application/ports.ts';

export function localPager(log?: { warn(o: object, m: string): void }): PagerPort & { pages: Page[] } {
  const pages: Page[] = [];
  return { pages, async page(p) { pages.push(p); log?.warn({ page: { ...p, from: p.from.toISOString(), to: p.to.toISOString() } }, 'page'); } };
}
export function webhookPager(url: string, token: string, timeoutMs = 5000): PagerPort {
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error('PAGER_WEBHOOK_URL must be an https:// address');
  return {
    async page(p) {
      const r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...p, from: p.from.toISOString(), to: p.to.toISOString() }) });
      if (!r.ok) throw new Error(`pager answered ${r.status}`);
    },
  };
}
