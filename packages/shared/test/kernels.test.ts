import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { EMPTY_BASELINE, evaluateBehavioralAnomaly, type AnomalyBaselineState } from '../src/math/anomalyCusumEwma.ts';
import { buildStackedFeed, COLLISION_WINDOW_MS, feedCursor, type FriendCard } from '../src/math/collisionStacker.ts';
import { guardCapture } from '../src/privacy/sensitiveCategoryGuard.ts';
import { localHour, zoneForCountry } from '../src/privacy/circadianZone.ts';

const feed = (xs: number[], s: AnomalyBaselineState = EMPTY_BASELINE) => {
  const types: string[] = [];
  for (const x of xs) {
    const r = evaluateBehavioralAnomaly(s, x);
    s = r.nextState;
    types.push(r.anomalyType);
  }
  return { s, types };
};
describe('anomaly', () => {
  it('ignores routine', () => {
    for (const n of [1, 2, 10, 40]) expect(new Set(feed(Array(60).fill(n)).types)).toEqual(new Set(['NONE']));
    expect(new Set(feed(Array.from({ length: 60 }, (_, i) => 10 + (i % 2))).types)).toEqual(new Set(['NONE']));
  });
  it('fires once on a spike, then does not fire on the return to normal', () => {
    const { types } = feed([1, 1, 1, 1, 1, 1, 7, 1, 1]);
    expect(types[6]).toBe('OBSESSION_STREAK');
    expect(types.filter((t) => t !== 'NONE')).toHaveLength(1);
  });
  it('detects a sustained shift in both directions', () => {
    expect(feed([...Array(20).fill(4), ...Array(6).fill(6)]).types).toContain('HABIT_BREAK');
    expect(feed([...Array(20).fill(6), ...Array(6).fill(4)]).types).toContain('HABIT_BREAK');
  });
  it('is silent during warm-up', () => {
    expect(feed([1, 90, 1, 90, 1]).types).toEqual(Array(5).fill('NONE'));
  });
  it('one outlier barely moves the baseline', () => {
    const base = feed(Array(30).fill(2)).s;
    expect(evaluateBehavioralAnomaly(base, 10_000).nextState.ewmaMean).toBeLessThan(3);
  });
  it('state stays finite and non-negative', () => {
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 1e6, noNaN: true }), { maxLength: 200 }), (xs) => {
      const { s } = feed(xs);
      for (const v of Object.values(s)) if (!(Number.isFinite(v) && v >= 0)) return false;
      return true;
    }));
  });
  it('rejects bad input', () => {
    for (const x of [NaN, Infinity, -1]) expect(() => evaluateBehavioralAnomaly(EMPTY_BASELINE, x)).toThrow(RangeError);
  });
});

const NOW = 1_800_000_000_000;
const cardArb = fc.record({
  userId: fc.integer({ min: 1, max: 8 }), entityId: fc.integer({ min: 1, max: 5 }),
  localDay: fc.constantFrom('d1', 'd2', 'd3'), anomalyScore: fc.double({ min: 0, max: 20, noNaN: true }),
  createdAtMs: fc.integer({ min: NOW - 5 * 86_400_000, max: NOW + 86_400_000 }),
});
const cardsArb = fc.array(cardArb, { maxLength: 60 }).map((a) => a.map((c, i): FriendCard => ({ ...c, cardId: i + 1 })));
describe('collision stacker', () => {
  it('keeps the collision the charter sample loses', () => {
    const c = (cardId: number, userId: number, entityId: number, localDay: string, anomalyScore: number): FriendCard =>
      ({ cardId, userId, entityId, localDay, anomalyScore, createdAtMs: NOW - 1000 });
    const out = buildStackedFeed([c(1, 1, 10, 'd1', 3), c(2, 1, 11, 'd2', 9), c(3, 2, 10, 'd1', 3)], NOW);
    expect(out.find((i) => i.entityId === 10)).toMatchObject({ kind: 'COLLISION_STACK', userIds: [1, 2] });
  });
  it('holds its invariants for any input', () => {
    fc.assert(fc.property(cardsArb, (cards) => {
      const out = buildStackedFeed(cards, NOW);
      const byId = new Map(cards.map((c) => [c.cardId, c]));
      const shown = out.flatMap((i) => i.cardIds);
      expect(new Set(shown).size).toBe(shown.length);
      const days = shown.map((id) => `${byId.get(id)!.userId}:${byId.get(id)!.localDay}`);
      expect(new Set(days).size).toBe(days.length);
      expect(new Set(out.map((i) => i.entityId)).size).toBe(out.length);
      for (const i of out) {
        expect(new Set(i.userIds).size).toBe(i.userIds.length);
        expect(i.kind).toBe(i.userIds.length >= 2 ? 'COLLISION_STACK' : 'SINGLE_CARD');
        for (const id of i.cardIds) {
          const age = NOW - byId.get(id)!.createdAtMs;
          expect(age >= 0 && age <= COLLISION_WINDOW_MS).toBe(true);
          expect(byId.get(id)!.entityId).toBe(i.entityId);
        }
      }
    }));
  });
  it('does not depend on input order', () => {
    fc.assert(fc.property(cardsArb, (cards) => {
      expect(buildStackedFeed([...cards].reverse(), NOW)).toEqual(buildStackedFeed(cards, NOW));
    }));
  });
});

