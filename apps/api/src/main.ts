import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { OAuthConfig } from './context.ts';
import { buildServer } from './server.ts';

const env = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};
const origin = env('ECHO_ORIGIN');
const devAuth = process.env.ECHO_DEV_AUTH === '1';
if (devAuth && new URL(origin).hostname !== 'localhost') throw new Error('ECHO_DEV_AUTH works only on localhost');
const oauth: OAuthConfig | undefined = process.env.OAUTH_ISSUER ? {
  issuer: env('OAUTH_ISSUER'), clientId: env('OAUTH_CLIENT_ID'), authorizationEndpoint: env('OAUTH_AUTHORIZATION_ENDPOINT'),
  tokenEndpoint: env('OAUTH_TOKEN_ENDPOINT'), jwksUri: env('OAUTH_JWKS_URI'), ...(process.env.OAUTH_CLIENT_SECRET ? { clientSecret: process.env.OAUTH_CLIENT_SECRET } : {}),
} : undefined;
const app = buildServer({ pool: new pg.Pool({ connectionString: env('DATABASE_URL') }), origin, devAuth, trustProxy: process.env.ECHO_TRUST_PROXY === '1',
  webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)), ...(oauth ? { oauth } : {}) });
// ECHO_DEV_LAN=1 lets a phone on the same Wi-Fi reach the development server. Anyone on that network can then sign up to it.
const lan = devAuth && process.env.ECHO_DEV_LAN === '1';
await app.listen({ port: Number(process.env.PORT ?? 3000), host: devAuth && !lan ? 'localhost' : '0.0.0.0' });
