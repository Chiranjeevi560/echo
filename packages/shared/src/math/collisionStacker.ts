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
