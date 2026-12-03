import { defineConfig } from 'vitest/config';
// The scorecard expects a result for every file these patterns find (scripts/check-steps.ts, testFiles).
import { VITEST_EXCLUDE, VITEST_INCLUDE } from './scripts/check-steps.ts';
export default defineConfig({ test: { include: VITEST_INCLUDE, exclude: VITEST_EXCLUDE, hookTimeout: 60_000 } });
