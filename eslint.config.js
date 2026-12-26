import tseslint from 'typescript-eslint';
// Architecture fitness rules (ADR 0006). Flat config replaces a rule per matching block, so each block lists everything
// that layer may not import. apps/api/test/architecture.test.ts proves every forbidden import fails.
const IO = ['pg', 'fastify', 'fs', 'fs/*', 'http', 'https', 'net', 'node:fs', 'node:fs/*', 'node:http', 'node:https', 'node:net'];
/** Vendor SDKs live only in apps/api/src/infrastructure/adapters (D01-13). */
const VENDORS = ['pg', 'pg/*', 'jose', 'jose/*', '@simplewebauthn/*', '@electric-sql/*', '@aws-sdk/*', 'openai', 'expo-server-sdk', 'firebase-admin', 'web-push', 'mailauth', 'mailauth/**'];
const msg = (why) => ({ message: why });
const vendorBan = VENDORS.map((name) => ({ group: [name], ...msg('Vendor SDKs belong in infrastructure/adapters (D01-13).') }));
const COMMERCE = ['**/ads', '**/ads/**', '**/culture-radar', '**/culture-radar/**', '**/commerce', '**/commerce/**'];
const firewall = { group: COMMERCE, ...msg('The social engine may not see commercial code: 5-way firewall (D07-01).') };
const outward = (layers) => ({ group: layers, ...msg('Dependencies point inward: domain <- application <- infrastructure (D01-04).') });

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'apps/mobile/**', 'prototype/**', 'coverage/**', 'reports/**', 'test-results/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['packages/shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [...IO, '**/apps/**'] }],
      'no-restricted-globals': ['error', 'fetch', 'process'],
    },
  },
  {
    files: ['packages/shared/src/math/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...IO.map((n) => ({ group: [n] })), firewall, { group: ['**/apps/**'] }] }] },
  },
  // Everything in the API: no vendor SDKs outside the adapters.
  { files: ['apps/api/src/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: vendorBan }] } },
  // Domain: pure rules. No I/O, no framework, no outer layer.
  {
    files: ['apps/api/src/domain/**/*.ts', 'apps/api/src/modules/*/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...vendorBan, { group: ['fastify', 'fs', 'node:fs', 'node:fs/*', 'http', 'node:http', 'net', 'node:net'] },
      outward(['**/application/**', '**/infrastructure/**', '**/modules/*/http', '**/modules/*/http.ts', '**/modules/*/auth.ts']), firewall] }] },
  },
  // Application: use cases and ports. No framework, no adapters.
  {
    files: ['apps/api/src/application/**/*.ts', 'apps/api/src/modules/*/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...vendorBan, { group: ['fastify'] }, outward(['**/infrastructure/**', '**/modules/*/http', '**/modules/*/http.ts']), firewall] }] },
  },
  // The social engine: anomaly, feed, taste graph and safety never import ads or culture radar (D07-01).
  {
    files: ['apps/api/src/modules/{anomaly,feed,taste-graph,safety}/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...vendorBan, firewall] }] },
  },
  {
    files: ['apps/api/src/modules/{anomaly,feed,taste-graph,safety}/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...vendorBan, { group: ['fastify'] }, outward(['**/application/**', '**/infrastructure/**']), firewall] }] },
  },
  // The adapters and the composition root are where vendors are allowed.
  { files: ['apps/api/src/infrastructure/adapters/**/*.ts', 'apps/api/src/main.ts'], rules: { 'no-restricted-imports': 'off' } },
);
