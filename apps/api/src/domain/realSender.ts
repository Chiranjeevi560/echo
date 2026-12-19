/* Did this mail really come from the sender it names (IN-01, IN-02; ADR 0026 decision 7)? Only a signature answers that:
   the sender's own DKIM signature, aligned with the From address (RFC 7489 section 3.1.1), or the word of a forwarder on
   the list below that it saw one (ARC, RFC 8617). SPF is not looked at: it speaks of the last server, and forwarding
   breaks it. A mail's own Authentication-Results field is not looked at either: anyone can write one. */

/** The listed senders' domains (ADR 0022 decision 7). Each is a domain its brand registered itself, so every name under it
 *  is the brand's. Until the source registry (D05-18) exists, this is its list. */
export const SENDERS = ['zomato.com', 'swiggy.in', 'blinkit.com', 'bookmyshow.com'] as const;
/** The forwarders whose ARC seals count, by the domain that seals, with the server name each signs its results as. */
export const SEALERS: Readonly<Record<string, string>> = { 'google.com': 'mx.google.com', 'microsoft.com': 'mx.microsoft.com' };

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
export const listedSender = (host: string): string | null => SENDERS.find((d) => under(host.toLowerCase(), d)) ?? null;

export interface Signature {
  /** d=, the domain that signed. */ domain: string;
  /** The fields it covers, in lower case. */ signed: readonly string[];
  /** It covers the whole body: no l= limit, after which anyone may add text. */ whole: boolean;
}
export interface MailProof {
  /** The DKIM signatures that verified, and the domains of all that were there. */ dkim: readonly Signature[]; claimed: readonly string[];
  /** The ARC chain, when it verified: who sealed each step, and what the last one says it saw. */
  arc: { sealers: readonly string[]; message: Signature; server: string; passed: readonly string[] } | null;
  /** The domains of all ARC seals that were there. */ sealedBy: readonly string[];
  /** A key could not be asked for just now, so a missing proof may be a passing fault. */ unsure: boolean;
}
export type SenderRefusal = 'NOT_LISTED' | 'MANUAL_FORWARD' | 'UNSIGNED' | 'UNALIGNED' | 'PARTLY_SIGNED' | 'UNTRUSTED_SEALER' | 'TRY_AGAIN';
export type SenderVerdict = { ok: true; sender: string; by: 'DKIM' | 'ARC' } | { ok: false; reason: SenderRefusal };

/** A mail someone forwarded by hand comes from them, not the sender, whose signature is gone: nothing can prove it. */
export const looksForwarded = (subject: string): boolean => /^\s*(?:fwd?|wg|tr|rv|enc)\s*:/i.test(subject);

/** The fields a signature must cover, of those the mail has: who it is from, and how its body is read. */
const MUST = ['from', 'subject', 'mime-version', 'content-type', 'content-transfer-encoding'];

export function senderVerdict(mail: { from: { domain: string }; subject: string; fields: readonly string[] }, proof: MailProof | null): SenderVerdict {
  const no = (reason: SenderRefusal): SenderVerdict => ({ ok: false, reason });
  const sender = listedSender(mail.from.domain);
  if (!sender) return no(looksForwarded(mail.subject) ? 'MANUAL_FORWARD' : 'NOT_LISTED');
  if (!proof) return no('UNSIGNED');
  const covers = (s: Signature) => s.whole && MUST.every((f) => !mail.fields.includes(f) || s.signed.includes(f));
  const aligned = proof.dkim.filter((s) => under(s.domain, sender));
  if (aligned.some(covers)) return { ok: true, sender, by: 'DKIM' };
  const { arc } = proof;
  if (arc && arc.sealers.length > 0 && arc.passed.some((d) => under(d, sender))) {
    const last = arc.sealers.at(-1)!;
    // The seal, the message signature and the server name in the results must all be the same forwarder's.
    if (arc.sealers.every((d) => Object.hasOwn(SEALERS, d)) && arc.message.domain === last && arc.server === SEALERS[last] && covers(arc.message)) return { ok: true, sender, by: 'ARC' };
  }
  if (proof.unsure) return no('TRY_AGAIN');
  if (aligned.length) return no('PARTLY_SIGNED');
  if (proof.sealedBy.some((d) => !Object.hasOwn(SEALERS, d))) return no('UNTRUSTED_SEALER');
  return no(proof.claimed.length && !proof.claimed.some((d) => under(d, sender)) ? 'UNALIGNED' : 'UNSIGNED');
}
/** Whether a domain's keys may be looked up at all. A mail names the domains, so a hostile one would otherwise choose
 *  which servers Echo asks, and how many. */
export const askable = (domain: string): boolean => listedSender(domain) !== null || Object.hasOwn(SEALERS, domain);
