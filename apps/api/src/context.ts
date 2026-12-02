import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { TERMS_VERSION } from '../../../packages/shared/src/contracts/api.ts';

export interface OAuthConfig {
  issuer: string; clientId: string; clientSecret?: string;
  authorizationEndpoint: string; tokenEndpoint: string; jwksUri: string;
}
export type RateClass = 'auth' | 'read' | 'write' | 'capture' | 'events' | 'account' | 'message' | 'report' | 'social' | 'privacy' | 'publish';
/** [requests, seconds]. Starting values: generous for people, tight for credential and account routes. */
export const LIMITS: Record<RateClass, [number, number]> = {
  auth: [20, 60], read: [240, 60], write: [60, 60], capture: [60, 60], events: [60, 60], account: [10, 3600],
  // Per person, sliding window over the UNLOGGED app.rate_windows table (E-13).
  message: [30, 60], report: [20, 3600], social: [30, 60], privacy: [20, 60], publish: [10, 60],
};
export interface Options {
  pool: pg.Pool; origin: string; now?: () => Date; devAuth?: boolean; oauth?: OAuthConfig;
  limits?: Partial<Record<RateClass, [number, number]>>; trustProxy?: boolean; webRoot?: string;
  /** Where JSON logs go; off when absent. */ log?: { write(line: string): void };
  /** A mailto: or https: address for /.well-known/security.txt. */ securityContact?: string;
}
export interface Session { userId: number; sessionId: number; kind: 'WEB' | 'EXTENSION' | 'MOBILE'; fresh: boolean; tokenHash: Buffer }
export class HttpError extends Error {
  status: number;
  constructor(status: number, code: string) { super(code); this.status = status; }
}
declare module 'fastify' {
  interface FastifyRequest { session: Session | null }
  interface FastifyContextConfig { public?: boolean; rate?: RateClass; stepUp?: boolean; extension?: boolean; probe?: boolean; static?: boolean }
}
export const hash = (t: string): Buffer => createHash('sha256').update(t).digest();
export const secret = (): string => randomBytes(32).toString('base64url');
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: no I, L, O or U
/** 80 random bits as XXXX-XXXX-XXXX-XXXX. */
export function recoveryCode(): string {
  const b = randomBytes(10);
  let bits = 0n;
  for (const x of b) bits = (bits << 8n) | BigInt(x);
  const s = Array.from({ length: 16 }, (_, i) => B32[Number((bits >> BigInt(75 - 5 * i)) & 31n)]).join('');
  return s.match(/.{4}/g)!.join('-');
}
/** Accepts what people type: any case, with or without dashes or spaces, and O, I or L for 0 and 1. */
export const normalizeCode = (c: string): string => {
  const s = c.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s.match(/.{4}/g)!.join('-') : '';
};
export const SESSION_COOKIE = '__Host-echo', FLOW_COOKIE = '__Host-echo-flow';
export function cookie(req: FastifyRequest, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
export function setCookie(rep: FastifyReply, name: string, value: string, maxAge: number): void {
  const held = rep.getHeader('set-cookie');
  const next = `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
  rep.header('set-cookie', [...(Array.isArray(held) ? held : held ? [String(held)] : []), next]);
}
export const session = (req: FastifyRequest): Session => {
  if (!req.session) throw new HttpError(401, 'SIGN_IN');
  return req.session;
};
export const body = (required: string[], properties: object) => ({ type: 'object', required, additionalProperties: false, properties });
export const SIGNUP = {
  handle: { type: 'string', pattern: '^[a-z0-9_]{3,20}$' }, country: { type: 'string', pattern: '^[A-Z]{2}$' }, adult: { const: true }, terms: { const: TERMS_VERSION },
};
export const SIGNUP_REQUIRED = ['handle', 'country', 'adult', 'terms'];
export const MOBILE_SIGNUP = { ...SIGNUP, client: { const: 'mobile' } };
export async function startSession(db: pg.Pool | pg.PoolClient, rep: FastifyReply, userId: number): Promise<void> {
  const token = secret();
  await db.query("SELECT app.create_session($1,$2,'WEB')", [userId, hash(token)]);
  setCookie(rep, SESSION_COOKIE, token, 30 * 86_400);
}
export async function tx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}
