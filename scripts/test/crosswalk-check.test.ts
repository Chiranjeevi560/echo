import { describe, expect, it } from 'vitest';
import { crosswalkErrors } from '../crosswalk-check.ts';

const controls = new Set(['D01-01', 'D02-02']), adrs = new Set(['0007']);
const table = (...rows: string[]) => ['| Ref | Brief item | Controls or ADR | Wave |', '|---|---|---|---|', ...rows].join('\n');

describe('brief crosswalk check', () => {
  it('accepts rows that name existing controls or ADRs', () => {
    expect(crosswalkErrors(table('| P1 | Item | D01-01, D02-02 | 2A |', '| X1 | Item | ADR 0007 | 5A, Ext |'), controls, adrs)).toEqual([]);
  });
  it('rejects a row with no control and no ADR', () => {
    expect(crosswalkErrors(table('| P1 | Item | nothing yet | 2A |'), controls, adrs)).toEqual(['line 3: P1 names no control and no ADR']);
  });
  it('rejects unknown controls, unknown ADRs, unknown waves and repeated refs', () => {
    const e = crosswalkErrors(table('| P1 | Item | D09-99 | 2A |', '| P1 | Item | ADR 0042 | Soon |'), controls, adrs);
    expect(e).toEqual([
      'line 3: P1 names D09-99, which is not in the matrix',
      'line 4: P1 repeated',
      'line 4: P1 names ADR 0042, which does not exist',
      'line 4: P1 has unknown wave "Soon"',
    ]);
  });
  it('rejects an empty crosswalk', () => {
    expect(crosswalkErrors('# nothing', controls, adrs)).toEqual(['no crosswalk rows found']);
  });
});
