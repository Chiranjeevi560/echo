import type { AdExchangePort, AiInferencePort, Bid, IdClaims, InboundMailPort, MailKeysPort, OAuthProviderPort, ObjectStoragePort, PushMessage, PushNotificationPort } from '../../../application/ports.ts';
import { MailKeyError, STORAGE_KEY } from '../../../application/ports.ts';
import { MAX_MAIL } from '../../../domain/mime.ts';

// In-memory adapters. They pass the same contract tests as the real ones (apps/api/test/ports.test.ts) and run the
// system without network access in development and tests.

export function memoryPush(invalid: ReadonlySet<string> = new Set()): PushNotificationPort & { sent: PushMessage[] } {
  const sent: PushMessage[] = [];
  return { sent, async send(messages) { return messages.map((m) => (invalid.has(m.token) ? { ok: false, reason: 'INVALID_TOKEN' } : (sent.push(m), { ok: true }))); } };
}

export function memoryStorage(): ObjectStoragePort {
  const m = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const check = (k: string) => { if (!STORAGE_KEY.test(k)) throw new Error('bad storage key'); return k; };
  return {
    async put(key, bytes, contentType) { m.set(check(key), { bytes: Uint8Array.from(bytes), contentType }); },
    async get(key) { const v = m.get(check(key)); return v ? { bytes: Uint8Array.from(v.bytes), contentType: v.contentType } : null; },
    async delete(key) { m.delete(check(key)); },
    async list(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); },
  };
}

/** Feature hashing: each word and character trigram adds ±1 to a hashed coordinate, then the vector is normalised.
 *  Deterministic and dependency-free; similar texts get similar vectors. */
export function hashingEmbeddings(dimensions = 64): AiInferencePort {
  const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
  return {
    dimensions,
    async embed(texts) {
      return texts.map((t) => {
        const v = new Float32Array(dimensions), w = t.toLowerCase().normalize('NFKC');
        const grams = [...w.split(/\s+/).filter(Boolean), ...Array.from({ length: Math.max(0, w.length - 2) }, (_, i) => `#${w.slice(i, i + 3)}`)];
        for (const g of grams.length ? grams : ['<empty>']) { const h = fnv(g); v[h % dimensions]! += (h & 0x80000000) ? -1 : 1; }
        let n = Math.hypot(...v);
        if (n === 0) { v[0] = 1; n = 1; }
        return v.map((x) => x / n);
      });
    },
  };
}

/** An identity provider that knows codes registered in advance; anything else fails like a real rejection. */
export function memoryOAuth(issuer = 'https://idp.test'): OAuthProviderPort & { grant(code: string, verifier: string, claims: IdClaims): void } {
  const codes = new Map<string, { verifier: string; claims: IdClaims }>();
  return {
    issuer,
    grant(code, verifier, claims) { codes.set(code, { verifier, claims }); },
    authorizationUrl({ state, nonce, codeChallenge, redirectUri, forceLogin }) {
      const u = new URL('/authorize', issuer);
      for (const [k, v] of Object.entries({ state, nonce, code_challenge: codeChallenge, code_challenge_method: 'S256', redirect_uri: redirectUri, ...(forceLogin ? { prompt: 'login' } : {}) })) u.searchParams.set(k, v);
      return u.href;
    },
    async exchange(code, verifier) {
      const g = codes.get(code);
      codes.delete(code); // single use
      return g && g.verifier === verifier ? g.claims : null;
    },
  };
}

export function memoryExchange(bids: readonly Bid[]): AdExchangePort {
  return { async bid(req) { return bids.filter((b) => b.priceMinor >= req.floorMinor); } };
}

/** Mail keys known in advance: every other name has none. `down` names do not answer. */
export function memoryMailKeys(records: ReadonlyMap<string, string>, down: ReadonlySet<string> = new Set()): MailKeysPort & { asked: string[] } {
  const asked: string[] = [];
  return { asked, async txt(name) {
    asked.push(name);
    if (down.has(name)) throw new MailKeyError(false, 'ETIMEOUT');
    const r = records.get(name);
    if (r === undefined) throw new MailKeyError(true, 'ENOTFOUND');
    return [[r]];
  } };
}

export function memoryInbox(): InboundMailPort {
  const mail = new Map<string, { raw: Uint8Array; at: Date; due: Date }>();
  let n = 0;
  return {
    async deliver(raw, at) { if (raw.length > MAX_MAIL) throw new Error('mail too large'); mail.set(String(++n), { raw: Uint8Array.from(raw), at, due: at }); },
    async waiting(now) {
      return [...mail].filter(([, m]) => m.due <= now).sort(([, a], [, b]) => Number(a.due > a.at) - Number(b.due > b.at) || a.due.getTime() - b.due.getTime()).map(([id, m]) => ({ id, at: m.at }));
    },
    async read(id) { const m = mail.get(id); return m ? Uint8Array.from(m.raw) : null; },
    async postpone(id, until) { const m = mail.get(id); if (m) mail.set(id, { ...m, due: until }); },
    async discard(id) { mail.delete(id); },
  };
}
