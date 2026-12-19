import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { OAuthConfig } from './infrastructure/http/context.ts';
import { devAuthDecision } from './domain/devAuth.ts';
import { demoClock, demoDecision } from './domain/demo.ts';
import { originDecision } from './domain/transport.ts';
import { residencyDecision } from './domain/residency.ts';
import { poolDecision } from './domain/pool.ts';
import { proxyDecision } from './infrastructure/http/proxies.ts';
import { wideFactorDecision } from './domain/clientKey.ts';
import { WRITERS } from './infrastructure/http/securityLog.ts';
import { buildServer } from './infrastructure/http/server.ts';
import { RUNBOOK, startWorker } from './infrastructure/adapters/postgres/worker.ts';
import { expoPush } from './infrastructure/adapters/push/expoPush.ts';
import { kmsDecision } from './infrastructure/adapters/kms/localKms.ts';
import { localPager, webhookPager } from './infrastructure/adapters/pager/pagers.ts';
import { lossPage, type Rota } from './domain/detection.ts';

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
// Production refuses plain HTTP: an http:// origin anywhere but this machine stops the server here (D11-20).
originDecision(origin);
const oauth: OAuthConfig | undefined = process.env.OAUTH_ISSUER ? {
  issuer: env('OAUTH_ISSUER'), clientId: env('OAUTH_CLIENT_ID'), authorizationEndpoint: env('OAUTH_AUTHORIZATION_ENDPOINT'),
  tokenEndpoint: env('OAUTH_TOKEN_ENDPOINT'), jwksUri: env('OAUTH_JWKS_URI'), ...(process.env.OAUTH_CLIENT_SECRET ? { clientSecret: process.env.OAUTH_CLIENT_SECRET } : {}),
} : undefined;
// The API can run without the web app; serve its pages only when they have been built.
const webRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));
const hasWeb = existsSync(webRoot);
// The security log's keys (ADR 0019): production refuses to start without a kept key.
const kms = kmsDecision(process.env);
residencyDecision(process.env);
// The pool's size is set on purpose (N2-L2): the security log's writers take at most half of it.
const pool = new pg.Pool({ connectionString: env('DATABASE_URL'), max: poolDecision(process.env, WRITERS) });
// Optional read replica for read-only per-person work (D04-13).
const replica = process.env.READ_DATABASE_URL ? new pg.Pool({ connectionString: process.env.READ_DATABASE_URL }) : null;
// The /48 rate tier's factor (S6-L3): a typed setting until it is measured against India's carriers.
const wideFactor = wideFactorDecision(process.env);
const app = buildServer({ pool, replica, origin, devAuth, wideFactor, ...(demo ? { demo, now: demo.clock.now } : {}), trustProxy: proxyDecision(process.env), log: process.stdout,
  ...(hasWeb ? { webRoot } : {}), ...(oauth ? { oauth } : {}),
  ...(process.env.ECHO_SECURITY_CONTACT ? { securityContact: process.env.ECHO_SECURITY_CONTACT } : {}),
  ...(process.env.ECHO_SECURITY_POLICY ? { securityPolicy: process.env.ECHO_SECURITY_POLICY } : {}), kms });
// ECHO_DEV_LAN=1 lets a phone on the same Wi-Fi reach the development server. Anyone on that network can then sign up to it.
const lan = devAuth && process.env.ECHO_DEV_LAN === '1';
await app.listen({ port: Number(process.env.PORT ?? 3000), host: devAuth && !lan ? 'localhost' : '0.0.0.0' });
if (!hasWeb) app.log.warn({}, 'no web build found; serving the API only');
// Push goes through Expo's service; EXPO_ACCESS_TOKEN is optional (it raises Expo's limits). EXPO_PUSH_URL overrides it.
const push = expoPush({ ...(process.env.EXPO_PUSH_URL ? { url: process.env.EXPO_PUSH_URL } : {}), ...(process.env.EXPO_ACCESS_TOKEN ? { accessToken: process.env.EXPO_ACCESS_TOKEN } : {}) });
// Detection pages the person on call (LR-03): through PAGER_WEBHOOK_URL when set, else to the log.
const pager = process.env.PAGER_WEBHOOK_URL ? webhookPager(process.env.PAGER_WEBHOOK_URL, env('PAGER_WEBHOOK_TOKEN')) : localPager(app.log);
const rota = JSON.parse(readFileSync(process.env.ECHO_ONCALL_ROTA ?? fileURLToPath(new URL('../../../docs/runbooks/on-call.json', import.meta.url)), 'utf8')) as Rota;
// Security events that were lost page the person on call (slice 6 recheck, S6R-L1; D13).
app.securityLog.onLoss((r) => pager.page(lossPage(r, rota, RUNBOOK, hostname())));
const worker = process.env.ECHO_WORKER === '0' ? null : startWorker(pool, app.log, 60_000, push, { pager, rota });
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
