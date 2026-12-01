// Local development: a throwaway database and the real server entry point on http://localhost:3000.
import { startPg } from './test/pg.ts';
const db = startPg();
await db.migrate();
process.env.DATABASE_URL = `postgresql://echo_api@/postgres?host=${encodeURIComponent(db.dir)}`;
process.env.ECHO_ORIGIN ??= 'http://localhost:3000';
process.on('SIGINT', () => process.exit()).on('SIGTERM', () => process.exit());
await import('../apps/api/src/main.ts');
console.log(`Echo is running at ${process.env.ECHO_ORIGIN}. Data is deleted when you stop it.`);
