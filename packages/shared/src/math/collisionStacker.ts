export interface FriendCard {
  cardId: number;
  userId: number;
  entityId: number;
  localDay: string;
  anomalyScore: number;
  createdAtMs: number;
}
export interface FeedItem {
  kind: 'SINGLE_CARD' | 'COLLISION_STACK';
  entityId: number;
  userIds: number[];
  cardIds: number[];
  rankScore: number;
  latestMs: number;
}
export const COLLISION_WINDOW_MS = 72 * 3_600_000;

const better = (a: FriendCard, b: FriendCard): boolean =>
  a.anomalyScore !== b.anomalyScore ? a.anomalyScore > b.anomalyScore : a.cardId < b.cardId;

/** One card per friend per local day, grouped by entity, each friend shown once per stack. O(N log N). */
export function buildStackedFeed(cards: readonly FriendCard[], nowMs: number): FeedItem[] {
  const daily = new Map<string, FriendCard>();
  for (const c of cards) {
    const age = nowMs - c.createdAtMs;
    if (age < 0 || age > COLLISION_WINDOW_MS) continue;
    const key = `${c.userId}:${c.localDay}`;
    const held = daily.get(key);
    if (!held || better(c, held)) daily.set(key, c);
  }
  const groups = new Map<number, Map<number, FriendCard>>();
  for (const c of daily.values()) {
    const g = groups.get(c.entityId) ?? new Map<number, FriendCard>();
    const held = g.get(c.userId);
    if (!held || better(c, held)) g.set(c.userId, c);
    groups.set(c.entityId, g);
  }
  const items: FeedItem[] = [];
  for (const [entityId, g] of groups) {
    const members = [...g.values()].sort((a, b) => a.userId - b.userId);
    const latestMs = members.reduce((m, c) => Math.max(m, c.createdAtMs), 0);
    const top = members.reduce((m, c) => Math.max(m, c.anomalyScore), 0);
    const decay = Math.exp(-(nowMs - latestMs) / 86_400_000);
    items.push({
      kind: members.length >= 2 ? 'COLLISION_STACK' : 'SINGLE_CARD',
      entityId,
      userIds: members.map((c) => c.userId),
      cardIds: members.map((c) => c.cardId),
      rankScore: top * (1 + Math.log2(members.length)) * decay,
      latestMs,
    });
  }
  return items.sort((a, b) => b.rankScore - a.rankScore || a.entityId - b.entityId);
}

/* Keyset pages over the ranked feed. rankScore = base * exp(-(now - latest) / day), so ln(rankScore) + now / day is
   the same at every instant: the order between two items never changes as time passes, and a cursor made on one
   request stays valid on the next. Rounded so the same item always yields the same key. */
const DAY_MS = 86_400_000;
const keyOf = (i: FeedItem, nowMs: number): number => Math.round((Math.log(i.rankScore) + nowMs / DAY_MS) * 1e9) / 1e9;
export function feedCursor(items: readonly FeedItem[], nowMs: number, cursor: string | undefined, limit: number): { items: FeedItem[]; nextCursor: string | null } | null {
  let after: [number, number] | null = null;
  if (cursor !== undefined) {
    const m = /^(-?\d+(?:\.\d+)?|-Infinity)_(\d+)$/.exec(cursor);
    if (!m) return null;
    after = [Number(m[1]), Number(m[2])];
  }
  const rest = after === null ? [...items] : items.filter((i) => { const k = keyOf(i, nowMs); return k < after[0] || (k === after[0] && i.entityId > after[1]); });
  const page = rest.slice(0, limit), last = page.at(-1);
  return { items: page, nextCursor: rest.length > limit && last ? `${keyOf(last, nowMs)}_${last.entityId}` : null };
}
