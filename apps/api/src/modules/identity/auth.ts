import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { zoneForCountry } from '../../../../../packages/shared/src/privacy/circadianZone.ts';
import type { Sql } from '../../application/ports.ts';
import type { SignedInSession } from '../../../../../packages/shared/src/contracts/api.ts';
import { body, cookie, FLOW_COOKIE, hash, HttpError, MOBILE_SIGNUP, newSession, normalizeCode, recoveryCode, secret, session, SESSION_COOKIE, setCookie, SIGNUP, SIGNUP_REQUIRED, startSession, type Deps } from '../../infrastructure/http/context.ts';
import { idParam } from '../../infrastructure/http/kit.ts';

interface Signup { handle: string; country: string; adult: true; terms: number }
/** Passkeys, recovery codes, OpenID Connect and, on a developer's machine only, development sign-in. */
export function authRoutes(app: FastifyInstance, { db, passkeys, oidc, origin, devAuth, demo, welcome, now = () => new Date() }: Deps): void {
  const pub = { public: true, rate: 'auth' as const };
  const begin = async (rep: FastifyReply, kind: string, data: object) => {
    const f = secret();
    await db.query('SELECT app.put_flow($1,$2,$3)', [hash(f), kind, data]);
    setCookie(rep, FLOW_COOKIE, f, 300);
  };
  const take = async <T>(req: FastifyRequest, rep: FastifyReply, kind: string): Promise<T> => {
    const f = cookie(req, FLOW_COOKIE);
    const r = f ? (await db.query('SELECT app.take_flow($1,$2) d', [hash(f), kind])).rows[0]?.d : null;
    setCookie(rep, FLOW_COOKIE, '', 0);
    if (!r) throw new HttpError(400, 'FLOW_EXPIRED');
    return r as T;
  };
  const createUser = async (c: Sql, s: Signup) =>
    Number((await c.query('SELECT app.create_user($1,$2,$3,$4,$5) id', [s.handle, s.country, zoneForCountry(s.country), s.adult, s.terms])).rows[0].id);

  app.post<{ Body: Signup }>('/v1/auth/passkey/register/options', { config: pub, schema: { body: body(SIGNUP_REQUIRED, SIGNUP) } }, async (req, rep) => {
    const { handle, country } = req.body;
    if ((await db.query('SELECT app.handle_taken($1) t', [handle])).rows[0]!.t) throw new HttpError(409, 'HANDLE_TAKEN');
    const o = await passkeys.registrationOptions(handle);
    await begin(rep, 'REGISTER', { challenge: o.challenge, handle, country, adult: true, terms: req.body.terms });
    return o;
  });
  app.post<{ Body: unknown }>('/v1/auth/passkey/register/verify', { config: pub }, async (req, rep) => {
    const f = await take<Signup & { challenge: string }>(req, rep, 'REGISTER');
    const k = await passkeys.verifyRegistration(req.body, f.challenge);
    if (!k) throw new HttpError(400, 'PASSKEY_REJECTED');
    await db.transaction(async (c) => {
      const u = await createUser(c, f);
      await c.query('SELECT app.add_passkey($1,$2,$3,$4)', [k.id, u, Buffer.from(k.publicKey), k.counter]);
      await startSession(c, rep, u);
    });
    return { ok: true };
  });
  app.post('/v1/auth/passkey/login/options', { config: pub }, async (_req, rep) => {
    const o = await passkeys.authenticationOptions();
    await begin(rep, 'LOGIN', { challenge: o.challenge });
    return o;
  });
  const assertPasskey = async (req: FastifyRequest<{ Body: unknown }>, rep: FastifyReply): Promise<number> => {
    const f = await take<{ challenge: string }>(req, rep, 'LOGIN');
    const b = req.body as { id?: unknown } | null, id = typeof b?.id === 'string' ? b.id : '';
    const k = (await db.query('SELECT * FROM app.find_passkey($1)', [id])).rows[0];
    if (!k) throw new HttpError(401, 'PASSKEY_REJECTED');
    const v = await passkeys.verifyAuthentication(req.body, f.challenge, { id, publicKey: new Uint8Array(k.public_key as Buffer), counter: Number(k.counter) });
    if (!v) throw new HttpError(401, 'PASSKEY_REJECTED');
    await db.query('SELECT app.bump_passkey($1,$2)', [id, v.newCounter]);
    return Number(k.user_id);
  };
  app.post<{ Body: unknown }>('/v1/auth/passkey/login/verify', { config: pub }, async (req, rep) => {
    await startSession(db, rep, await assertPasskey(req, rep));
    return { ok: true };
  });
  app.post<{ Body: unknown }>('/v1/auth/stepup/passkey', { config: { rate: 'auth' } }, async (req, rep) => {
    const s = session(req);
    if ((await assertPasskey(req, rep)) !== s.userId) throw new HttpError(403, 'WRONG_PASSKEY');
    await db.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
    return { ok: true };
  });
  app.post('/v1/auth/logout', async (req, rep) => {
    await db.query('SELECT app.end_session($1)', [session(req).tokenHash]);
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
  app.post('/v1/extension/token', { config: { stepUp: true, rate: 'account', idempotent: false } }, async (req) => {
    return { token: await newSession(db, req, session(req).userId, 'EXTENSION') };
  });
  app.get('/v1/auth/methods', { config: { public: true } }, async () => ({ passkey: true, oauth: Boolean(oidc), dev: Boolean(devAuth) }));

  // Recovery codes: shown once, stored hashed, each works once. Making new ones replaces the old (ADR 0005).
  const asMe = <T>(req: FastifyRequest, fn: (c: Sql) => Promise<T>) => db.asUser(session(req).userId, now(), fn);
  app.get('/v1/auth/recovery', async (req) => ({ unused: await asMe(req, async (c) => (await c.query('SELECT app.recovery_left() n')).rows[0].n as number) }));
  app.post('/v1/auth/recovery', { config: { stepUp: true, rate: 'account', idempotent: false } }, async (req) => {
    const codes = Array.from({ length: 10 }, () => recoveryCode());
    await asMe(req, (c) => c.query('SELECT app.set_recovery_codes($1)', [codes.map((x) => hash(x))]));
    return { codes };
  });
  // ID-02 (NIST SP 800-63B-4 §4.6, ASVS 5.0 7.4): using a code ends every session the account had, wherever it was, and
  // replaces all the codes with ten new ones, shown once here; the one new session starts in the same transaction.
  app.post<{ Body: { handle: string; code: string; client?: 'mobile' } }>('/v1/auth/recovery/use', { config: pub, schema: { body: body(['handle', 'code'], {
    handle: SIGNUP.handle, code: { type: 'string', minLength: 16, maxLength: 24 }, client: { const: 'mobile' } }) } }, async (req, rep) => {
    const codes = Array.from({ length: 10 }, () => recoveryCode());
    return db.transaction(async (c) => {
      const u = (await c.query('SELECT app.use_recovery_code($1,$2,$3) u', [req.body.handle, hash(normalizeCode(req.body.code)), codes.map((x) => hash(x))])).rows[0].u;
      if (u === null) throw new HttpError(401, 'RECOVERY_REJECTED');
      if (req.body.client === 'mobile') {
        const token = await newSession(c, req, Number(u), 'MOBILE');
        req.securityUser = Number(u);
        return { token, codes };
      }
      await startSession(c, rep, Number(u));
      return { ok: true, codes };
    });
  });

  // ID-01 (ASVS 5.0 7.5.2): where the person is signed in, and signing any one of those sessions out, or all but this
  // one. Ending sessions needs a fresh sign-in, like every other account change. The session in use is ended with
  // /v1/auth/logout, so the list never signs out the device it is shown on.
  app.get('/v1/auth/sessions', async (req) => {
    const rows = (await asMe(req, (c) => c.query('SELECT * FROM app.my_signins($1)', [session(req).sessionId]))).rows;
    return { sessions: rows.map((r): SignedInSession => ({ id: Number(r.session_id), kind: r.kind, label: r.label ?? null,
      createdAt: new Date(r.created_at).toISOString(), lastUsedAt: new Date(r.last_used_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString(), current: r.current })) };
  });
  app.delete<{ Params: { id: number } }>('/v1/auth/sessions/:id', { config: { stepUp: true, rate: 'privacy' }, schema: { params: idParam } }, async (req) => {
    const ok = (await asMe(req, (c) => c.query('SELECT app.revoke_session($1,$2) ok', [req.params.id, session(req).sessionId]))).rows[0].ok as boolean;
    if (!ok) throw new HttpError(404, 'NOT_FOUND');
    return { ok: true };
  });
  app.post('/v1/auth/sessions/revoke-others', { config: { stepUp: true, rate: 'account' } }, async (req) =>
    ({ ended: (await asMe(req, (c) => c.query('SELECT app.revoke_other_sessions($1) n', [session(req).sessionId]))).rows[0].n as number }));
  // Add a passkey to the signed-in account, for example after recovery.
  app.post('/v1/auth/passkey/add/options', { config: { stepUp: true, rate: 'auth' } }, async (req, rep) => {
    const me = (await asMe(req, (c) => c.query('SELECT handle FROM app.users'))).rows[0];
    const o = await passkeys.registrationOptions(String(me!.handle));
    await begin(rep, 'ADD_PASSKEY', { challenge: o.challenge, user: session(req).userId });
    return o;
  });
  app.post<{ Body: unknown }>('/v1/auth/passkey/add/verify', { config: { stepUp: true, rate: 'auth' } }, async (req, rep) => {
    const f = await take<{ challenge: string; user: number }>(req, rep, 'ADD_PASSKEY');
    if (f.user !== session(req).userId) throw new HttpError(403, 'FORBIDDEN');
    const k = await passkeys.verifyRegistration(req.body, f.challenge);
    if (!k) throw new HttpError(400, 'PASSKEY_REJECTED');
    await db.query('SELECT app.add_passkey($1,$2,$3,$4)', [k.id, f.user, Buffer.from(k.publicKey), k.counter]);
    return { ok: true };
  });

  if (oidc) {
    const redirect = `${origin}/v1/auth/oauth/callback`;
    interface Flow { state: string; nonce: string; verifier: string; stepUp: number | null }
    app.get<{ Querystring: { stepup?: string } }>('/v1/auth/oauth/start', { config: pub }, async (req, rep) => {
      const stepUp = req.query.stepup === '1' ? session(req).userId : null;
      const f: Flow = { state: secret(), nonce: secret(), verifier: secret(), stepUp };
      await begin(rep, 'OAUTH', f);
      return rep.redirect(oidc.authorizationUrl({ state: f.state, nonce: f.nonce, codeChallenge: hash(f.verifier).toString('base64url'), redirectUri: redirect, forceLogin: stepUp !== null }), 303);
    });
    app.get<{ Querystring: { code?: string; state?: string } }>('/v1/auth/oauth/callback', { config: pub }, async (req, rep) => {
      const f = await take<Flow>(req, rep, 'OAUTH');
      // The route's own outcome names the event (review of slice 2, L1): a step-up is not a sign-in, and a first-time
      // identity sent to finish signing up has signed no one in (its sign-up is logged by /v1/auth/oauth/finish).
      if (f.stepUp !== null) req.securityOutcome = 'STEP_UP_FAILED';
      if (!req.query.code || req.query.state !== f.state) throw new HttpError(400, 'OAUTH_REJECTED');
      const claims = await oidc.exchange(req.query.code, f.verifier, redirect);
      if (!claims || claims.nonce !== f.nonce) throw new HttpError(400, 'OAUTH_REJECTED');
      const known = (await db.query('SELECT app.find_identity($1,$2) id', [oidc.issuer, claims.subject])).rows[0]!.id;
      if (f.stepUp !== null) {
        const s = session(req);
        // auth_time is stamped by the provider in real time, so it is compared with real time, not the request clock.
        const recent = claims.authTime !== null && claims.authTime > Date.now() / 1000 - 300;
        if (Number(known) !== s.userId || f.stepUp !== s.userId || !recent) throw new HttpError(403, 'STEP_UP_FAILED');
        await db.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
        req.securityOutcome = 'STEP_UP';
        return rep.redirect('/#you', 303);
      }
      if (known === null) {
        await begin(rep, 'PENDING', { issuer: oidc.issuer, subject: claims.subject });
        req.securityOutcome = 'NONE';
        return rep.redirect('/#finish', 303);
      }
      await startSession(db, rep, Number(known));
      return rep.redirect('/', 303);
    });
    app.post<{ Body: Signup }>('/v1/auth/oauth/finish', { config: pub, schema: { body: body(SIGNUP_REQUIRED, SIGNUP) } }, async (req, rep) => {
      if ((await db.query('SELECT app.handle_taken($1) t', [req.body.handle])).rows[0].t) throw new HttpError(409, 'HANDLE_TAKEN');
      const f = await take<{ issuer: string; subject: string }>(req, rep, 'PENDING');
      await db.transaction(async (c) => {
        const u = await createUser(c, req.body);
        await c.query('SELECT app.add_identity($1,$2,$3)', [f.issuer, f.subject, u]);
        await startSession(c, rep, u);
      });
      return { ok: true };
    });
  }
  // Local development only: main.ts refuses to enable this off localhost.
  if (devAuth) app.post<{ Body: Signup & { client?: 'mobile' } }>('/v1/dev/session', { config: pub, schema: { body: body(SIGNUP_REQUIRED, MOBILE_SIGNUP) } }, async (req, rep) => {
    if (demo?.seed.handles.includes(req.body.handle)) throw new HttpError(409, 'HANDLE_TAKEN'); // a sample person's, in demo mode
    const u = await createUser(db, req.body);
    await welcome?.(u); // local demo mode only: the sample world around this new account
    if (req.body.client === 'mobile') {
      const token = await newSession(db, req, u, 'MOBILE');
      req.securityUser = u;
      return { userId: u, token };
    }
    await startSession(db, rep, u);
    return { userId: u };
  });
  // Development only, like sign-in above: confirms it is you, standing in for a passkey until phones have one (ADR 0005).
  if (devAuth) app.post('/v1/dev/stepup', { config: { rate: 'auth' } }, async (req) => {
    const s = session(req);
    await db.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
    return { ok: true };
  });
}
