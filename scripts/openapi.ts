/* Writes or checks docs/openapi.v1.json from the API's routes (D01-07).
   node scripts/openapi.ts --write   regenerate
   node scripts/openapi.ts --check   fail if the routes changed without regenerating (runs in npm run check) */
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../apps/api/src/infrastructure/http/server.ts';
import { openApiDocument } from '../apps/api/src/infrastructure/http/openapi.ts';

const FILE = new URL('../docs/openapi.v1.json', import.meta.url);
// The pool never connects: building the routes needs no database.
const pool = new pg.Pool({ connectionString: 'postgresql://unused@localhost:1/none' });
const app = buildServer({ pool, origin: 'https://echo.app', oauth: { issuer: 'https://idp.example', clientId: 'echo', authorizationEndpoint: 'https://idp.example/authorize',
  tokenEndpoint: 'https://idp.example/token', jwksUri: 'https://idp.example/jwks' } });
await app.ready();
const doc = `${JSON.stringify(openApiDocument(app.routeTable), null, 2)}\n`;
await app.close(); await pool.end();
if (process.argv.includes('--write')) { writeFileSync(FILE, doc); console.log(`wrote ${Object.keys(JSON.parse(doc).paths).length} paths`); }
else {
  let held = '';
  try { held = readFileSync(FILE, 'utf8'); } catch { /* missing counts as stale */ }
  if (held !== doc) { console.error('docs/openapi.v1.json is stale: run npm run openapi -- --write and review the diff'); process.exit(1); }
}
