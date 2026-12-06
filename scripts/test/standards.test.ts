/* The standards register (D11-23, D11-24): imported from the publisher's file, re-verified on every check, and every
   row mapped to a matrix control or a written exception. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csv, DIR, fileOf, IMPORTS, MATRIX, mappingError, matrixControls, readTable, REGISTER, SOURCES, sourceErrors, tierOne, type Imported } from '../standards.ts';
import { STEPS } from '../check-steps.ts';

const imports = JSON.parse(readFileSync(IMPORTS, 'utf8')) as Record<string, Imported>;
const controls = matrixControls(readFileSync(MATRIX, 'utf8'));
const asvs = SOURCES.find((s) => s.key === 'asvs')!;
const raw = (s = asvs) => readFileSync(`${DIR}/sources/${s.raw}`);
const md = (s = asvs) => readFileSync(fileOf(s), 'utf8');

describe('the standards register', () => {
  it('every imported source matches its kept file, its recorded hash and count, and maps every row', () => {
    for (const s of SOURCES) expect([s.key, sourceErrors(s, raw(s), imports[s.key], md(s), controls)]).toEqual([s.key, []]);
    expect(Object.fromEntries(SOURCES.map((s) => [s.key, imports[s.key]!.rows]))).toEqual({ asvs: 345, masvs: 24, 'cwe-top25': 25, scorecard: 20, wcag: 87 });
    expect(STEPS).toContainEqual(['standards', 'node scripts/standards.ts --check']);
  });
  it('refuses a kept file that was changed, a missing row and a row whose requirement text was edited', () => {
    const changed = Buffer.from(raw().toString('utf8').replace('Verify that input is decoded', 'Verify that input is decodeD'));
    expect(sourceErrors(asvs, changed, imports.asvs, md(), controls)[0]).toMatch(/does not match its recorded SHA-256/);
    expect(sourceErrors(asvs, raw(), { ...imports.asvs!, rows: 344 }, md(), controls)[0]).toMatch(/345 rows, 344 recorded/);
    const lines = md().split('\n'), at = lines.findIndex((l) => l.startsWith('| V1.1.2 |'));
    expect(sourceErrors(asvs, raw(), imports.asvs, lines.filter((_, i) => i !== at).join('\n'), controls)[0]).toMatch(/344 rows, the import has 345/);
    const edited = md().replace('| V1.1.2 | L2 | Verify that the application performs output encoding', '| V1.1.2 | L2 | Verify that the application sometimes performs output encoding');
    expect(sourceErrors(asvs, raw(), imports.asvs, edited, controls)).toEqual(['docs/standards/S1-asvs.md: row 2 (V1.1.2) is not the imported V1.1.2; requirement text is never edited by hand']);
    expect(sourceErrors(asvs, raw(), { ...imports.asvs!, version: '4.0.3' }, md(), controls)[0]).toMatch(/version or URL differs/);
  });
  it('a mapping names controls that exist, or gives a written reason', () => {
    expect(mappingError('D08-17', controls)).toBeNull();
    expect(mappingError('D08-17, D11-20', controls)).toBeNull();
    expect(mappingError('', controls)).toMatch(/unmapped/);
    expect(mappingError('D99-99', controls)).toMatch(/names no matrix control: D99-99/);
    expect(mappingError('D08-17, ASVS', controls)).toMatch(/ASVS/);
    expect(mappingError('exception: n/a', controls)).toMatch(/written reason/);
    expect(mappingError('exception: Echo has no WebRTC: no calls, no media streams', controls)).toBeNull();
    const unmapped = md().replace(/(\| V1\.1\.2 \|.*\| )D08-17 \|/, '$1 |');
    expect(sourceErrors(asvs, raw(), imports.asvs, unmapped, controls)).toEqual(['docs/standards/S1-asvs.md: V1.1.2 unmapped: name the matrix controls that prove it, or write an exception']);
  });
  it('reads the publishers\' formats: quoted CSV, the Scorecard checks file and the register\'s Tier 1 rows', () => {
    expect(csv('a,"b, ""c""\nd"\r\n1,2\n')).toEqual([['a', 'b, "c"\nd'], ['1', '2']]);
    const sc = SOURCES.find((s) => s.key === 'scorecard')!.parse(raw(SOURCES.find((s) => s.key === 'scorecard')).toString('utf8'));
    expect(sc.find((r) => r.id === 'Dangerous-Workflow')).toEqual({ id: 'Dangerous-Workflow', level: 'Critical', text: expect.stringContaining('dangerous') });
    expect(sc.every((r) => r.level && r.text)).toBe(true);
    expect(readTable(md())[0]).toEqual({ id: 'V1.1.1', level: 'L2', text: expect.stringMatching(/^Verify that input is decoded/), mapping: 'D08-17' });
    const tier = tierOne(readFileSync(REGISTER, 'utf8'));
    expect(tier).toEqual(expect.arrayContaining(['S1', 'S2', 'S4', 'G6', 'E1', 'L3']));
    expect(tier).not.toContain('A12');
  });
});
