/* The local KMS (ADR 0019 decision 12): the same contract as a cloud KMS, with the master key in the process. Data keys
   are wrapped with AES-256-GCM under the master key; keyed hashes use HMAC-SHA-256 under a key derived per purpose
   (HKDF-SHA-256, RFC 5869), so one purpose's hash says nothing about another's. A cloud adapter (D08-22) replaces this
   with no change to its callers. */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import type { KmsPort } from '../../../application/ports.ts';

const AAD = Buffer.from('echo.kms.wrap.v1');
export function localKms(master: Buffer = randomBytes(32)): KmsPort {
  if (master.length !== 32) throw new Error('the local KMS key must be 32 bytes');
  const macKeys = new Map<string, Buffer>();
  return {
    async newDataKey() {
      const plain = randomBytes(32), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', master, iv);
      c.setAAD(AAD);
      const body = Buffer.concat([c.update(plain), c.final()]);
      return { plain, wrapped: Buffer.concat([iv, c.getAuthTag(), body]) };
    },
    async unwrap(wrapped) {
      const d = createDecipheriv('aes-256-gcm', master, wrapped.subarray(0, 12));
      d.setAAD(AAD);
      d.setAuthTag(wrapped.subarray(12, 28));
      return Buffer.concat([d.update(wrapped.subarray(28)), d.final()]);
    },
    async mac(purpose, data) {
      let k = macKeys.get(purpose);
      if (!k) { k = Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), `echo.kms.mac.${purpose}`, 32)); macKeys.set(purpose, k); }
      return createHmac('sha256', k).update(data).digest();
    },
  };
}

/** Which KMS the server uses (ADR 0019): ECHO_KMS_LOCAL_KEY (32 bytes, base64url) for the local KMS with a kept key.
 *  Without one only development and tests start, on a random key: it would make every earlier sealed field unreadable
 *  and every subject hash different after a restart. An unset or misspelt NODE_ENV is treated as production (candidate 34). */
export function kmsDecision(env: Record<string, string | undefined>): KmsPort {
  const raw = env.ECHO_KMS_LOCAL_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64url');
    if (key.length !== 32) throw new Error('ECHO_KMS_LOCAL_KEY must be 32 bytes, base64url');
    return localKms(key);
  }
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') throw new Error('ECHO_KMS_LOCAL_KEY is required in production (anywhere but NODE_ENV=development or test) until the cloud KMS adapter (D08-22) is configured');
  return localKms();
}
