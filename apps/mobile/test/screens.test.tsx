/* Whole screens with the API mocked: text that can grow to 200 percent (D02-17), the virtualized feed (D02-14),
   offline copies and the outbox in the Log (D02-08, D02-09), and the biometric gate before deletion (D02-11). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { FeedItem, Me } from '@echo/shared/contracts';
import { feedKey, Friends, Log, You, type Ctx } from '../src/screens';
import { ToastHost } from '../src/ui';

jest.mock('../src/SwipeCard', () => ({ SwipeCard: () => null }));
jest.mock('../src/api', () => ({ api: jest.fn(), track: jest.fn(), explain: (e: Error) => e.message, withStepUp: (f: () => unknown) => f(), API_URL: '' }));
jest.mock('../src/biometric', () => ({ confirmIdentity: jest.fn() }));
jest.mock('../src/notifications', () => ({ reminderIsOn: jest.fn().mockResolvedValue(false), setReminder: jest.fn().mockResolvedValue('ON') }));
jest.mock('../src/offline', () => ({
  offline: jest.fn().mockResolvedValue({ outbox: { pending: jest.fn().mockResolvedValue([{ id: 1, path: '/v1/capture', label: 'Queued song', attempts: 1 }]) } }),
  onReplay: jest.fn(() => () => undefined), owner: jest.fn(() => '1'), queue: jest.fn().mockResolvedValue('QUEUED'),
  loadWithSnapshot: jest.fn(async (_n: string, load: () => Promise<unknown>) => ({ data: await load(), savedAt: null })),
}));
/* eslint-disable @typescript-eslint/no-require-imports */
const { api } = require('../src/api') as { api: jest.Mock };
const { confirmIdentity } = require('../src/biometric') as { confirmIdentity: jest.Mock };
const offline = require('../src/offline') as { queue: jest.Mock; loadWithSnapshot: jest.Mock; onReplay: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */

const me = { handle: 'chiru', privacy: { taste: true, ads: false, partner: false, sensitive: false, ghost: false }, gpc: false, needsChoice: false, needsTerms: false } as unknown as Me;
const ctx = { me, run: async (fn: () => Promise<unknown>) => { await fn(); }, go: jest.fn(), setPrivacy: jest.fn(), signOut: jest.fn() } as unknown as Ctx;
const wrap = (ui: React.ReactElement) => render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ToastHost>{ui}</ToastHost></SafeAreaProvider>);
const card = (i: number) => ({ cardId: i, userId: 100 + i, who: `f${i}`, mine: false, title: `Song ${i}`, take: null, theme: 'rings', domain: 'MUSIC', proof: 'VERIFIED', explanation: { count: 3, usual: 1, unit: 'plays' } });
const feed = (n: number): FeedItem[] => Array.from({ length: n }, (_, i) => ({ entityId: i + 1, kind: 'SINGLE', cards: [card(i + 1)] }) as unknown as FeedItem);
const routes = (r: Record<string, unknown>) => api.mockImplementation(async (_m: string, path: string) => { for (const [k, v] of Object.entries(r)) if (path.startsWith(k)) return v; return {}; });

beforeEach(() => { jest.clearAllMocks(); routes({ '/v1/feed': { items: feed(3) }, '/v1/log': { items: [{ id: 1, title: 'A long title that must wrap rather than be cut off at large text sizes', sensitive: false, proof: 'LOGGED' }] }, '/v1/circle': { people: [{ id: 2, handle: 'friend', seesMe: true, iSee: true }] }, '/v1/safety': { blocked: [], muted: [] } }); });

