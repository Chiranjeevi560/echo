import { randomUUID } from 'node:crypto';
import type { InboundMailPort, ObjectStoragePort } from '../../../application/ports.ts';
import { MAX_MAIL } from '../../../domain/mime.ts';

const KEY = /^inbound\/(\d{13})-[0-9a-f-]{36}\.eml$/;
const checked = (id: string) => { if (!KEY.test(id)) throw new Error('bad mail id'); return id; };
/** Waiting mail in object storage, one object a mail, named by the time it came. Mail over the limit is never stored. */
export function storedInbox(storage: ObjectStoragePort): InboundMailPort {
  return {
    async deliver(raw, at) {
      if (raw.length > MAX_MAIL) throw new Error('mail too large');
      await storage.put(`inbound/${String(at.getTime()).padStart(13, '0')}-${randomUUID()}.eml`, raw, 'message/rfc822');
    },
    async waiting(limit) { return (await storage.list('inbound/')).filter((k) => KEY.test(k)).sort().slice(0, limit).map((id) => ({ id, at: new Date(Number(KEY.exec(id)![1])) })); },
    async read(id) { return (await storage.get(checked(id)))?.bytes ?? null; },
    async discard(id) { await storage.delete(checked(id)); },
  };
}
