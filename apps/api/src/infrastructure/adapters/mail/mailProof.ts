import { dkimVerify } from 'mailauth';
import { type MailKeysPort, MailKeyError, type MailProofPort } from '../../../application/ports.ts';
import { MAX_SIGNATURES } from '../../../domain/mime.ts';
import { askable, type MailProof, type Signature } from '../../../domain/realSender.ts';

/** Keys under 1024 bits never count (RFC 8301). */
const MIN_BITS = 1024;
const domainOf = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/\.$/, '') : '');
interface Result { signingDomain?: string; signingHeaders?: { keys: string }; canonBodyLengthLimited?: boolean; status: { result?: unknown; testing?: boolean } }
const signature = (r: Result): Signature => ({ domain: domainOf(r.signingDomain), signed: (r.signingHeaders?.keys ?? '').toLowerCase().split(':').map((x) => x.trim()), whole: r.canonBodyLengthLimited === false });
/** A key its owner marks as a test (t=y) proves nothing (RFC 6376 section 3.6.1). */
const valid = (r: Result) => r.status.result === 'pass' && r.status.testing !== true;

/** Checks DKIM signatures with mailauth, by the letter of their RFCs (strict), with Echo's own rule on whose
 *  keys may be asked for (askable). The mail's bytes never leave the process. */
export function mailProof(keys: MailKeysPort): MailProofPort {
  return { async prove(raw, at, deadline): Promise<MailProof> {
    let unsure = false;
    const over = new Promise<never>((_, reject) => {
      const stop = () => reject(new MailKeyError(false, 'DEADLINE'));
      if (deadline?.aborted) stop(); else deadline?.addEventListener('abort', stop, { once: true });
    });
    over.catch(() => undefined);
    const resolver = async (name: string, type: string): Promise<string[][]> => {
      const domain = /\._domainkey\.(.+)$/.exec(name)?.[1] ?? '';
      const none = (code: string) => Object.assign(new Error(code), { code });
      if (type !== 'TXT' || !askable(domainOf(domain))) throw none('ENOTFOUND');
      try { return await Promise.race([over, keys.txt(name)]); } catch (e) {
        if (e instanceof MailKeyError && e.missing) throw none('ENOTFOUND');
        unsure = true;
        throw none(e instanceof MailKeyError ? e.code : 'EUNKNOWN');
      }
    };
    const rules = { resolver, minBitLength: MIN_BITS, strict: true };
    const d = await dkimVerify(Buffer.from(raw), { ...rules, maxSignatures: MAX_SIGNATURES, curTime: at });
    const results = d.results as unknown as Result[];
    return { dkim: results.filter(valid).map(signature), claimed: results.map((r) => domainOf(r.signingDomain)).filter(Boolean), unsure };
  } };
}
