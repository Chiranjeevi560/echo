// Ports: what the application needs from the outside world, with no vendor types (ADR 0006, D01-05).
// Each has a real adapter in infrastructure/adapters and an in-memory one that passes the same contract tests.

import type { MailProof } from '../domain/realSender.ts';

/** A query runner: a connection, a transaction, or a pool. */
export interface Sql {
  query<R = any>(text: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any
}
export interface DatabasePort {
  /** One statement on the primary, outside any user context (SECURITY DEFINER functions only). */
  query: Sql['query'];
  /** All statements in one transaction on the primary; rolled back if fn throws. */
  transaction<T>(fn: (c: Sql) => Promise<T>): Promise<T>;
  /** As one person, under row-level security, with the database clock set to `at`. Read-only work may go to a
   *  replica when one is configured (D04-13). */
  asUser<T>(userId: number, at: Date, fn: (c: Sql) => Promise<T>, opts?: { readOnly?: boolean }): Promise<T>;
  /** Waits for notifications on a channel until `signal` aborts (D04-05). */
  listen(channel: string, onPayload: (payload: string) => void, signal: AbortSignal): Promise<void>;
}

export interface PushMessage { token: string; title: string; body: string; data?: Record<string, string> }
/** INVALID_TOKEN: the phone is gone, drop its token. REFUSED: this message will never be accepted, do not repeat it.
 *  RATE_LIMITED and FAILED: worth another try. */
export type PushResult = { ok: true } | { ok: false; reason: 'INVALID_TOKEN' | 'REFUSED' | 'RATE_LIMITED' | 'FAILED' };
export interface PushNotificationPort { send(messages: readonly PushMessage[]): Promise<PushResult[]> }

export interface ObjectStoragePort {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}
/** Keys are lowercase path segments: no traversal, no absolute paths, no hidden files. */
export const STORAGE_KEY = /^(?:[a-z0-9][a-z0-9._-]{0,63}\/){0,4}[a-z0-9][a-z0-9._-]{0,127}$/;

export interface AiInferencePort {
  /** Unit-length embeddings, one per text, all of `dimensions` length. */
  embed(texts: readonly string[]): Promise<Float32Array[]>;
  readonly dimensions: number;
}

export interface IdClaims { subject: string; nonce: string; authTime: number | null }
export interface OAuthProviderPort {
  readonly issuer: string;
  authorizationUrl(p: { state: string; nonce: string; codeChallenge: string; redirectUri: string; forceLogin: boolean }): string;
  /** Exchanges a code for verified identity claims, or null when anything fails verification. */
  exchange(code: string, verifier: string, redirectUri: string): Promise<IdClaims | null>;
}

export interface PasskeyCredential { id: string; publicKey: Uint8Array; counter: number }
export interface PasskeyPort {
  registrationOptions(userName: string): Promise<{ challenge: string } & Record<string, unknown>>;
  verifyRegistration(response: unknown, challenge: string): Promise<PasskeyCredential | null>;
  authenticationOptions(): Promise<{ challenge: string } & Record<string, unknown>>;
  verifyAuthentication(response: unknown, challenge: string, stored: PasskeyCredential): Promise<{ newCounter: number } | null>;
}

/** Key management (ADR 0019 decision 3, blueprint section 5). Data keys are wrapped by a key that never leaves the
 *  KMS, and keyed hashes use a key that never leaves it either, so a copy of the database alone names no one. The
 *  cloud adapter is D08-22; the local one passes the same contract tests (apps/api/test/security-log.test.ts). */
export interface KmsPort {
  /** A fresh 32-byte data key, and the same key wrapped. */
  newDataKey(): Promise<{ plain: Buffer; wrapped: Buffer }>;
  /** The data key inside a wrapped key; throws if it was not wrapped by this KMS. */
  unwrap(wrapped: Buffer): Promise<Buffer>;
  /** HMAC-SHA-256 of `data` under the key for `purpose` (32 bytes). */
  mac(purpose: string, data: string): Promise<Buffer>;
}
/** The public keys mail is signed with: the TXT records of a DNS name. Throws a MailKeyError when they cannot be had. */
export interface MailKeysPort { txt(name: string): Promise<string[][]> }
/** `missing`: the name surely has no key. Otherwise the answer did not come, and may later. */
export class MailKeyError extends Error {
  readonly missing: boolean; readonly code: string;
  constructor(missing: boolean, code: string) { super(code); this.missing = missing; this.code = code; }
}
/** What the signatures in a mail prove, at a given time. Once `deadline` is over no more keys are waited for. */
export interface MailProofPort { prove(raw: Uint8Array, at: Date, deadline?: AbortSignal): Promise<MailProof> }
/** Mail that arrived and was not read yet. Whatever receives live mail (external: a mail provider) calls deliver. */
export interface InboundMailPort {
  deliver(raw: Uint8Array, at: Date): Promise<void>;
  /** What is due: mail not tried yet first, the oldest first, then what was postponed, by its time. */ waiting(now: Date): Promise<{ id: string; at: Date }[]>;
  /** Tries a mail again no sooner than `until`. It keeps the time it came, not its id. */ postpone(id: string, until: Date): Promise<void>;
  read(id: string): Promise<Uint8Array | null>;
  discard(id: string): Promise<void>;
}
/** One page to the person on call (LR-03, D12-14). */
export interface Page { rule: string; severity: 'page' | 'notify'; summary: string; count: number; from: Date; to: Date; onCall: string; runbook: string;
  /** The same for every page about one cause, so the incident tool keeps them as one incident. */ dedup?: string }
export interface PagerPort { page(p: Page): Promise<void> }

/** An OpenRTB-style bid request with no raw personal data (Wave 4, behind FF_ADS_PARTNER_EXCHANGE). */
export interface BidRequest { id: string; slot: string; floorMinor: number; segments: string[]; region: string | null }
export interface Bid { bidder: string; priceMinor: number; creativeId: string }
export interface AdExchangePort { bid(request: BidRequest, timeoutMs: number): Promise<Bid[]> }

/** Local demo mode only (domain/demo.ts). A person in the sample world, acting through the real API as themselves. */
export interface DemoActor { call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: object): Promise<T> }
export interface DemoWorld {
  /** A new sample account with this handle, signed in on a phone session. */
  signUp(handle: string): Promise<DemoActor>;
  /** A phone session for an account that exists. */
  as(userId: number): Promise<DemoActor>;
  /** Runs fn with the clock at hh:mm local time, `day` days from today (negative for the past). */
  during<T>(day: number, hh: number, mm: number, fn: () => Promise<T>): Promise<T>;
  /** Deletes every sample account this world made, so a failed build leaves nothing behind for the next try. */
  discard(): Promise<void>;
}
/** Fills the sample world around an account that has just signed up on the demo server. */
export interface DemoSeedPort {
  /** The sample people's handles: reserved on the demo server, so no sign-up can take one before the seed makes it. */
  handles: readonly string[];
  welcome(world: DemoWorld, userId: number): Promise<void>;
}
