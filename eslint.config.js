import tseslint from 'typescript-eslint';
const IO = ['pg', 'fastify', 'fs', 'fs/*', 'http', 'https', 'net', 'node:fs', 'node:fs/*', 'node:http', 'node:https', 'node:net'];
export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'apps/mobile/**', 'prototype/**', 'coverage/**', 'reports/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['packages/shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [...IO, '**/apps/**'] }],
      'no-restricted-globals': ['error', 'fetch', 'process'],
    },
  },
  {
    files: ['apps/api/src/modules/{anomaly,feed-ranking,taste-twin,trust}/**/*.ts', 'packages/shared/src/math/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...IO, '**/ads/**', '**/commerce/**'] }] },
  },
);
