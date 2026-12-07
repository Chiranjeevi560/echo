import { ESLint } from 'eslint';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The architecture is enforced by lint (eslint.config.js). These cases prove each rule bites: every forbidden import
// is reported, and the allowed ones are not (D01-04, D01-13, D07-01).
const eslint = new ESLint({ cwd: new URL('../../..', import.meta.url).pathname });
const errors = async (file: string, code: string) =>
  (await eslint.lintText(code, { filePath: file }))[0]!.messages.filter((m) => m.ruleId === 'no-restricted-imports').map((m) => m.message);

describe('architecture fitness rules', () => {
  const forbidden: [string, string, RegExp][] = [
    ['apps/api/src/domain/x.ts', "import { pgDatabase } from '../infrastructure/adapters/postgres/database.ts';", /inward/],
    ['apps/api/src/domain/x.ts', "import type { Sql } from '../application/ports.ts';", /inward/],
    ['apps/api/src/domain/x.ts', "import Fastify from 'fastify';", /fastify/],
    ['apps/api/src/domain/x.ts', "import { readFileSync } from 'node:fs';", /node:fs/],
    ['apps/api/src/application/x.ts', "import { pgDatabase } from '../infrastructure/adapters/postgres/database.ts';", /inward/],
    ['apps/api/src/application/x.ts', "import Fastify from 'fastify';", /fastify/],
    ['apps/api/src/modules/feed/http.ts', "import pg from 'pg';", /Vendor SDKs/],
    ['apps/api/src/infrastructure/http/x.ts', "import { jwtVerify } from 'jose';", /Vendor SDKs/],
    ['apps/api/src/modules/identity/auth.ts', "import { verifyRegistrationResponse } from '@simplewebauthn/server';", /Vendor SDKs/],
    ['apps/api/src/modules/anomaly/x.ts', "import { bid } from '../ads/auction.ts';", /firewall/],
    ['apps/api/src/modules/feed/http.ts', "import { radar } from '../culture-radar/http.ts';", /firewall/],
    ['apps/api/src/modules/taste-graph/x.ts', "import { x } from '../../modules/ads/domain/y.ts';", /firewall/],
    ['apps/api/src/modules/safety/x.ts', "import { x } from '../ads/x.ts';", /firewall/],
    ['packages/shared/src/math/x.ts', "import { x } from '../commerce/y.ts';", /firewall/],
  ];
  it.each(forbidden)('%s rejects: %s', async (file, code, why) => {
    const m = await errors(file, code);
    expect(m.length).toBe(1);
    expect(m[0]).toMatch(why);
  });
  const allowed: [string, string][] = [
    ['apps/api/src/infrastructure/adapters/postgres/x.ts', "import pg from 'pg';"],
    ['apps/api/src/infrastructure/adapters/oauth/x.ts', "import { jwtVerify } from 'jose';"],
    ['apps/api/src/modules/feed/http.ts', "import type { Sql } from '../../application/ports.ts';"],
    ['apps/api/src/application/x.ts', "import { isDraftHour } from '../domain/draftHour.ts';"],
    ['apps/api/src/modules/ads/x.ts', "import { feedRoutes } from '../feed/http.ts';"],
  ];
  it.each(allowed)('%s allows: %s', async (file, code) => expect(await errors(file, code)).toEqual([]));

  it('no file in the API imports a vendor SDK outside the adapters, and no social module imports commerce', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } };
    const root = new URL('../src', import.meta.url).pathname;
    walk(root);
    for (const f of files) {
      const imports = [...readFileSync(f, 'utf8').matchAll(/from '([^']+)'/g)].map((m) => m[1]!);
      const rel = f.slice(root.length + 1);
      if (!rel.startsWith('infrastructure/adapters/') && rel !== 'main.ts') expect([rel, imports.filter((i) => /^(pg|jose|@simplewebauthn)/.test(i))]).toEqual([rel, []]);
      if (/^modules\/(anomaly|feed|taste-graph|safety)\//.test(rel)) expect([rel, imports.filter((i) => /ads|culture-radar|commerce/.test(i))]).toEqual([rel, []]);
    }
    expect(files.length).toBeGreaterThan(10);
  });
});

describe('decisions and configuration are documented', () => {
  const root = new URL('../../..', import.meta.url).pathname;
  it('every ADR is listed in the index', () => {
    const files = readdirSync(join(root, 'docs/adr')).filter((f) => /^\d{4}-.*\.md$/.test(f));
    const index = readFileSync(join(root, 'docs/adr/README.md'), 'utf8');
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) expect([f, index.includes(`(${f})`)]).toEqual([f, true]);
  });
  it('every environment variable the API reads is in .env.example', () => {
    const main = readFileSync(join(root, 'apps/api/src/main.ts'), 'utf8') + readFileSync(join(root, 'apps/api/src/domain/devAuth.ts'), 'utf8') + readFileSync(join(root, 'apps/api/src/domain/pool.ts'), 'utf8');
    const used = new Set([...main.matchAll(/(?:process\.env\.|env\.|env\(')([A-Z_]{3,})/g)].map((m) => m[1]!).filter((v) => v !== 'NODE_ENV'));
    const documented = readFileSync(join(root, '.env.example'), 'utf8');
    expect(used.size).toBeGreaterThan(8);
    for (const v of used) expect([v, new RegExp(`^${v}=`, 'm').test(documented)]).toEqual([v, true]);
  });
});
