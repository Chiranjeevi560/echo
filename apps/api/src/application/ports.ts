// Ports: what the application needs from the outside world, with no vendor types (ADR 0006, D01-05).
// Each has a real adapter in infrastructure/adapters and an in-memory one that passes the same contract tests.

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
export type PushResult = { ok: true } | { ok: false; reason: 'INVALID_TOKEN' | 'RATE_LIMITED' | 'FAILED' };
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
