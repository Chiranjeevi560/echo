/* Did this mail really come from the sender it names (IN-01, IN-02; ADR 0026 decision 7)? Only a signature answers that:
   the sender's own DKIM signature, aligned with the From address (RFC 7489 section 3.1.1), or the word of a forwarder on
   the list below that it saw one (ARC, RFC 8617). SPF is not looked at: it speaks of the last server, and forwarding
   breaks it. A mail's own Authentication-Results field is not looked at either: anyone can write one. */

import type { Claim, Mail } from './mime.ts';

/** The listed senders' domains (ADR 0022 decision 7). Each is a domain its brand registered itself, so every name under it
 *  is the brand's. Until the source registry (D05-18) exists, this is its list. */
export const SENDERS = ['zomato.com', 'swiggy.in', 'blinkit.com', 'bookmyshow.com'] as const;
/** The forwarders whose ARC seals count, by the domain that seals, with the server name each signs its results as. */
export const SEALERS: Readonly<Record<string, string>> = { 'google.com': 'mx.google.com', 'microsoft.com': 'mx.microsoft.com' };

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
/** A DKIM result names its domain twice (d= and i=); a pair that disagrees is no one's. */
export const sameSigner = (d: string, i: string): boolean => d === '' || i === '' || under(i, d);
export const listedSender = (host: string): string | null => SENDERS.find((d) => under(host.toLowerCase(), d)) ?? null;

/** A signature that verified. */
export type Signature = Claim;
export interface MailProof {
  /** The DKIM signatures that verified, and the domains of all that were there. */ dkim: readonly Signature[]; claimed: readonly string[];
  /** The ARC chain, when it verified: who sealed each step, and what the last one says it saw and when. */
  arc: { sealers: readonly string[]; sealedAt: Date | null; message: Signature; server: string; passed: readonly string[] } | null;
  /** The domains of all ARC seals that were there. */ sealedBy: readonly string[];
  /** A key could not be asked for just now, so a missing proof may be a passing fault. */ unsure: boolean;
}
export type SenderRefusal = 'NOT_LISTED' | 'MANUAL_FORWARD' | 'UNSIGNED' | 'UNALIGNED' | 'PARTLY_SIGNED' | 'UNTRUSTED_SEALER' | 'STALE' | 'TRY_AGAIN';
export type SenderVerdict = { ok: true; sender: string; by: 'DKIM' | 'ARC' } | { ok: false; reason: SenderRefusal };

/** A mail someone forwarded by hand comes from them, not the sender, whose signature is gone: nothing can prove it. */
export const looksForwarded = (subject: string): boolean => /^\s*(?:fwd?|wg|tr|rv|enc)\s*:/i.test(subject);

/** The fields a mail must have and its signature cover: who it is from, when, which mail it is, and how its body is read.
 *  One that is missing is refused too, or deleting an unsigned field would get round the rule. */
const MUST = ['from', 'subject', 'date', 'message-id', 'content-type'];
/** Covered when the mail has them; without them the body is read as plain text. */
const IF_THERE = ['mime-version', 'content-transfer-encoding'];
/** A receipt is forwarded as it arrives. Anyone who holds a genuine old one can send it again (RFC 6376 section 8.6). */
export const MAX_AGE_MS = 3 * 24 * 3_600_000, MAX_AHEAD_MS = 3_600_000;
const recent = (d: Date, at: Date) => at.getTime() - d.getTime() <= MAX_AGE_MS && d.getTime() - at.getTime() <= MAX_AHEAD_MS;

export type Envelope = Pick<Mail, 'from' | 'subject' | 'fields' | 'date' | 'claims'>;
/** What refuses a mail before anyone is asked for a key. */
export function refusedUnproven(mail: Envelope, at: Date): SenderRefusal | null {
  if (!listedSender(mail.from.domain)) return looksForwarded(mail.subject) ? 'MANUAL_FORWARD' : 'NOT_LISTED';
  if (!mail.date || !MUST.every((f) => mail.fields.includes(f))) return 'PARTLY_SIGNED';
  return recent(mail.date, at) ? null : 'STALE';
}
export function senderVerdict(mail: Envelope, proof: MailProof, at: Date): SenderVerdict {
  const no = (reason: SenderRefusal): SenderVerdict => ({ ok: false, reason });
  const early = refusedUnproven(mail, at), sender = listedSender(mail.from.domain);
  if (early || !sender) return no(early ?? 'NOT_LISTED');
  const covers = (s: Claim) => s.whole && MUST.every((f) => s.signed.includes(f)) && IF_THERE.every((f) => !mail.fields.includes(f) || s.signed.includes(f));
  const aligned = proof.dkim.filter((s) => under(s.domain, sender));
  if (aligned.some(covers)) return { ok: true, sender, by: 'DKIM' };
  const { arc } = proof;
  if (arc && arc.sealers.length > 0 && arc.passed.some((d) => under(d, sender))) {
    const last = arc.sealers.at(-1)!;
    // The seal, the message signature and the server name in the results must all be the same forwarder's.
    if (arc.sealers.every((d) => Object.hasOwn(SEALERS, d)) && arc.message.domain === last && arc.server === SEALERS[last] && covers(arc.message)) {
      if (!arc.sealedAt || !recent(arc.sealedAt, at)) return no('STALE');
      // The forwarder says the sender's signature held, not how much it covered, so that is read from the signature
      // itself. The forwarder must have signed every DKIM-Signature field, or a partial one could be swapped for a lie.
      const sealed = arc.message.signed.filter((f) => f === 'dkim-signature').length >= mail.claims.length, own = mail.claims.filter((c) => under(c.domain, sender));
      return sealed && own.length > 0 && own.every(covers) ? { ok: true, sender, by: 'ARC' } : no('PARTLY_SIGNED');
    }
  }
  if (proof.unsure) return no('TRY_AGAIN');
  if (aligned.length) return no('PARTLY_SIGNED');
  if (proof.sealedBy.some((d) => !Object.hasOwn(SEALERS, d))) return no('UNTRUSTED_SEALER');
  return no(proof.claimed.length && !proof.claimed.some((d) => under(d, sender)) ? 'UNALIGNED' : 'UNSIGNED');
}
/** Whether a domain's keys may be looked up at all. A mail names the domains, so a hostile one would otherwise choose
 *  which servers Echo asks, and how many. */
export const askable = (domain: string): boolean => listedSender(domain) !== null || Object.hasOwn(SEALERS, domain);
