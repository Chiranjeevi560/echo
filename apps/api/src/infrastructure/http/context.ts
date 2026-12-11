import type { ErrorCode } from '../../../../../packages/shared/src/contracts/errors.ts';
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { TERMS_VERSION } from '../../../../../packages/shared/src/contracts/api.ts';
import type { DatabasePort, DemoSeedPort, KmsPort, OAuthProviderPort, PagerPort, PasskeyPort, Sql } from '../../application/ports.ts';
import type { DemoClock } from '../../domain/demo.ts';
import { deviceLabel, type SessionKind } from '../../domain/deviceLabel.ts';
import type { PgPool } from '../adapters/postgres/database.ts';
import type { DeprecationNotice } from './deprecation.ts';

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
  pool: PgPool; /** Optional read replica (READ_DATABASE_URL). */ replica?: PgPool | null; origin: string; now?: () => Date; devAuth?: boolean; oauth?: OAuthConfig;
  limits?: Partial<Record<RateClass, [number, number]>>; trustProxy?: boolean; webRoot?: string;
  /** Where JSON logs go; off when absent. */ log?: { write(line: string): void };
  /** A mailto: or https: address for /.well-known/security.txt. */ securityContact?: string;
  /** Key management for the security log (ADR 0019); a random local key when absent (tests, development). */ kms?: KmsPort;
  /** Where detection rules page the on-call person (LR-03); the local pager when absent. */ pager?: PagerPort;
  /** A https: address of the vulnerability disclosure policy for security.txt (PG-01); the served /security-policy when absent. */ securityPolicy?: string;
  /** The most one security-log row counts (1,000,000, the column's bound); tests lower it to see a count split. */
  securityRepeatsPerRow?: number;
  /** Local demo mode (domain/demo.ts): only ever set by main.ts after demoDecision, on a developer's machine. */
  demo?: { clock: DemoClock; seed: DemoSeedPort };
}
/** What every HTTP module receives: the options plus the ports built from them in server.ts. */
export interface Deps extends Options { db: DatabasePort; passkeys: PasskeyPort; oidc: OAuthProviderPort | null; kms: KmsPort;
  /** Demo mode only: fills the sample world around an account made by development sign-in. */ welcome?: (userId: number) => Promise<void> }
export interface Session { userId: number; sessionId: number; kind: SessionKind; fresh: boolean; tokenHash: Buffer }
/** An error with an HTTP status and a code from the shared list; sent as { error, message } (D01-08). */
export class HttpError extends Error {
  status: number; extra: Record<string, unknown>;
  constructor(status: number, code: ErrorCode, extra: Record<string, unknown> = {}) { super(code); this.status = status; this.extra = extra; }
}
declare module 'fastify' {
  interface FastifyRequest { session: Session | null;
    /** Who a sign-in signed in, for the security log (ADR 0019); the session's person otherwise. */ securityUser: number | null;
    /** The error code sent, for the security log. */ errorCode: string | null; plainHttp: boolean;
    /** The event a route's own outcome names, over its table entry; NONE when the request is no event. */
    securityOutcome: import('../../domain/securityEvents.ts').SecurityOutcome | null }
  interface FastifyInstance { routeTable: import('./openapi.ts').RouteInfo[]; securityLog: import('./securityLog.ts').SecurityLog }
  interface FastifyContextConfig { public?: boolean; rate?: RateClass; stepUp?: boolean; extension?: boolean; probe?: boolean; static?: boolean;
    /** false: never store this route's responses (they hold secrets). */ idempotent?: boolean; deprecated?: DeprecationNotice }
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
/** Starts a session of `kind` for `userId`, labelled from the request's User-Agent (ID-01), and returns its token. */
export async function newSession(db: Sql, req: FastifyRequest, userId: number, kind: SessionKind): Promise<string> {
  const token = secret();
  await db.query('SELECT app.create_session($1,$2,$3,$4)', [userId, hash(token), kind, deviceLabel(kind, req.headers['user-agent'])]);
  return token;
}
export async function startSession(db: Sql, rep: FastifyReply, userId: number): Promise<void> {
  const token = await newSession(db, rep.request, userId, 'WEB');
  rep.request.securityUser = userId;
  setCookie(rep, SESSION_COOKIE, token, 30 * 86_400);
}
