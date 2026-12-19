// Local development: a throwaway database and the real server entry point on http://localhost:3000.
import { startPg } from './test/pg.ts';
const db = startPg();
await db.migrate();
process.env.DATABASE_URL = `postgresql://echo_api@/postgres?host=${encodeURIComponent(db.dir)}`;
process.env.ECHO_ORIGIN ??= 'http://localhost:3000';
process.env.NODE_ENV ??= 'development';
if (process.argv.includes('--phone')) Object.assign(process.env, { NODE_ENV: 'development', ECHO_DEV_AUTH: '1', ECHO_DEV_LAN: '1' });
// Local demo mode (db/demo.ts): every account made on this server gets sample friends, cards and drafts.
if (process.argv.includes('--demo')) Object.assign(process.env, { NODE_ENV: 'development', ECHO_DEV_AUTH: '1', ECHO_DEMO: '1' });
process.on('SIGINT', () => process.exit()).on('SIGTERM', () => process.exit());
await import('../apps/api/src/main.ts');
console.log(`Echo is running at ${process.env.ECHO_ORIGIN}. Data is deleted when you stop it.`);
