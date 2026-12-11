import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countryProblem, EVENT_TYPES, HANDLE_PATTERN, handleProblem, REPORT_REASONS } from '../src/contracts/api.ts';
import { CARD, COLLIDE, css, DARK, hex, LIGHT, SOURCES, sourceOf } from '../src/design/tokens.ts';

const contrast = (a: string, b: string) => {
  const lum = (h: string) => { const [r, g, bl] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05);
};
describe('tokens', () => {
  it('converts OKLCH like the CSS spec', () => {
    expect(hex([0.627955, 0.257683, 29.2339])).toBe('#ff0000');
    expect(hex([1, 0, 0])).toBe('#ffffff');
    expect(hex([0, 0, 0])).toBe('#000000');
    expect(hex([0.519752, 0.176858, 142.495])).toBe('#008000');
  });
  it('the web stylesheet uses exactly these card colors', () => {
    const s = readFileSync(new URL('../../../apps/web/src/app.css', import.meta.url), 'utf8');
    const short = (v: Parameters<typeof css>[0]) => css(v).replace(/ 0\./g, ' .');
    // Map every selector to its --c value by reading the stylesheet rule by rule.
    const colors = new Map<string, string>();
    for (const r of s.split('}')) { const [sel, body] = r.split('{'); const c = /--c:(oklch\([^)]*\))/.exec(body ?? '')?.[1]; if (sel && c) for (const x of sel.split(',')) colors.set(x.trim(), c); }
    const rule = (sel: string) => colors.get(`.${sel}`);
    for (const [k, v] of Object.entries(CARD)) expect([k, rule(`d-${k.toLowerCase()}`)]).toEqual([k, short(v)]);
    COLLIDE.forEach((v, i) => expect(s).toContain(`.c${i}{stroke:${short(v)}}`));
  });
  it('card ink is readable on every card color, and text on both themes', () => {
    for (const v of Object.values(CARD)) expect(contrast('#14171c', hex(v))).toBeGreaterThanOrEqual(4.5);
    for (const p of [LIGHT, DARK]) { expect(contrast(hex(p.fg), hex(p.bg))).toBeGreaterThanOrEqual(7); expect(contrast(hex(p.muted), hex(p.bg))).toBeGreaterThanOrEqual(4.5); expect(contrast(hex(p.on), hex(p.action))).toBeGreaterThanOrEqual(4.5); }
  });
});
describe('source cards', () => {
  it('names the source app from the entity URL, most specific host first', () => {
    expect(sourceOf('https://open.spotify.com/track/husn')).toBe('spotify');
    expect(sourceOf('https://netflix.com/title/80225885')).toBe('netflix');
    expect(sourceOf('https://music.youtube.com/watch?v=abcdef')).toBe('ytmusic');
    expect(sourceOf('https://youtube.com/watch?v=abcdef')).toBe('youtube');
    expect(sourceOf('https://in.bookmyshow.com/movies/x')).toBe('bookmyshow');
    expect(sourceOf('https://www.amazon.in/dp/B0')).toBe('amazon');
    for (const u of ['https://goodreads.com/book/show/1', 'https://store.steampowered.com/app/1', 'https://notspotify.com/x', 'not a url', null]) expect([u, sourceOf(u)]).toEqual([u, null]);
  });
  it('every source the hosts name has a look, and the prototype draws the same colours', () => {
    const proto = readFileSync(new URL('../../../prototype/echo.html', import.meta.url), 'utf8');
    const drawn = new Map([...proto.matchAll(/ (\w+):\{name:'([^']+)',bg:'([^']+)',ink:'([^']+)',ring:'([^']+)',mark:'([^']+)',markInk:'([^']+)'\}/g)].map((m) => [m[1]!, m.slice(2)]));
    expect([...drawn.keys()]).toEqual(Object.keys(SOURCES));
    for (const [k, v] of Object.entries(SOURCES)) expect([k, drawn.get(k)]).toEqual([k, [v.name, v.bg, v.ink, v.ring, v.mark, v.markInk]]);
    for (const v of Object.values(SOURCES)) expect(v.bg.startsWith(v.solid) || v.bg.includes(v.solid)).toBe(true);
  });
});
describe('contracts', () => {
  it('the database accepts exactly the shared event types and report reasons', () => {
    const sql = ['0002_identity_telemetry', '0004_safety'].map((f) => readFileSync(new URL(`../../../db/migrations/${f}.sql`, import.meta.url), 'utf8')).join('\n');
    for (const t of EVENT_TYPES) expect(sql).toContain(`'${t}'`);
    for (const r of REPORT_REASONS) expect(sql).toContain(`'${r}'`);
  });
});

describe('handle and country messages', () => {
  it('say exactly what is wrong, and agree with the rule the database enforces', () => {
    // Capitals are not lowered behind the person's back: the message gives the handle to use (owner, Wave 2C).
    expect(handleProblem('Chiru_18')).toBe('Use lowercase letters: chiru_18');
    expect(handleProblem('CHIRU')).toBe('Use lowercase letters: chiru');
    expect(handleProblem('chiru_18')).toBeNull();
    expect(handleProblem('chiru 18')).toMatch(/^Spaces cannot be used/);
    expect(handleProblem('chiru-18')).toBe('\u201c-\u201d cannot be used. Use letters, numbers or underscores.');
    expect(handleProblem('ch')).toBeNull(); // still typing
    expect(handleProblem('ch', true)).toBe('Use at least 3 characters. You have 2.');
    expect(handleProblem('', true)).toBe('Choose a handle.');
    expect(handleProblem('a'.repeat(21))).toBe('Use 20 characters or fewer.');
    // A suggested handle is never itself refused (review of Wave 2C, finding 3).
    expect(handleProblem('AB', true)).toBe('Use at least 3 characters, in lowercase letters. You have 2.');
    expect(handleProblem('AB')).toBe('Use lowercase letters: ab'); // still typing: "ab" is not refused yet either
    expect(handleProblem('A'.repeat(21))).toBe('Use 20 characters or fewer, in lowercase letters.');
    for (const v of ['abc', 'a_1', 'x'.repeat(20), 'ab', 'a b', 'é_x', 'a'.repeat(21), 'ok!', '', 'Abc', 'abC', 'ÄBC', 'İab'])
      expect([v, handleProblem(v, true) === null]).toEqual([v, new RegExp(HANDLE_PATTERN).test(v)]);
    expect(countryProblem('IN', true)).toBeNull(); expect(countryProblem('I', true)).toMatch(/two-letter/); expect(countryProblem('I1')).toMatch(/letters only/);
  });
  it('property: the message is empty exactly when the database would accept the handle, and the suggested fix is accepted', () => {
    const ch = fc.constantFrom(...'abcxyzABCXYZ019_ -é'.split(''));
    fc.assert(fc.property(fc.array(ch, { maxLength: 24 }).map((a) => a.join('')), (v) => {
      const p = handleProblem(v, true);
      expect(p === null).toBe(new RegExp(HANDLE_PATTERN).test(v));
      for (const done of [true, false]) {
        const fix = /^Use lowercase letters: (.*)$/.exec(handleProblem(v, done) ?? '')?.[1];
        if (fix !== undefined) expect([v, done, fix, handleProblem(fix, done)]).toEqual([v, done, v.toLowerCase(), null]);
      }
    }), { numRuns: 500 });
  });
  it('error text is readable on both themes', () => {
    for (const p of [LIGHT, DARK]) for (const ground of [p.bg, p.surface]) expect(contrast(hex(p.alert), hex(ground))).toBeGreaterThanOrEqual(4.5);
  });
});
