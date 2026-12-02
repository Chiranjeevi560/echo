// Same TypeScript rules as the rest of the repo, plus React's own hooks rules.
// (eslint-config-expo was tried; its bundled plugins crash on ESLint 10.)
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist-web/**', '.expo/**', 'node_modules/**', 'eslint.config.mjs', 'jest.config.js', 'babel.config.js'] },
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    rules: {
      // The phone app talks to the API only. It must never reach into server or database code.
      'no-restricted-imports': ['error', { patterns: ['**/apps/api/**', '**/db/**', 'pg', 'fastify'] }],
    },
  },
);
