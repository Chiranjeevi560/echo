import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { OAuthConfig } from './infrastructure/http/context.ts';
import { devAuthDecision } from './domain/devAuth.ts';
import { demoClock, demoDecision } from './domain/demo.ts';
import { buildServer } from './infrastructure/http/server.ts';
import { startWorker } from './infrastructure/adapters/postgres/worker.ts';
import { expoPush } from './infrastructure/adapters/push/expoPush.ts';

const env = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};
const origin = env('ECHO_ORIGIN');
const devAuth = devAuthDecision(process.env, origin);
// Local demo mode: refused (the server does not start) unless development sign-in is on, which needs localhost and
// NODE_ENV=development. The sample world lives in db/, which a deployment does not ship.
const demo = demoDecision(process.env, devAuth) ? { clock: demoClock(), seed: (await import('../../../db/demo.ts')).demoSeed } : undefined;
const oauth: OAuthConfig | undefined = process.env.OAUTH_ISSUER ? {
  issuer: env('OAUTH_ISSUER'), clientId: env('OAUTH_CLIENT_ID'), authorizationEndpoint: env('OAUTH_AUTHORIZATION_ENDPOINT'),
  tokenEndpoint: env('OAUTH_TOKEN_ENDPOINT'), jwksUri: env('OAUTH_JWKS_URI'), ...(process.env.OAUTH_CLIENT_SECRET ? { clientSecret: process.env.OAUTH_CLIENT_SECRET } : {}),
} : undefined;
// The API can run without the web app; serve its pages only when they have been built.
const webRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));
const hasWeb = existsSync(webRoot);
const pool = new pg.Pool({ connectionString: env('DATABASE_URL') });
// Optional read replica for read-only per-person work (D04-13).
const replica = process.env.READ_DATABASE_URL ? new pg.Pool({ connectionString: process.env.READ_DATABASE_URL }) : null;
const app = buildServer({ pool, replica, origin, devAuth, ...(demo ? { demo, now: demo.clock.now } : {}), trustProxy: process.env.ECHO_TRUST_PROXY === '1', log: process.stdout,
  ...(hasWeb ? { webRoot } : {}), ...(oauth ? { oauth } : {}),
  ...(process.env.ECHO_SECURITY_CONTACT ? { securityContact: process.env.ECHO_SECURITY_CONTACT } : {}) });
// ECHO_DEV_LAN=1 lets a phone on the same Wi-Fi reach the development server. Anyone on that network can then sign up to it.
const lan = devAuth && process.env.ECHO_DEV_LAN === '1';
await app.listen({ port: Number(process.env.PORT ?? 3000), host: devAuth && !lan ? 'localhost' : '0.0.0.0' });
if (!hasWeb) app.log.warn({}, 'no web build found; serving the API only');
// Push goes through Expo's service; EXPO_ACCESS_TOKEN is optional (it raises Expo's limits). EXPO_PUSH_URL overrides it.
const push = expoPush({ ...(process.env.EXPO_PUSH_URL ? { url: process.env.EXPO_PUSH_URL } : {}), ...(process.env.EXPO_ACCESS_TOKEN ? { accessToken: process.env.EXPO_ACCESS_TOKEN } : {}) });
const worker = process.env.ECHO_WORKER === '0' ? null : startWorker(pool, app.log, 60_000, push);
// On SIGTERM: stop taking work, let in-flight requests finish, then close the database pool (ADR 0005).
let closing = false;
const shutdown = async (signal: string) => {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'shutting down');
  await worker?.stop();
  await app.close();
  await pool.end();
  await replica?.end();
  app.log.info({}, 'stopped');
  process.exit(0);
};
for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, () => void shutdown(s));
