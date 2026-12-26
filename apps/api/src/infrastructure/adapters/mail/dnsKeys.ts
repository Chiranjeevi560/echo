import { Resolver } from 'node:dns/promises';
import { MailKeyError, type MailKeysPort } from '../../../application/ports.ts';

/** No such name, no such record, and a name DNS cannot hold (the mail chose it), which no later try will find. */
const MISSING = new Set(['ENOTFOUND', 'ENODATA', 'EBADNAME']);
/** Mail keys from DNS. Two tries, the second twice as long, both within the five seconds a mail has (Node looks at its DNS
 *  timers once a second, so each may end up to a second late); an answer over 4 KB is no key. */
export function dnsMailKeys(servers: readonly string[] = []): MailKeysPort {
  const dns = new Resolver({ timeout: 900, tries: 2 });
  if (servers.length) dns.setServers(servers);
  return { async txt(name) {
    let found: string[][];
    try { found = await dns.resolveTxt(name); } catch (e) { const code = (e as NodeJS.ErrnoException).code ?? 'EUNKNOWN'; throw new MailKeyError(MISSING.has(code), code); }
    if (found.flat().join('').length > 4096) throw new MailKeyError(true, 'ENODATA');
    return found;
  } };
}
