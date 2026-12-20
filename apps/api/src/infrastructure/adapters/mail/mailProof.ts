import { arc, dkimVerify } from 'mailauth';
import { type MailKeysPort, MailKeyError, type MailProofPort } from '../../../application/ports.ts';
import { MAX_SIGNATURES } from '../../../domain/mime.ts';
import { askable, type MailProof, sameSigner, type Signature } from '../../../domain/realSender.ts';

/** Keys under 1024 bits never count (RFC 8301). */
const MIN_BITS = 1024;
const domainOf = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/\.$/, '') : '');
interface Result { signingDomain?: string; signingHeaders?: { keys: string }; canonBodyLengthLimited?: boolean; status: { result?: unknown; testing?: boolean } }
const signature = (r: Result): Signature => ({ domain: domainOf(r.signingDomain), signed: (r.signingHeaders?.keys ?? '').toLowerCase().split(':').map((x) => x.trim()), whole: r.canonBodyLengthLimited === false });
/** A key its owner marks as a test (t=y) proves nothing (RFC 6376 section 3.6.1). */
const valid = (r: Result) => r.status.result === 'pass' && r.status.testing !== true;

/** Checks DKIM and ARC signatures with mailauth, by the letter of their RFCs (strict), with Echo's own rule on whose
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
    const chain = ((d as { arc?: { chain?: unknown } }).arc?.chain || []) as Record<string, { parsed?: Partial<Record<'d' | 't', { value?: unknown }>> } | undefined>[];
    const sealedBy = chain.map((x) => domainOf(x['arc-seal']?.parsed?.d?.value));
    const sealTime = Number(chain.at(-1)?.['arc-seal']?.parsed?.t?.value ?? NaN);
    const a = chain.length ? await arc((d as unknown as { arc: Parameters<typeof arc>[0] }).arc, rules) : null;
    const said = a?.authenticationResults as { mta?: unknown; dkim?: { result?: unknown; header?: { d?: unknown; i?: unknown } }[] } | undefined;
    const message = a?.signature as unknown as Result | undefined;
    return {
      dkim: results.filter(valid).map(signature), claimed: results.map((r) => domainOf(r.signingDomain)).filter(Boolean), sealedBy, unsure,
      arc: a && a.status.result === 'pass' && message && valid(message) && said ? {
        sealers: sealedBy, sealedAt: Number.isFinite(sealTime) ? new Date(sealTime * 1000) : null, message: signature(message),
        server: typeof said.mta === 'string' ? said.mta.trim().split(/\s/)[0]!.toLowerCase() : '',
        passed: (said.dkim ?? []).filter((x) => x.result === 'pass').map((x) => [domainOf(x.header?.d), domainOf(x.header?.i).replace(/^.*@/, '')] as const).filter(([d, i]) => sameSigner(d, i)).map(([d, i]) => d || i).filter(Boolean),
      } : null,
    };
  } };
}