describe('privacy guard', () => {
  const ok = (url: string, title = 'Husn') => guardCapture({ url, title });
  it('derives the domain from the URL and strips tracking', () => {
    expect(ok('https://open.spotify.com/track/abc?si=t#x')).toMatchObject({ domain: 'MUSIC', canonicalUrl: 'https://open.spotify.com/track/abc', sensitive: false });
    expect(ok('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=1')).toMatchObject({ canonicalUrl: 'https://youtube.com/watch?v=dQw4w9WgXcQ' });
    expect(ok('https://strava.com/activities/1')).toMatchObject({ domain: 'FITNESS' });
    expect(ok('https://open.spotify.com/episode/1')).toMatchObject({ domain: 'PODCASTS' });
    expect(ok('https://evilyoutube.com/watch')).toMatchObject({ domain: 'LIFESTYLE' });
    expect(ok('https://shop.example.com/shoes?token=secret')).toMatchObject({ domain: 'LIFESTYLE', canonicalUrl: 'https://shop.example.com/shoes' });
  });
  it.each([
    ['https://mybank.com/statement', 'FINANCE'], ['https://netbanking.hdfcbank.com/x', 'FINANCE'], ['https://paypal.com/x', 'FINANCE'],
    ['https://mychart.org/a', 'MEDICAL_RECORD'], ['https://example.com/lab-results/1', 'MEDICAL_RECORD'], ['https://cityhospital-records.com/a', 'MEDICAL_RECORD'],
    ['https://example.com/login', 'CREDENTIAL'], ['https://example.com/a/reset-password', 'CREDENTIAL'], ['https://example.com/%6cogin', 'CREDENTIAL'],
    ['https://localhost/x', 'PRIVATE_HOST'], ['https://127.0.0.1/x', 'PRIVATE_HOST'], ['https://[::1]/x', 'PRIVATE_HOST'], ['https://nas.local/x', 'PRIVATE_HOST'],
    ['http://open.spotify.com/track/a', 'BAD_URL'], ['javascript:alert(1)', 'BAD_URL'], ['https://a:b@open.spotify.com/track/a', 'BAD_URL'],
    ['https://open.spotify.com:8443/track/a', 'BAD_URL'], ['https://open.spotify.com/', 'BAD_URL'], ['https://example.com/%zz', 'BAD_URL'],
  ])('refuses %s', (url, reason) => expect(ok(url)).toEqual({ allowed: false, reason }));
  it.each(['Your OTP is 482913', 'password: hunter2024', 'Card 4242 4242 4242 4242', 'ＯＴＰ 482913'])('refuses title %s', (t) =>
    expect(ok('https://example.com/a', t)).toEqual({ allowed: false, reason: 'CREDENTIAL' }));
  it.each([['https://youtu.be/abc123', 'My therapy session'], ['https://tinder.com/x', 'X'], ['https://youtu.be/abc123', 'dep​ression help'], ['https://goodreads.com/book/living-with-depression', 'Book']])(
    'marks %s %s sensitive', (url, t) => expect(ok(url, t)).toMatchObject({ allowed: true, sensitive: true }));
  it('never keeps a query string except a YouTube id', () => {
    fc.assert(fc.property(fc.webUrl({ withQueryParameters: true, validSchemes: ['https'] }), (url) => {
      const r = ok(url);
      return !r.allowed || !/[?#]/.test(r.canonicalUrl.replace(/\?v=[\w-]+$/, ''));
    }));
  });
});
describe('zones', () => {
  it('infers 9 PM in India', () => {
    expect(localHour(zoneForCountry('IN'), new Date('2026-12-02T15:30:00Z'))).toBe(21);
    expect(zoneForCountry('constructor')).toBe('UTC');
  });
});

describe('feed pages', () => {
  it('a cursor made now pages the same order hours later, with nothing repeated or skipped', () => {
    const t0 = Date.UTC(2026, 11, 2, 15, 30);
    const cards = Array.from({ length: 60 }, (_, i) => ({ cardId: i + 1, userId: (i % 20) + 1, entityId: (i * 7) % 23 + 1, localDay: `2026-12-0${(i % 2) + 1}`,
      anomalyScore: 1 + ((i * 37) % 11) / 3, createdAtMs: t0 - ((i * 5_003_917) % (70 * 3_600_000)) }));
    const full = buildStackedFeed(cards, t0).map((i) => i.entityId);
    const seen: number[] = [];
    let cursor: string | undefined, later = t0;
    for (;;) {
      const page = feedCursor(buildStackedFeed(cards, later), later, cursor, 4)!;
      seen.push(...page.items.map((i) => i.entityId));
      if (!page.nextCursor) break;
      cursor = page.nextCursor; later += 3_600_000; // each page is read an hour after the last
    }
    // Items that aged out of the 72-hour window while paging may drop; nothing else may move.
    expect(seen).toEqual(full.filter((e) => seen.includes(e)));
    expect(new Set(seen).size).toBe(seen.length);
    expect(feedCursor([], t0, 'nonsense', 4)).toBeNull();
  });
});
