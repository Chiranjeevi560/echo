import { type Mail, MailRefused, type MailRefusal, readMail } from '../domain/mime.ts';
import { refusedUnproven, type SenderRefusal, senderVerdict } from '../domain/realSender.ts';
import type { InboundMailPort, MailProofPort } from './ports.ts';

/** A mail whose sender is proven: the listed domain it came from, and its words. */
export interface ProvenMail {
  /** The same for every copy of one mail, however often and to whomever it is sent (the sender and the Message-ID it
   *  signed). A reader must do its work once for a key. */ key: string;
  sender: string; by: 'DKIM' | 'ARC'; subject: string; text: string;
}
export type MailVerdict = { ok: true; mail: ProvenMail } | { ok: false; reason: MailRefusal | SenderRefusal };

/** How long one mail may wait for keys, and one run may go on taking mail (Google SRE, "Addressing Cascading Failures":
 *  every piece of work has a deadline). */
export const MAIL_MS = 5_000, RUN_MS = 45_000;
/** The whole rule for one mail (D05-22, IN-01 to IN-03). A mail that can be refused without a key is, so a stranger's
 *  mail costs no lookup. */
export async function judgeMail(raw: Uint8Array, proofs: MailProofPort, at: Date, deadline: AbortSignal = AbortSignal.timeout(MAIL_MS)): Promise<MailVerdict> {
  let mail: Mail;
  try { mail = readMail(raw); } catch (e) { if (e instanceof MailRefused) return { ok: false, reason: e.reason }; throw e; }
  const early = refusedUnproven(mail, at);
  if (early) return { ok: false, reason: early };
  const v = senderVerdict(mail, await proofs.prove(raw, at, deadline), at);
  return v.ok ? { ok: true, mail: { key: `${v.sender} ${mail.id!}`, sender: v.sender, by: v.by, subject: mail.subject, text: mail.text } } : v;
}

/** How long a mail may wait for a key that cannot be had, or for a reader that fails. */
export const KEEP_MS = 24 * 3_600_000;
/** It waits as long again as it has waited, a minute at least and an hour at most. */
export const nextTry = (at: Date, now: Date): Date => new Date(Math.min(now.getTime() + Math.min(Math.max(now.getTime() - at.getTime(), 60_000), 3_600_000), at.getTime() + KEEP_MS));
/** FAILED: a fault of Echo's own, not of the mail. Both it and WAITING are tried again; EXPIRED was given up. */
export type Outcome = 'ACCEPTED' | 'WAITING' | 'FAILED' | 'EXPIRED' | MailRefusal | SenderRefusal;
export interface Reading {
  inbox: InboundMailPort; proofs: MailProofPort; accept: (m: ProvenMail) => Promise<void>;
  log: { error(o: object, msg: string): void };
  now?: () => Date; /** Mails one run may settle. */ limit?: number; /** Mails read at a time. */ lanes?: number; runMs?: number;
}
/** What a fault may say in a log: its kind, never its words, which may hold a mail's. */
const kindOf = (e: unknown) => ({ error: e instanceof Error ? e.name : typeof e, code: (e as { code?: unknown } | null)?.code ?? null });
/** Reads the mail that is due. A mail is deleted as soon as it is accepted or refused; one whose key cannot be had just
 *  now, or whose reader failed, is tried again ever later, a day at most, behind mail that just came. The run goes on past
 *  it until `limit` mails are settled or its time is up. It counts outcomes and names no one. */
export async function readWaiting({ inbox, proofs, accept, log, now = () => new Date(), limit = 50, lanes = 4, runMs = RUN_MS }: Reading): Promise<Partial<Record<Outcome, number>>> {
  const seen: Partial<Record<Outcome, number>> = {}, until = performance.now() + runMs;
  let settled = 0, busy = 0;
  const one = async (id: string, at: Date): Promise<void> => {
    const again = now().getTime() - at.getTime() < KEEP_MS;
    let out: Outcome;
    try {
      const raw = await inbox.read(id);
      if (!raw) return; // another server read it
      const v = await judgeMail(raw, proofs, now());
      if (v.ok) await accept(v.mail);
      out = v.ok ? 'ACCEPTED' : v.reason === 'TRY_AGAIN' ? 'WAITING' : v.reason;
    } catch (e) { out = 'FAILED'; log.error(kindOf(e), 'a forwarded mail could not be read; it is tried again'); }
    try {
      if ((out === 'WAITING' || out === 'FAILED') && again) await inbox.postpone(id, nextTry(at, now()));
      else {
        if (out === 'WAITING' || out === 'FAILED') { log.error({ after: out }, 'a forwarded mail was given up after a day'); out = 'EXPIRED'; }
        await inbox.discard(id);
        settled++;
      }
    } catch (e) { out = 'FAILED'; log.error(kindOf(e), 'a forwarded mail could not be put back or deleted'); }
    seen[out] = (seen[out] ?? 0) + 1;
  };
  const due = (await inbox.waiting(now())).values();
  const lane = async () => {
    while (settled + busy < limit && performance.now() < until) {
      const next = due.next();
      if (next.done) return;
      busy++;
      try { await one(next.value.id, next.value.at); } finally { busy--; }
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  return seen;
}
