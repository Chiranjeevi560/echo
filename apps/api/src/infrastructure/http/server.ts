import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import Fastify, { type FastifyReply } from 'fastify';
import { clientKey, WIDE_FACTOR, wideKey } from '../../domain/clientKey.ts';
/** At most this many /48s are remembered for the once-a-window log line; past it the memory starts again. */
const WIDE_SEEN_MAX = 10_000;
import { ERRORS, type ErrorCode } from '../../../../../packages/shared/src/contracts/errors.ts';
import { authRoutes } from '../../modules/identity/auth.ts';
import { identityRoutes } from '../../modules/identity/http.ts';
import { feedRoutes } from '../../modules/feed/http.ts';
import { ingestionRoutes } from '../../modules/ingestion/http.ts';
import { privacyRoutes } from '../../modules/privacy/http.ts';
import { safetyRoutes } from '../../modules/safety/http.ts';
import { circleRoutes } from '../../modules/taste-graph/http.ts';
import { releaseRoutes } from '../../modules/release/http.ts';
import { demoRoutes, demoWelcome } from '../../modules/demo/http.ts';
import { oidcProvider } from '../adapters/oauth/oidc.ts';
import { pgDatabase } from '../adapters/postgres/database.ts';
import { webAuthnPasskeys } from '../adapters/webauthn/passkeys.ts';
import { cookie, hash, HttpError, LIMITS, SESSION_COOKIE, type Deps, type Options, type RateClass } from './context.ts';
import { addDeprecationHeaders } from './deprecation.ts';
import { idempotency } from './idempotency.ts';
import { isGpc } from './kit.ts';
import { collectRoutes } from './openapi.ts';
import { plainHttp } from '../../domain/transport.ts';
import { fromProxy } from './proxies.ts';
import { securityTxt } from '../../domain/disclosure.ts';
import { localKms } from '../adapters/kms/localKms.ts';
import { securityLog } from './securityLog.ts';

const DB_ERRORS: Record<string, [number, ErrorCode]> = {
  EC001: [404, 'DRAFT_NOT_FOUND'], EC002: [409, 'GHOST_MODE'], EC004: [404, 'NO_SUCH_PERSON'], EC005: [409, 'CIRCLE_FULL'], EC006: [404, 'NOT_FOUND'],
  '28000': [401, 'SIGN_IN'], '42501': [403, 'FORBIDDEN'], '23503': [404, 'NOT_FOUND'], '23505': [409, 'CONFLICT'],
};
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
/** For HTML: inline scripts only with this response's nonce, script files only from this origin. No 'strict-dynamic'
 *  (review finding 15): it would drop the 'self' allowlist and let a script element our code creates load from
 *  anywhere; the app is one bundled file and needs neither. */
const pageCsp = (nonce: string) => PAGE_CSP.replace("script-src 'self'", `script-src 'nonce-${nonce}' 'self'`) + "; object-src 'none'";

/* Logs carry the method, the path without its query, the status and the request id. Never addresses, headers,
   query strings or database error details, which can hold handles or one-time codes (ADR 0005). */
export const LOG_SERIALIZERS = {
  req: (r: { method: string; url: string; id: string }) => ({ method: r.method, path: r.url.split('?')[0], id: r.id }),
  res: (r: { statusCode: number }) => ({ status: r.statusCode }),
  err: (e: Error & { code?: string }) => ({ type: e.name, code: e.code, message: e.message, stack: e.stack ?? '' }),
};
const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;
/** The vulnerability disclosure policy, from SECURITY.md at the root of the repository (one text, served and read). */
const POLICY = readFileSync(new URL('../../../../../SECURITY.md', import.meta.url), 'utf8');

