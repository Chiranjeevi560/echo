import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { asUser } from './rlsContext.ts';
import { zoneForCountry } from '../../../packages/shared/src/privacy/circadianZone.ts';
import { body, cookie, FLOW_COOKIE, hash, HttpError, MOBILE_SIGNUP, normalizeCode, recoveryCode, secret, session, SESSION_COOKIE, setCookie, SIGNUP, SIGNUP_REQUIRED, startSession, tx, type Options } from './context.ts';

interface Signup { handle: string; country: string; adult: true; terms: number }
export function authRoutes(app: FastifyInstance, { pool, origin, devAuth, oauth }: Options): void {
  const rpID = new URL(origin).hostname;
  const pub = { public: true, rate: 'auth' as const };
  const begin = async (rep: FastifyReply, kind: string, data: object) => {
    const f = secret();
    await pool.query('SELECT app.put_flow($1,$2,$3)', [hash(f), kind, data]);
    setCookie(rep, FLOW_COOKIE, f, 300);
  };
  const take = async <T>(req: FastifyRequest, rep: FastifyReply, kind: string): Promise<T> => {
    const f = cookie(req, FLOW_COOKIE);
    const r = f ? (await pool.query('SELECT app.take_flow($1,$2) d', [hash(f), kind])).rows[0]?.d : null;
    setCookie(rep, FLOW_COOKIE, '', 0);
    if (!r) throw new HttpError(400, 'FLOW_EXPIRED');
    return r as T;
  };
  const createUser = async (c: { query: typeof pool.query }, s: Signup) =>
    Number((await c.query('SELECT app.create_user($1,$2,$3,$4,$5) id', [s.handle, s.country, zoneForCountry(s.country), s.adult, s.terms])).rows[0].id);

  app.post<{ Body: Signup }>('/v1/auth/passkey/register/options', { config: pub, schema: { body: body(SIGNUP_REQUIRED, SIGNUP) } }, async (req, rep) => {
    const { handle, country } = req.body;
    if ((await pool.query('SELECT app.handle_taken($1) t', [handle])).rows[0].t) throw new HttpError(409, 'HANDLE_TAKEN');
    const o = await generateRegistrationOptions({ rpName: 'Echo', rpID, userName: handle, attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    await begin(rep, 'REGISTER', { challenge: o.challenge, handle, country, adult: true, terms: req.body.terms });
    return o;
  });
  app.post<{ Body: RegistrationResponseJSON }>('/v1/auth/passkey/register/verify', { config: pub }, async (req, rep) => {
    const f = await take<Signup & { challenge: string }>(req, rep, 'REGISTER');
    const v = await verifyRegistrationResponse({ response: req.body, expectedChallenge: f.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
    if (!v?.verified || !v.registrationInfo) throw new HttpError(400, 'PASSKEY_REJECTED');
    const k = v.registrationInfo.credential;
    await tx(pool, async (c) => {
      const u = await createUser(c as never, f);
      await c.query('SELECT app.add_passkey($1,$2,$3,$4)', [k.id, u, Buffer.from(k.publicKey), k.counter]);
      await startSession(c, rep, u);
    });
    return { ok: true };
  });
  app.post('/v1/auth/passkey/login/options', { config: pub }, async (_req, rep) => {
    const o = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    await begin(rep, 'LOGIN', { challenge: o.challenge });
    return o;
  });
  const assertPasskey = async (req: FastifyRequest<{ Body: AuthenticationResponseJSON }>, rep: FastifyReply): Promise<number> => {
    const f = await take<{ challenge: string }>(req, rep, 'LOGIN');
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const k = (await pool.query('SELECT * FROM app.find_passkey($1)', [id])).rows[0];
    if (!k) throw new HttpError(401, 'PASSKEY_REJECTED');
    const v = await verifyAuthenticationResponse({ response: req.body, expectedChallenge: f.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id, publicKey: new Uint8Array(k.public_key), counter: Number(k.counter) } }).catch(() => null);
    if (!v?.verified) throw new HttpError(401, 'PASSKEY_REJECTED');
    await pool.query('SELECT app.bump_passkey($1,$2)', [id, v.authenticationInfo.newCounter]);
    return Number(k.user_id);
  };
  app.post<{ Body: AuthenticationResponseJSON }>('/v1/auth/passkey/login/verify', { config: pub }, async (req, rep) => {
    await startSession(pool, rep, await assertPasskey(req, rep));
    return { ok: true };
  });
  app.post<{ Body: AuthenticationResponseJSON }>('/v1/auth/stepup/passkey', { config: { rate: 'auth' } }, async (req, rep) => {
    const s = session(req);
    if ((await assertPasskey(req, rep)) !== s.userId) throw new HttpError(403, 'WRONG_PASSKEY');
    await pool.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
    return { ok: true };
  });
  app.post('/v1/auth/logout', async (req, rep) => {
    await pool.query('SELECT app.end_session($1)', [session(req).tokenHash]);
    setCookie(rep, SESSION_COOKIE, '', 0);
    return { ok: true };
  });
  app.post('/v1/extension/token', { config: { stepUp: true, rate: 'account' } }, async (req) => {
    const token = secret();
    await pool.query("SELECT app.create_session($1,$2,'EXTENSION')", [session(req).userId, hash(token)]);
    return { token };
  });
  app.get('/v1/auth/methods', { config: { public: true } }, async () => ({ passkey: true, oauth: Boolean(oauth), dev: Boolean(devAuth) }));

  // Recovery codes: shown once, stored hashed, each works once. Making new ones replaces the old (ADR 0005).
  const asMe = <T>(req: FastifyRequest, fn: (c: { query: typeof pool.query }) => Promise<T>) => asUser(pool, session(req).userId, fn as never) as Promise<T>;
  app.get('/v1/auth/recovery', async (req) => ({ unused: await asMe(req, async (c) => (await c.query('SELECT app.recovery_left() n')).rows[0].n as number) }));
  app.post('/v1/auth/recovery', { config: { stepUp: true, rate: 'account' } }, async (req) => {
    const codes = Array.from({ length: 10 }, () => recoveryCode());
    await asMe(req, (c) => c.query('SELECT app.set_recovery_codes($1)', [codes.map((x) => hash(x))]));
    return { codes };
  });
  app.post<{ Body: { handle: string; code: string; client?: 'mobile' } }>('/v1/auth/recovery/use', { config: pub, schema: { body: body(['handle', 'code'], {
    handle: SIGNUP.handle, code: { type: 'string', minLength: 16, maxLength: 24 }, client: { const: 'mobile' } }) } }, async (req, rep) => {
    const u = (await pool.query('SELECT app.use_recovery_code($1,$2) u', [req.body.handle, hash(normalizeCode(req.body.code))])).rows[0].u;
    if (u === null) throw new HttpError(401, 'RECOVERY_REJECTED');
    if (req.body.client === 'mobile') {
      const token = secret();
      await pool.query("SELECT app.create_session($1,$2,'MOBILE')", [Number(u), hash(token)]);
      return { token };
    }
    await startSession(pool, rep, Number(u));
    return { ok: true };
  });
  // Add a passkey to the signed-in account, for example after recovery.
  app.post('/v1/auth/passkey/add/options', { config: { stepUp: true, rate: 'auth' } }, async (req, rep) => {
    const me = (await asMe(req, (c) => c.query('SELECT handle FROM app.users'))).rows[0];
    const o = await generateRegistrationOptions({ rpName: 'Echo', rpID, userName: me.handle, attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    await begin(rep, 'ADD_PASSKEY', { challenge: o.challenge, user: session(req).userId });
    return o;
  });
  app.post<{ Body: RegistrationResponseJSON }>('/v1/auth/passkey/add/verify', { config: { stepUp: true, rate: 'auth' } }, async (req, rep) => {
    const f = await take<{ challenge: string; user: number }>(req, rep, 'ADD_PASSKEY');
    if (f.user !== session(req).userId) throw new HttpError(403, 'FORBIDDEN');
    const v = await verifyRegistrationResponse({ response: req.body, expectedChallenge: f.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
    if (!v?.verified || !v.registrationInfo) throw new HttpError(400, 'PASSKEY_REJECTED');
    const k = v.registrationInfo.credential;
    await pool.query('SELECT app.add_passkey($1,$2,$3,$4)', [k.id, f.user, Buffer.from(k.publicKey), k.counter]);
    return { ok: true };
  });

  if (oauth) {
    const jwks = createRemoteJWKSet(new URL(oauth.jwksUri));
    const redirect = `${origin}/v1/auth/oauth/callback`;
    interface Flow { state: string; nonce: string; verifier: string; stepUp: number | null }
    app.get<{ Querystring: { stepup?: string } }>('/v1/auth/oauth/start', { config: pub }, async (req, rep) => {
      const stepUp = req.query.stepup === '1' ? session(req).userId : null;
      const f: Flow = { state: secret(), nonce: secret(), verifier: secret(), stepUp };
      await begin(rep, 'OAUTH', f);
      const u = new URL(oauth.authorizationEndpoint);
      const q = { response_type: 'code', client_id: oauth.clientId, redirect_uri: redirect, scope: 'openid', state: f.state, nonce: f.nonce,
        code_challenge: hash(f.verifier).toString('base64url'), code_challenge_method: 'S256', ...(stepUp ? { prompt: 'login', max_age: '0' } : {}) };
      for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
      return rep.redirect(u.href, 303);
    });
    app.get<{ Querystring: { code?: string; state?: string } }>('/v1/auth/oauth/callback', { config: pub }, async (req, rep) => {
      const f = await take<Flow>(req, rep, 'OAUTH');
      if (!req.query.code || req.query.state !== f.state) throw new HttpError(400, 'OAUTH_REJECTED');
      const r = await fetch(oauth.tokenEndpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({ grant_type: 'authorization_code', code: req.query.code, redirect_uri: redirect, client_id: oauth.clientId, code_verifier: f.verifier,
          ...(oauth.clientSecret ? { client_secret: oauth.clientSecret } : {}) }) }).catch(() => null);
      const idToken = r?.ok ? ((await r.json()) as { id_token?: string }).id_token : undefined;
      const claims = idToken ? await jwtVerify(idToken, jwks, { issuer: oauth.issuer, audience: oauth.clientId, algorithms: ['RS256', 'ES256'], requiredClaims: ['sub', 'exp', 'iat'] }).then((x) => x.payload, () => null) : null;
      if (!claims?.sub || claims.nonce !== f.nonce) throw new HttpError(400, 'OAUTH_REJECTED');
      const known = (await pool.query('SELECT app.find_identity($1,$2) id', [oauth.issuer, claims.sub])).rows[0].id;
      if (f.stepUp !== null) {
        const s = session(req);
        const recent = typeof claims.auth_time === 'number' && claims.auth_time > Date.now() / 1000 - 300;
        if (Number(known) !== s.userId || f.stepUp !== s.userId || !recent) throw new HttpError(403, 'STEP_UP_FAILED');
        await pool.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
        return rep.redirect('/#you', 303);
      }
      if (known === null) {
        await begin(rep, 'PENDING', { issuer: oauth.issuer, subject: claims.sub });
        return rep.redirect('/#finish', 303);
      }
      await startSession(pool, rep, Number(known));
      return rep.redirect('/', 303);
    });
    app.post<{ Body: Signup }>('/v1/auth/oauth/finish', { config: pub, schema: { body: body(SIGNUP_REQUIRED, SIGNUP) } }, async (req, rep) => {
      if ((await pool.query('SELECT app.handle_taken($1) t', [req.body.handle])).rows[0].t) throw new HttpError(409, 'HANDLE_TAKEN');
      const f = await take<{ issuer: string; subject: string }>(req, rep, 'PENDING');
      await tx(pool, async (c) => {
        const u = await createUser(c as never, req.body);
        await c.query('SELECT app.add_identity($1,$2,$3)', [f.issuer, f.subject, u]);
        await startSession(c, rep, u);
      });
      return { ok: true };
    });
  }
  // Local development only: main.ts refuses to enable this off localhost.
  if (devAuth) app.post<{ Body: Signup & { client?: 'mobile' } }>('/v1/dev/session', { config: pub, schema: { body: body(SIGNUP_REQUIRED, MOBILE_SIGNUP) } }, async (req, rep) => {
    const u = await createUser(pool as never, req.body);
    if (req.body.client === 'mobile') {
      const token = secret();
      await pool.query("SELECT app.create_session($1,$2,'MOBILE')", [u, hash(token)]);
      return { userId: u, token };
    }
    await startSession(pool, rep, u);
    return { userId: u };
  });
  // Development only, like sign-in above: confirms it is you, standing in for a passkey until phones have one (ADR 0005).
  if (devAuth) app.post('/v1/dev/stepup', { config: { rate: 'auth' } }, async (req) => {
    const s = session(req);
    await pool.query('SELECT app.refresh_auth($1,$2)', [s.tokenHash, s.userId]);
    return { ok: true };
  });
}
