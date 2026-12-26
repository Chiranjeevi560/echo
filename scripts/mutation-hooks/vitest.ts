/* Notes, for the planted-bug runner, each test that failed only because a hook did (beforeEach, afterEach): the test
   itself noticed nothing (review of slice 7, R-L4). Vitest marks such a test failed, and leaves the hook's own state at
   "run". A failed beforeAll needs no note: Vitest skips its tests. */
import { appendFileSync } from 'node:fs';

interface Case { name: string; module: { moduleId: string }; parent: Parent; task: { result?: { hooks?: Record<string, string | undefined> } }; result(): { state: string; errors?: readonly unknown[] } }
interface Parent { type: string; name?: string; parent?: Parent }
export default class HookFailures {
  onTestCaseResult(t: Case): void {
    const r = t.result(), hooks = Object.values(t.task.result?.hooks ?? {}).filter((s) => s === 'run').length;
    if (r.state !== 'failed' || !hooks || (r.errors?.length ?? 0) > hooks) return;
    const names = [t.name];
    for (let p: Parent | undefined = t.parent; p?.type === 'suite'; p = p.parent) names.unshift(p.name!);
    appendFileSync(process.env.ECHO_HOOK_FAILURES!, `${JSON.stringify({ file: t.module.moduleId, name: names.join(' ') })}\n`);
  }
}