/** Nothing may stop text from growing to 200 percent, cut it to a line count, or box it in a fixed height. */
type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
function expectScalableText() {
  let texts = 0;
  const walk = (n: Node | string, boxed: string | null, inFeed = false) => {
    if (typeof n === 'string') return;
    const st = (StyleSheet.flatten(n.props.style as object) ?? {}) as { height?: unknown; maxHeight?: unknown; opacity?: unknown };
    const feed = inFeed || n.props.testID === 'feed';
    // FlashList's own collection view takes the summed height of its measured rows, so it grows with the text.
    const measured = feed && st.opacity !== undefined && st.maxHeight === undefined;
    const box = n.type === 'View' && !measured && (st.height !== undefined || st.maxHeight !== undefined) ? `View ${JSON.stringify(st)}` : boxed;
    if (n.type === 'Text') {
      texts++;
      expect(n.props.allowFontScaling).not.toBe(false);
      const m = n.props.maxFontSizeMultiplier as number | undefined;
      if (m !== undefined) expect(m === 0 || m >= 2).toBe(true);
      expect(n.props.numberOfLines).toBeUndefined();
      expect(box).toBeNull(); // no fixed-height box around text
    }
    for (const c of n.children ?? []) walk(c, box, feed);
  };
  const tree = screen.toJSON() as Node | Node[];
  for (const n of Array.isArray(tree) ? tree : [tree]) walk(n, null);
  expect(texts).toBeGreaterThan(5);
}

describe('text at 200 percent', () => {
  it.each([['Friends', Friends], ['Log', Log], ['You', You]] as const)('%s lets every text grow, wrap and push the layout', async (_n, Page) => {
    await wrap(<Page ctx={ctx} />);
    await screen.findByText(_n === 'You' ? '@friend' : _n === 'Log' ? /A long title/ : 'Song 1');
    expectScalableText();
  });
});

describe('the feed (FlashList)', () => {
  it('500 cards: one virtualized list with a stable, unique key per card', async () => {
    routes({ '/v1/feed': { items: feed(500) } });
    await wrap(<Friends ctx={ctx} />);
    await screen.findByText('Song 1');
    expect(screen.getByTestId('feed')).toBeTruthy();
    expect(new Set(feed(500).map(feedKey)).size).toBe(500);
    expect(screen.queryByText('Song 500')).toBeNull(); // not every card is built up front
  });
  it('reads the saved copy offline and says so', async () => {
    offline.loadWithSnapshot.mockResolvedValueOnce({ data: { items: feed(2) }, savedAt: new Date('2026-12-02T15:04:00Z').getTime() });
    await wrap(<Friends ctx={ctx} />);
    expect(await screen.findByText(/^Offline\. Showing what was saved at/)).toBeTruthy();
    expect(offline.loadWithSnapshot).toHaveBeenCalledWith('feed', expect.any(Function));
  });
});

describe('the Log and the outbox', () => {
  it('a capture is queued on the phone first, and what is still waiting is listed', async () => {
    await wrap(<Log ctx={ctx} />);
    expect(await screen.findByText('Queued song (will try again)')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Link or shared text'), 'Husn https://open.spotify.com/track/a');
    await fireEvent.press(screen.getByTestId('save'));
    await waitFor(() => expect(offline.queue).toHaveBeenCalledWith('POST', '/v1/capture', { url: 'https://open.spotify.com/track/a', title: 'Husn' }, 'Husn'));
    expect(api).not.toHaveBeenCalledWith('POST', '/v1/capture', expect.anything());
  });
  it('an item given up after 23 hours is never removed without a word (final review of Wave 2B, finding 1)', async () => {
    await wrap(<Log ctx={ctx} />);
    await screen.findByText('Queued song (will try again)');
    const listeners = offline.onReplay.mock.calls.map((c) => c[0] as (r: unknown) => void);
    const item = { id: 1, path: '/v1/capture', label: 'Trek playlist', attempts: 3 };
    for (const l of listeners) l({ sent: 0, waiting: 0, rejected: [], expired: [item], held: 0 });
    expect(await screen.findByText('Could not confirm “Trek playlist” was saved. Check your log and save it again if it is missing.')).toBeTruthy();
  });
});

describe('biometric step-up before deletion', () => {
  it('nothing is deleted unless the person confirms with Face ID, fingerprint or passcode', async () => {
    await wrap(<You ctx={ctx} />);
    await screen.findByText('@friend');
    await fireEvent.press(screen.getByTestId('delete-account'));
    confirmIdentity.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId('delete-forever'));
    expect(await screen.findByText('Not confirmed. Nothing was changed.')).toBeTruthy();
    expect(api).not.toHaveBeenCalledWith('DELETE', '/v1/me');
    confirmIdentity.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByTestId('delete-forever'));
    await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/v1/me'));
    expect(ctx.signOut).toHaveBeenCalled();
  });
});
