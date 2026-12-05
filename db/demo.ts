/* Local demo mode: the sample world (owner decision 2026-12-05, Wave 5A). Loaded only by main.ts after demoDecision,
   which refuses it outside development sign-in on localhost; it lives in db/, which no app or deployment ships, so
   the prototype's sample names never reach a shipped app (e2e/web.spec.ts, "only real data").
   Every account made on the demo server is greeted the same way: four friends in its circle, yesterday's cards with
   a collision and a thread, a friend in Ghost Mode, and today's drafts. Everything goes through the real API. */
import type { DemoActor, DemoSeedPort, DemoWorld } from '../apps/api/src/application/ports.ts';

type Item = [url: string, title: string];
/** Plays that make a draft: six different items, then seven of the same one (the anomaly a draft is made from). */
async function obsess(a: DemoActor, [url, title]: Item, filler: string): Promise<void> {
  for (let i = 0; i < 6; i++) await a.call('POST', '/v1/capture', { url: `${filler}${i}`, title: `${title.split(' ')[0]} warm-up ${i + 1}` });
  for (let i = 0; i < 7; i++) await a.call('POST', '/v1/capture', { url, title });
}
async function publishFirst(a: DemoActor, take: string, theme: 'rings' | 'stub' | 'type'): Promise<void> {
  const d = await a.call<{ drafts: { id: number }[] }>('GET', '/v1/drafts');
  if (d.drafts[0]) await a.call('POST', `/v1/drafts/${d.drafts[0].id}/publish`, { take, theme });
}

const SPOTIFY = 'https://open.spotify.com/track/', NETFLIX = 'https://www.netflix.com/title/', BOOKS = 'https://www.goodreads.com/book/show/', STEAM = 'https://store.steampowered.com/app/';
export const SAMPLE = {
  husn: [`${SPOTIFY}husn-anuv-jain`, 'Husn · Anuv Jain'] as Item,
  kota: [`${NETFLIX}kota-factory`, 'Kota Factory'] as Item,
  hailMary: [`${BOOKS}project-hail-mary`, 'Project Hail Mary · Andy Weir'] as Item,
  hades: [`${STEAM}hades-ii`, 'Hades II · Supergiant'] as Item,
  espresso: [`${SPOTIFY}espresso-sabrina-carpenter`, 'Espresso · Sabrina Carpenter'] as Item,
  office: [`${NETFLIX}the-office`, 'The Office'] as Item,
};
const FRIENDS = ['meera', 'kabir', 'zoya', 'ira'] as const;

/** A sample world of its own; the server uses one (demoSeed). */
export function createDemoSeed(): DemoSeedPort {
  let world: Promise<Record<(typeof FRIENDS)[number], DemoActor>> | null = null;
  const build = async (w: DemoWorld) => {
    // One at a time, so a failure leaves no sign-up in flight when the world is discarded.
    const f = {} as Record<(typeof FRIENDS)[number], DemoActor>;
    for (const h of FRIENDS) f[h] = await w.signUp(h);
    for (const a of Object.values(f)) await a.call('PUT', '/v1/privacy', { taste: true });
    // Yesterday: each friend's draft at midday, posted after 9 PM.
    await w.during(-1, 12, 0, async () => {
      await obsess(f.meera, SAMPLE.husn, `${SPOTIFY}m`); await obsess(f.kabir, SAMPLE.kota, `${NETFLIX}k`);
      await obsess(f.zoya, SAMPLE.hailMary, `${BOOKS}z`); await obsess(f.ira, SAMPLE.hades, `${STEAM}i`);
    });
    await w.during(-1, 21, 10, async () => {
      await publishFirst(f.meera, 'On repeat since the morning walk.', 'rings');
      await publishFirst(f.kabir, 'Rewatching it before exams, as one does.', 'stub');
      await publishFirst(f.zoya, 'Could not put it down. Rocky!', 'type');
      await publishFirst(f.ira, 'One more run. Then sleep. Probably.', 'rings');
    });
    for (const a of Object.values(f)) for (const b of FRIENDS) await a.call('POST', '/v1/circle', { handle: b }).catch(() => undefined);
    // Zoya is in Ghost Mode now: her past card stays, nothing new is recorded.
    await f.zoya.call('PUT', '/v1/privacy', { ghost: true });
    return f;
  };
  return {
    handles: FRIENDS,
    async welcome(w, userId) {
      // A failed build is forgotten, so the next sign-up tries again instead of failing until a restart (L5).
      const f = await (world ??= build(w).catch(async (e: unknown) => { world = null; await w.discard(); throw e; }));
      const me = await w.as(userId);
      const { handle } = await me.call<{ handle: string }>('GET', '/v1/me');
      await me.call('PUT', '/v1/privacy', { taste: true });
      for (const h of FRIENDS) { await me.call('POST', '/v1/circle', { handle: h }); await f[h].call('POST', '/v1/circle', { handle }); }
      // Yesterday you and Meera both posted Husn: a collision, and Meera says something in its thread.
      await w.during(-1, 12, 30, () => obsess(me, SAMPLE.husn, `${SPOTIFY}y`));
      await w.during(-1, 21, 12, () => publishFirst(me, 'The bridge at 2:10.', 'rings'));
      const feed = await me.call<{ items: { kind: string; entityId: number }[] }>('GET', '/v1/feed?limit=20');
      const both = feed.items.find((i) => i.kind === 'COLLISION_STACK');
      const said = both ? (await f.meera.call<{ messages: unknown[] }>('GET', `/v1/threads/${both.entityId}`)).messages.length > 0 : true;
      if (both && !said) await w.during(-1, 21, 20, () => f.meera.call('POST', `/v1/threads/${both.entityId}`, { body: 'You too?! That bridge.' }));
      // Today: two drafts waiting for you.
      await w.during(0, 11, 30, async () => { await obsess(me, SAMPLE.espresso, `${SPOTIFY}t`); await obsess(me, SAMPLE.office, `${NETFLIX}t`); });
    },
  };
}
export const demoSeed = createDemoSeed();
