/* Notes, for the planted-bug runner, each browser test that failed only because a hook did (beforeAll above all, which
   starts the servers): the test itself noticed nothing (review of slice 7, R-L4). Playwright marks the first such test
   failed; its step list says which error was a hook's. */
import { appendFileSync } from 'node:fs';
import type { TestCase, TestResult, TestStep } from '@playwright/test/reporter';

/** The hook steps that failed, innermost only. */
const failedHooks = (steps: TestStep[]): number => steps.filter((s) => s.category === 'hook' && s.error).reduce((n, s) => n + (failedHooks(s.steps) || 1), 0);
export default class HookFailures {
  printsToStdio(): boolean { return false; }
  onTestEnd(t: TestCase, r: TestResult): void {
    const hooks = failedHooks(r.steps);
    if (hooks && r.errors.length <= hooks) appendFileSync(process.env.ECHO_HOOK_FAILURES!, `${JSON.stringify({ file: t.location.file, name: t.title })}\n`);
  }
}
