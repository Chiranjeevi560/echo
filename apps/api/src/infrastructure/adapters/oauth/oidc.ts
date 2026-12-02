import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { OAuthProviderPort } from '../../../application/ports.ts';

export interface OidcConfig { issuer: string; clientId: string; clientSecret?: string; authorizationEndpoint: string; tokenEndpoint: string; jwksUri: string }

/** OpenID Connect with PKCE (S256) and nonce. The ID token is verified against the provider's keys, issuer, audience,
 *  algorithm and required claims; any failure returns null. */
export function oidcProvider(c: OidcConfig): OAuthProviderPort {
  const jwks = createRemoteJWKSet(new URL(c.jwksUri));
  return {
    issuer: c.issuer,
    authorizationUrl({ state, nonce, codeChallenge, redirectUri, forceLogin }) {
      const u = new URL(c.authorizationEndpoint);
      const q = { response_type: 'code', client_id: c.clientId, redirect_uri: redirectUri, scope: 'openid', state, nonce, code_challenge: codeChallenge,
        code_challenge_method: 'S256', ...(forceLogin ? { prompt: 'login', max_age: '0' } : {}) };
      for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
      return u.href;
    },
    async exchange(code, verifier, redirectUri) {
      const r = await fetch(c.tokenEndpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: c.clientId, code_verifier: verifier,
          ...(c.clientSecret ? { client_secret: c.clientSecret } : {}) }) }).catch(() => null);
      const idToken = r?.ok ? ((await r.json().catch(() => ({}))) as { id_token?: string }).id_token : undefined;
      if (!idToken) return null;
      const p = await jwtVerify(idToken, jwks, { issuer: c.issuer, audience: c.clientId, algorithms: ['RS256', 'ES256'], requiredClaims: ['sub', 'exp', 'iat'] }).then((x) => x.payload, () => null);
      if (!p?.sub || typeof p.nonce !== 'string') return null;
      return { subject: p.sub, nonce: p.nonce, authTime: typeof p.auth_time === 'number' ? p.auth_time : null };
    },
  };
}
