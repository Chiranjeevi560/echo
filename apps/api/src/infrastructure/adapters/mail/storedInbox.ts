import { randomUUID } from 'node:crypto';
import type { InboundMailPort, ObjectStoragePort } from '../../../application/ports.ts';
import { MAX_MAIL } from '../../../domain/mime.ts';

/** When it is due, when it came, and which it is. */
const KEY = /^inbound\/(\d{13})-(\d{13})-([0-9a-f-]{36})\.eml$/;
const parts = (id: string) => { const m = KEY.exec(id); if (!m) throw new Error('bad mail id'); return { due: Number(m[1]), at: Number(m[2]), uuid: m[3]! }; };
const ms = (n: number) => String(n).padStart(13, '0');
const TYPE = 'message/rfc822';
/** Waiting mail in object storage, one object a mail. Mail over the limit is never stored. A server that stops while it
 *  postpones a mail may leave two copies; a reader works once for a mail's key, so the second does nothing. */
export function storedInbox(storage: ObjectStoragePort): InboundMailPort {
  return {
    async deliver(raw, at) {
      if (raw.length > MAX_MAIL) throw new Error('mail too large');
      await storage.put(`inbound/${ms(at.getTime())}-${ms(at.getTime())}-${randomUUID()}.eml`, raw, TYPE);
    },
    async waiting(now) {
      return (await storage.list('inbound/')).filter((k) => KEY.test(k)).map((id) => ({ id, ...parts(id) })).filter((m) => m.due <= now.getTime())
        .sort((a, b) => Number(a.due !== a.at) - Number(b.due !== b.at) || a.due - b.due || (a.id < b.id ? -1 : 1)).map((m) => ({ id: m.id, at: new Date(m.at) }));
    },
    async read(id) { parts(id); return (await storage.get(id))?.bytes ?? null; },
    async postpone(id, until) {
      const m = parts(id), raw = (await storage.get(id))?.bytes;
      if (!raw) return;
      await storage.put(`inbound/${ms(until.getTime())}-${ms(m.at)}-${m.uuid}.eml`, raw, TYPE);
      if (until.getTime() !== m.due) await storage.delete(id);
    },
    async discard(id) { parts(id); await storage.delete(id); },
  };
}
