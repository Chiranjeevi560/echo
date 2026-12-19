import { type Mail, MailRefused, type MailRefusal, readMail } from '../domain/mime.ts';
import { listedSender, type SenderRefusal, senderVerdict } from '../domain/realSender.ts';
import type { InboundMailPort, MailProofPort } from './ports.ts';

/** A mail whose sender is proven: the listed domain it came from, and its words. */
export interface ProvenMail { sender: string; by: 'DKIM' | 'ARC'; subject: string; text: string }
export type MailVerdict = { ok: true; mail: ProvenMail } | { ok: false; reason: MailRefusal | SenderRefusal };

/** The whole rule for one mail (D05-22, IN-01 to IN-03). A mail that names no listed sender is refused before any
 *  signature is checked or any key looked up. */
export async function judgeMail(raw: Uint8Array, proofs: MailProofPort, at: Date): Promise<MailVerdict> {
  let mail: Mail;
  try { mail = readMail(raw); } catch (e) { if (e instanceof MailRefused) return { ok: false, reason: e.reason }; throw e; }
  const v = senderVerdict(mail, listedSender(mail.from.domain) ? await proofs.prove(raw, at) : null);
  return v.ok ? { ok: true, mail: { sender: v.sender, by: v.by, subject: mail.subject, text: mail.text } } : v;
}

/** How long a mail may wait for a key that cannot be had, or for a reader that fails. */
export const KEEP_MS = 24 * 3_600_000;
export type Outcome = 'ACCEPTED' | 'WAITING' | 'EXPIRED' | MailRefusal | SenderRefusal;
/** Reads the waiting mail, oldest first. A mail is deleted as soon as it is accepted or refused; one whose key cannot be
 *  had just now, or whose reader failed, waits for the next run, a day at most, and holds up no other: a run goes on past
 *  it until `limit` mails are settled. `accept` may be given the same id twice (the server stopped before the delete), so
 *  it must do its work once for an id. It counts outcomes and names no one. */
export async function readWaiting(inbox: InboundMailPort, proofs: MailProofPort, accept: (m: ProvenMail, id: string) => Promise<void>, now: () => Date = () => new Date(), limit = 50): Promise<Partial<Record<Outcome, number>>> {
  const seen: Partial<Record<Outcome, number>> = {};
  let settled = 0;
  for (const { id, at } of await inbox.waiting()) {
    if (settled >= limit) break;
    const late = now().getTime() - at.getTime() >= KEEP_MS;
    let out: Outcome;
    try {
      const raw = await inbox.read(id);
      if (!raw) continue; // another server read it
      const v = await judgeMail(raw, proofs, now());
      if (v.ok) await accept(v.mail, id);
      out = v.ok ? 'ACCEPTED' : v.reason === 'TRY_AGAIN' ? (late ? 'EXPIRED' : 'WAITING') : v.reason;
    } catch { out = late ? 'EXPIRED' : 'WAITING'; }
    if (out !== 'WAITING') try { await inbox.discard(id); settled++; } catch { out = 'WAITING'; }
    seen[out] = (seen[out] ?? 0) + 1;
  }
  return seen;
}
