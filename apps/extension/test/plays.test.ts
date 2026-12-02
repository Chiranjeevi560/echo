import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { counts, PlayTracker, prepare } from '../src/plays.ts';
const play = (t: PlayTracker, key: string, to: number, dur: number, from = 0) => { let n = 0; for (let s = from; s <= to; s++) if (t.tick(key, s, dur)) n++; return n; };
describe('plays', () => {
  it('counts half the length, capped at four minutes', () => {
    expect([counts(99, 200), counts(100, 200), counts(239, 5000), counts(240, 5000), counts(20, 20), counts(9, Infinity), counts(500, NaN)]).toEqual([false, true, false, true, false, false, false]);
  });
  it('counts once per play and again on a replay', () => {
    const t = new PlayTracker();
    expect(play(t, 'a', 200, 200)).toBe(1); expect(play(t, 'a', 200, 200)).toBe(1); expect(play(t, 'b', 50, 200)).toBe(0);
  });
  it('seeking does not count as playing', () => {
    const t = new PlayTracker();
    expect([0, 1, 150, 151, 199].map((s) => t.tick('a', s, 200))).not.toContain(true);
  });
  it('keeps blocked and sensitive items on the device', () => {
    expect(prepare('https://www.youtube.com/watch?v=abcdef1&t=9', '(3) Husn - YouTube')).toEqual({ url: 'https://youtube.com/watch?v=abcdef1', title: 'Husn' });
    expect(prepare('https://www.youtube.com/watch?v=abcdef1', 'Living with depression')).toBeNull();
    expect(prepare('https://mybank.com/x', 'A')).toBeNull();
  });
  it('asks for storage only, and runs only on media sites', () => {
    const m = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
    expect(m.permissions).toEqual(['storage']); expect(m.incognito).toBe('not_allowed');
    expect(m.content_scripts[0].matches.join()).not.toMatch(/<all_urls>|\*:\/\/\*/);
  });
});

describe('pause after a play', () => {
  it('reports the seconds really played, only once the item counted as a play', () => {
    const t = new PlayTracker();
    for (let s = 0; s <= 100; s += 1) t.tick('https://youtu.be/a', s, 180);
    expect(t.playedOnPause('https://youtu.be/a')).toBe(100);
    expect(t.playedOnPause('https://youtu.be/other')).toBe(0);
    const fresh = new PlayTracker();
    for (let s = 0; s <= 10; s += 1) fresh.tick('https://youtu.be/b', s, 180);
    expect(fresh.playedOnPause('https://youtu.be/b')).toBe(0);
  });
});