export function buildServer(opts: Options) {
  const { pool, origin, limits = {}, trustProxy = [], webRoot, log, securityContact } = opts;
  const db = pgDatabase(pool, opts.replica ?? null), viaProxy = fromProxy(trustProxy);
  const app = Fastify({ bodyLimit: 16_384, logger: log ? { level: 'info', stream: log, serializers: LOG_SERIALIZERS } : false,
    genReqId: (req) => { const h = req.headers['x-request-id']; return typeof h === 'string' && REQUEST_ID.test(h) ? h : randomUUID(); }, trustProxy: trustProxy.length ? (addr: string) => viaProxy(addr) : false, ajv: { customOptions: { removeAdditional: false, coerceTypes: 'array' } } });
  app.decorateRequest('session', null);
  app.decorateRequest('securityUser', null);
  app.decorateRequest('errorCode', null);
  app.decorateRequest('plainHttp', false);
  app.decorateRequest('viaProxy', false);
  app.decorateRequest('securityOutcome', null);
  const kms = opts.kms ?? localKms();
  app.decorate('securityLog', securityLog(app, db, kms, () => (opts.now?.() ?? new Date()).getTime(), opts.securityRepeatsPerRow));
  // The /48 tier's factor (S6-L3) and its own count of refusals.
  const wideFactor = opts.wideFactor ?? WIDE_FACTOR;
  let wideRefusals = 0;
  const wideSeen = new Map<string, number>();
  app.decorate('rateStats', () => ({ wideRefusals }));
  const clock = () => (opts.now?.() ?? new Date()).getTime();
  // The /48 tier's refusals are read, not only counted (slice 6 recheck, S6R-L1): once a minute that is over, one line
  // with how many there were, on the server's clock.
  let wideLast = { minute: Math.floor(clock() / 60_000), n: 0 };
  const reportRate = () => {
    const minute = Math.floor(clock() / 60_000);
    if (minute === wideLast.minute) return;
    const n = wideRefusals - wideLast.n, from = new Date(wideLast.minute * 60_000), to = new Date(minute * 60_000);
    wideLast = { minute, n: wideRefusals };
    if (n) app.log.warn({ wideRefusals: n, from, to }, 'rate limit: /48 refusals in the last minutes');
  };
  app.decorate('reportRate', reportRate);
  const rateTimer = setInterval(reportRate, 15_000);
  rateTimer.unref();
  app.addHook('onClose', async () => { clearInterval(rateTimer); });
  /* Slice 6 recheck, S6R-M1: a rate bucket names an address (an IPv4 address, an IPv6 /64 or /48) only as a keyed MAC,
     never a plain hash, since the address space is small enough to hash every value (a carrier's /48s in 80 ms).
     Bucket names: HMAC-SHA-256 under a key derived once from the KMS (rows live two windows; PURGE_RATE). The /48 log
     line's tag: an HMAC under the security log's own key of that UTC day (slice 6 recheck 2, S6R2-L1), so a line can
     be matched with others of the same day only, and once that key is destroyed with the day's sealed addresses (ADR
     0019, 180 days) with nothing, by anyone, the KMS holder included (Google's and Meta's logging practice: keyed
     network identifiers whose keys rotate and are destroyed). */
  let bucketKey: Promise<Buffer> | null = null;
  const bucket = async (value: string): Promise<string> => {
    bucketKey ??= kms.mac('rate-bucket', 'v1').catch((e: unknown) => { bucketKey = null; throw e; });
    return createHmac('sha256', await bucketKey).update(value).digest('hex').slice(0, 24);
  };
  const logTag = async (w: string): Promise<string> => createHmac('sha256', (await app.securityLog.dayKey()).key).update(`rate-log|${w}`).digest('hex').slice(0, 16);
  const routes = collectRoutes(app);
  app.decorate('routeTable', routes);

  app.addHook('onRequest', async (req, rep) => {
    const cfg = req.routeOptions.config;
    rep.header('x-request-id', req.id);
    req.viaProxy = viaProxy(req.socket.remoteAddress);
    // Behind a trusted proxy, a request that arrived over plain HTTP is sent to HTTPS (a read) or refused (a write: its
    // body already crossed the network in clear text). Probes come from inside and never carry the header (D11-20).
    if (req.viaProxy && !cfg.probe && req.headers['x-forwarded-proto'] === 'http') {
      const p = plainHttp(req.method, origin, req.url);
      if (p && 'redirect' in p) return rep.redirect(p.redirect, 308);
      if (p) { req.plainHttp = true; throw new HttpError(403, 'FORBIDDEN'); }
    }
    // Liveness must not depend on the database, and static pages are served from memory without touching it (E-13).
    if (cfg.probe || cfg.static) return;
    const bearer = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    const token = bearer ?? cookie(req, SESSION_COOKIE);
    if (token) {
      const r = (await db.query('SELECT * FROM app.find_session($1)', [hash(token)])).rows[0];
      // A cookie is only a web session; a bearer token is only an extension or phone session.
      if (r && (r.kind !== 'WEB') === Boolean(bearer)) req.session = { userId: Number(r.user_id), sessionId: Number(r.session_id), kind: r.kind, fresh: r.fresh, tokenHash: hash(token) };
    }
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    // Cross-site forgery needs a browser carrying our cookie, and browsers always send Origin on such writes. A native
    // app sends neither, so a write with no Origin is refused only when it carries a cookie. A read another site sent the
    // browser to (Sec-Fetch-Site: cross-site) is refused too, as Google's resource isolation policy does, except at
    // public routes. What another site made the browser do is not the person's doing: it is counted and logged by address,
    // never as them (candidate 33). That policy exempts endpoints meant for other sites: the sign-in provider's way back
    // keeps its session, or no one could confirm it is them there (S7-H1). Its one-use flow cookie and state protect it.
    const from = req.headers.origin;
    const crossRead = !bearer && !write && req.session !== null && req.url !== '/share' && req.headers['sec-fetch-site'] === 'cross-site';
    const forged = write ? !bearer && req.url !== '/share' && (from ? from !== origin : Boolean(req.headers.cookie)) : crossRead && !cfg.public;
    if (forged || (crossRead && !cfg.fromAnotherSite)) req.session = null;
    const cls: RateClass = cfg.rate ?? (write ? 'write' : 'read');
    const [max, secs] = limits[cls] ?? LIMITS[cls];
    // Signing in is limited by address even when the request carries a session (candidate 3): otherwise each account an
    // attacker holds is one more allowance of guesses. An extension has its own allowance, so one cannot use up its
    // person's (candidate 26).
    const person = cfg.public && cls === 'auth' ? null : req.session;
    const who = person ? `${person.kind === 'EXTENSION' ? 'x' : 'u'}${person.userId}` : `i${await bucket(clientKey(req.ip))}`;
    // A signed-out IPv6 client is also limited per /48, at WIDE_FACTOR times its own limit (N2-L1): one end site's
    // 65,536 /64s are not 65,536 fresh buckets. The /48 is judged first, so a refused one adds no rows (candidate 13).
    const wide = person ? null : wideKey(req.ip);
    let refused = false;
    if (wide === null) refused = !(await db.query('SELECT app.rate_hit($1,$2,$3) ok', [`${cls}:${who}`, max, secs])).rows[0]!.ok;
    else {
      const w = `${cls}:w${await bucket(wide)}`;
      const verdict = (await db.query('SELECT app.rate_hit_wide($1,$2,$3,$4,$5) v', [`${cls}:${who}`, max, w, max * wideFactor, secs])).rows[0]!.v as 'OK' | 'OWN' | 'WIDE';
      refused = verdict === 'OWN';
      if (verdict === 'WIDE') {
        // A refusal by the /48 tier alone is counted apart, and logged once per /48 and window, so a shared carrier
        // prefix that reaches the tier shows up (slice 6 review, S6-L3). The line carries a day-keyed tag, never the
        // prefix or its bucket name (S6R-M1); the window is the server's clock, the one tests can set (nit 5).
        refused = true; wideRefusals++;
        const window = Math.floor(clock() / (secs * 1000));
        if (wideSeen.get(w) !== window) {
          if (wideSeen.size >= WIDE_SEEN_MAX) wideSeen.clear();
          wideSeen.set(w, window);
          // With no key the line goes out without its tag, and the client still gets its 429.
          req.log.warn({ tag: await logTag(w).catch(() => null), limit: max * wideFactor, secs }, 'rate limit: a /48 reached its shared limit');
        }
      }
    }
    if (refused) {
      if (crossRead) req.session = null; // refused before its flow was looked at: not the person's doing, so not logged as them
      rep.header('retry-after', String(secs));
      throw new HttpError(429, 'SLOW_DOWN');
    }
    if (forged) throw new HttpError(403, 'BAD_ORIGIN');
    // A path that is no route is simply not found, signed in or not (D11-20: /.env and /.git/config are 404, not 401).
    if (cfg.public || req.routeOptions.url === undefined) return;
    if (!req.session) {
      // A token of an account deleted elsewhere says so, so a phone removes that person's data instead of keeping it
      // for a sign-in that can never come (final review of Wave 2B, finding 8; migration 0009). Looked up only after
      // the token failed, and it tells the holder nothing about anyone else.
      const gone = token ? (await db.query('SELECT app.session_gone_reason($1) r', [hash(token)])).rows[0]?.r as string | null : null;
      throw new HttpError(401, 'SIGN_IN', gone ? { reason: gone } : {});
    }
    if (req.session.kind === 'EXTENSION' && !cfg.extension) throw new HttpError(403, 'FORBIDDEN');
    if (cfg.stepUp && !req.session.fresh) throw new HttpError(403, 'STEP_UP');
  });
  app.addHook('onSend', async (req, rep) => {
    rep.headers({
      'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
      'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    });
    if (!rep.hasHeader('cache-control')) rep.header('cache-control', 'no-store');
    if (!rep.hasHeader('content-security-policy')) rep.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    if (isGpc(req)) rep.header('x-gpc-honored', '1');
    const dep = req.routeOptions.config?.deprecated;
    if (dep) addDeprecationHeaders(rep, dep);
  });
  // One shape for every failure: { error: code from the shared list, message: the words people see } (D01-08).
  const fail = (rep: FastifyReply, status: number, code: ErrorCode, extra: Record<string, unknown> = {}) => {
    rep.request.errorCode = code;
    return rep.code(status).send({ error: code, message: ERRORS[code], ...extra });
  };
  app.setErrorHandler((e: Error & { code?: string; status?: number; statusCode?: number }, req, rep) => {
    if (e instanceof HttpError) return fail(rep, e.status, e.message as ErrorCode, e.extra);
    const m = DB_ERRORS[e.code ?? ''];
    if (m) return fail(rep, m[0], m[1]);
    if (e.code === '57014') return fail(rep, 503, 'UNAVAILABLE'); // statement_timeout: the database cancelled a slow query
    if (e.statusCode && e.statusCode < 500) return fail(rep, e.statusCode === 413 ? 413 : 400, 'BAD_REQUEST');
    req.log.error({ err: e }, 'request failed');
    return fail(rep, 500, 'INTERNAL');
  });
  app.setNotFoundHandler({ preHandler: [] }, (_req, rep) => fail(rep, 404, 'NOT_FOUND'));

  idempotency(app, db, opts.now ?? (() => new Date()));
  // Composition: ports built once from the options, then every module's controllers (ADR 0006).
  const deps: Deps = { ...opts, db, kms, passkeys: webAuthnPasskeys(origin), oidc: opts.oauth ? oidcProvider(opts.oauth) : null };
  const welcome = demoWelcome(app, deps);
  if (welcome) deps.welcome = welcome;
  authRoutes(app, deps);
  for (const register of [identityRoutes, privacyRoutes, ingestionRoutes, feedRoutes, safetyRoutes, circleRoutes, releaseRoutes, demoRoutes]) register(app, deps);
  app.get('/.well-known/gpc.json', { config: { public: true } }, async () => ({ gpc: true, lastUpdate: '2026-12-02' }));
  app.get('/healthz', { config: { public: true, probe: true } }, async () => ({ ok: true }));
  app.get('/readyz', { config: { public: true, probe: true } }, async (_req, rep) => {
    const ok = await Promise.race([db.query('SELECT 1').then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 2000).unref())]);
    return rep.code(ok ? 200 : 503).send({ ok });
  });
  // Disclosure (PG-01, PG-02): security.txt and the policy are served by every server, configured or not.
  const txt = { origin, ...(securityContact ? { contact: securityContact } : {}), ...(opts.securityPolicy ? { policy: opts.securityPolicy } : {}) };
  securityTxt({ ...txt, now: new Date() }); // a bad address stops the server here, not on the first request
  app.get('/.well-known/security.txt', { config: { public: true, static: true } }, async (_req, rep) =>
    rep.type('text/plain; charset=utf-8').send(securityTxt({ ...txt, now: new Date() })));
  app.get('/security-policy', { config: { public: true, static: true } }, async (_req, rep) =>
    rep.headers({ 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-cache' }).send(POLICY));
  // The service worker handles shares. This is the fallback before it is installed.
  app.addContentTypeParser('application/x-www-form-urlencoded', (_r, p, done) => { p.resume(); p.on('end', () => done(null, {})); });
  app.post('/share', { config: { public: true } }, async (_req, rep) => rep.redirect('/#log', 303));
  if (webRoot) {
    for (const f of readdirSync(webRoot)) {
      const type = MIME[extname(f)];
      if (!type) continue;
      const data = readFileSync(join(webRoot, f));
      // index.html is the app; other pages (terms, guidelines, account deletion) are served without their extension.
      const path = f === 'index.html' ? '/' : f.endsWith('.html') ? `/${f.slice(0, -5)}` : `/${f}`;
      // HTML gets a fresh nonce per response (D03-08): only script tags written by us carry it, so a script injected
      // into the page (stored XSS) has no nonce and does not run.
      const html = type.startsWith('text/html') ? data.toString('utf8') : null;
      app.get(path, { config: { public: true, static: true } }, async (_req, rep) => {
        if (html === null) return rep.headers({ 'content-type': type, 'content-security-policy': PAGE_CSP, 'cache-control': 'no-cache' }).send(data);
        const nonce = randomBytes(18).toString('base64');
        return rep.headers({ 'content-type': type, 'content-security-policy': pageCsp(nonce), 'cache-control': 'no-cache' })
          .send(html.replaceAll('<script ', `<script nonce="${nonce}" `));
      });
    }
  }
  return app;
}
