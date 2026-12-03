import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { coverageErrors, crosswalkErrors } from '../crosswalk-check.ts';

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

describe('crosswalk completeness against the brief (final review of Wave 2B, finding 6)', () => {
  const brief = ['## Part 4', '### Stage 1. Discover', 'text', '### Stage 2. Define', '## Part 5', '### Phase 2. Native', 'Build:', '1. **Runtime:** x', '2. **Android:** y',
    '   3. indented is not an item', 'Tests: 1. not an item either', '---', '4. after the phase is not an item'].join('\n');
  it('accepts a crosswalk with a row for every stage and every numbered build item, sub-rows included', () => {
    expect(coverageErrors(brief, table('| S1 | a | D01-01 | 1 |', '| S2.1 | b | D01-01 | 1 |', '| P2.1 | c | D01-01 | 2B |', '| P2.2b | d | D01-01 | 5A |'))).toEqual([]);
  });
  it('names each stage, phase and item that has no row', () => {
    expect(coverageErrors(brief, table('| S1 | a | D01-01 | 1 |', '| P2.1 | c | D01-01 | 2B |'))).toEqual(['Part 4 Stage 2 has no crosswalk row', 'Part 5 Phase 2 item 2 has no crosswalk row']);
    expect(coverageErrors(brief, table('| S1 | a | D01-01 | 1 |', '| S2 | b | D01-01 | 1 |'))).toEqual(['Part 5 Phase 2 has no crosswalk rows', 'Part 5 Phase 2 item 1 has no crosswalk row', 'Part 5 Phase 2 item 2 has no crosswalk row']);
  });
  it('a row P2.10 does not stand in for item 1, and the real brief and crosswalk agree', () => {
    expect(coverageErrors(brief, table('| S1 | a | D01-01 | 1 |', '| S2 | b | D01-01 | 1 |', '| P2.10 | c | D01-01 | 2B |', '| P2.2 | d | D01-01 | 2B |'))).toEqual(['Part 5 Phase 2 item 1 has no crosswalk row']);
    expect(coverageErrors(readFileSync('docs/BIGTECH_MASTER_PROMPT.md', 'utf8'), readFileSync('docs/BRIEF_CROSSWALK.md', 'utf8'))).toEqual([]);
  });
});
