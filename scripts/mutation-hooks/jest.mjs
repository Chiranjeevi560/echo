/* Notes, for the planted-bug runner, each phone test that failed without its own code failing: a hook did (review of
   slice 7, R-L4). Jest marks every test under a failed beforeAll as failed, though none ran. This is the phone suite's
   own environment (jest-expo) with one listener added. */
import { appendFileSync } from 'node:fs';
import Base from 'jest-expo/src/preset/nativeEnvironment.js';

export default class HookFailures extends Base {
  constructor(config, context) { super(config, context); this.file = context.testPath; this.own = new Set(); }
  async handleTestEvent(event, state) {
    await super.handleTestEvent?.(event, state);
    if (event.name === 'test_fn_failure') this.own.add(event.test);
    if (event.name !== 'test_done' || !event.test.errors.length || this.own.has(event.test)) return;
    const names = [event.test.name];
    for (let p = event.test.parent; p?.parent; p = p.parent) names.unshift(p.name);
    appendFileSync(process.env.ECHO_HOOK_FAILURES, `${JSON.stringify({ file: this.file, name: names.join(' ') })}\n`);
  }
}
