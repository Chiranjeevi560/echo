/* The app shell's handling of shares (D02-12, D02-13): a link share is shown and saved only on "Save"; the link the
   app was opened with is handled once; Ghost Mode drops shares. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import App from '../App';

jest.mock('../src/SwipeCard', () => ({ SwipeCard: () => null }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../src/notifications', () => ({ registerPushToken: jest.fn().mockResolvedValue('NO_PROJECT'), unregisterPushToken: jest.fn(), reminderIsOn: jest.fn().mockResolvedValue(false), setReminder: jest.fn() }));
jest.mock('../src/shareInbox', () => ({ ...jest.requireActual('../src/shareInbox'), drainSharedFiles: jest.fn().mockResolvedValue(0) }));
jest.mock('../src/session', () => ({ endingFor: (r?: string) => (r === 'ACCOUNT_DELETED' ? 'DELETED' : 'EXPIRED'), endSession: jest.fn().mockResolvedValue(undefined), finishPendingWipe: jest.fn().mockResolvedValue(false), sendLogouts: jest.fn().mockResolvedValue(undefined), SHARES_OF: 'echo-shares-of', rememberOwner: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../src/offline', () => ({ heldCaptures: jest.fn().mockResolvedValue({ count: 0, endingSoon: 0, nextRemovalAt: null }), discardHeldCaptures: jest.fn().mockResolvedValue(0), setOwner: jest.fn(), owner: jest.fn(() => '1'), offline: jest.fn().mockResolvedValue(null), onReplay: jest.fn(() => () => undefined), queue: jest.fn().mockResolvedValue('QUEUED'), replay: jest.fn().mockResolvedValue(null), wipeOffline: jest.fn(), loadWithSnapshot: jest.fn(async (_n: string, l: () => Promise<unknown>) => ({ data: await l(), savedAt: null })) }));
const mockMe = { userId: 7, handle: 'chiru', privacy: { taste: true, ads: false, partner: false, sensitive: false, ghost: false }, gpc: false, needsChoice: false, needsTerms: false };
jest.mock('../src/api', () => ({
  api: jest.fn(async (_m: string, path: string) => (path === '/v1/me' ? mockMe : path === '/v1/drafts' ? { open: false, posted: false, drafts: [] } : {})),
  ApiError: class extends Error { status: number; reason: string | undefined; constructor(status: number, code: string, reason?: string) { super(code); this.status = status; this.reason = reason; } }, explain: (e: Error) => e.message, flush: jest.fn(), loadToken: jest.fn().mockResolvedValue(true), newSession: jest.fn(),
  saveToken: jest.fn(), setTelemetry: jest.fn(), track: jest.fn(), withStepUp: (f: () => unknown) => f(), API_URL: '',
  store: { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined) },
}));
/* eslint-disable @typescript-eslint/no-require-imports */
const { discardHeldCaptures, heldCaptures, queue, setOwner } = require('../src/offline') as { discardHeldCaptures: jest.Mock; heldCaptures: jest.Mock; queue: jest.Mock; setOwner: jest.Mock };
const { setReminder } = require('../src/notifications') as { setReminder: jest.Mock };
const { endSession, finishPendingWipe, rememberOwner } = require('../src/session') as { endSession: jest.Mock; finishPendingWipe: jest.Mock; rememberOwner: jest.Mock };
const { drainSharedFiles } = require('../src/shareInbox') as { drainSharedFiles: jest.Mock };
const { store } = require('../src/api') as { store: { get: jest.Mock; set: jest.Mock } };
const { api, ApiError } = require('../src/api') as { api: jest.Mock; ApiError: new (s: number, c: string, r?: string) => Error };
/* eslint-enable @typescript-eslint/no-require-imports */
const apiDefault = api.getMockImplementation()!; // a test that changes the API's answers must not leak into the next
const LINK = 'echo://share?text=Lofi%20set%20https%3A%2F%2Fyoutu.be%2Fabc&title=Lofi%20set';
let urlHandler: ((e: { url: string }) => void) | null = null;
beforeEach(() => {
  jest.clearAllMocks(); api.mockImplementation(apiDefault); mockMe.privacy.ghost = false; mockMe.needsTerms = false; mockMe.needsChoice = false; heldCaptures.mockResolvedValue({ count: 0, endingSoon: 0, nextRemovalAt: null });
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(LINK);
  jest.spyOn(Linking, 'addEventListener').mockImplementation(((_t: string, h: (e: { url: string }) => void) => { urlHandler = h; return { remove: () => undefined }; }) as never);
});

describe('iOS shares waiting at a sign-in (Claude Security candidate 41)', () => {
  const SHARE = { url: 'https://youtu.be/abc', text: null, title: 'Private note' };
  beforeEach(() => { (Linking.getInitialURL as jest.Mock).mockResolvedValue(null); drainSharedFiles.mockImplementationOnce(async (save: (p: object) => Promise<unknown>) => { await save(SHARE); return 1; }); });
  afterEach(() => { drainSharedFiles.mockReset(); drainSharedFiles.mockResolvedValue(0); store.get.mockResolvedValue(null); });
  it('one made while nobody, or someone else, was signed in is shown first, never saved by itself', async () => {
    for (const of of [null, '8']) {
      store.get.mockImplementation(async (k: string) => (k === 'echo-shares-of' ? of : null));
      if (of) drainSharedFiles.mockImplementationOnce(async (save: (p: object) => Promise<unknown>) => { await save(SHARE); return 1; });
      const v = await render(<App />);
      expect(await screen.findByText('Save to your log?')).toBeTruthy();
      expect(queue).not.toHaveBeenCalled();
      await waitFor(() => expect(store.set).toHaveBeenCalledWith('echo-shares-of', '7'));
      await v.unmount();
    }
  });
  it('one made by the person who is signed in is saved straight away', async () => {
    store.get.mockImplementation(async (k: string) => (k === 'echo-shares-of' ? '7' : null));
    await render(<App />);
    await waitFor(() => expect(queue).toHaveBeenCalledWith('POST', '/v1/capture', { url: 'https://youtu.be/abc', title: 'Private note' }, 'Private note'));
    expect(screen.queryByText('Save to your log?')).toBeNull();
  });
});

describe('shares arriving as links', () => {
  it('are shown first, saved only on Save, and the opening link is handled once', async () => {
    await render(<App />);
    expect(await screen.findByText('Save to your log?')).toBeTruthy();
    expect(screen.getByText('Lofi set')).toBeTruthy();
    expect(queue).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('save-share'));
    await waitFor(() => expect(queue).toHaveBeenCalledWith('POST', '/v1/capture', { url: 'https://youtu.be/abc', title: 'Lofi set' }, 'Lofi set'));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByText('Save to your log?')).toBeNull(); // the same opening link is not offered again
    expect(Linking.getInitialURL).toHaveBeenCalledTimes(1);
  });
  it('"Don\'t save" saves nothing', async () => {
    await render(<App />);
    await screen.findByText('Save to your log?');
    await fireEvent.press(screen.getByText("Don't save"));
    expect(queue).not.toHaveBeenCalled();
  });
  it('a later link while the app is open is offered too; Ghost Mode drops it', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null); mockMe.privacy.ghost = true;
    await render(<App />);
    await waitFor(() => expect(urlHandler).not.toBeNull());
    await act(async () => { urlHandler!({ url: LINK }); });
    await fireEvent.press(await screen.findByTestId('save-share'));
    expect(await screen.findByText('Ghost Mode is on, so that share was not saved.')).toBeTruthy();
    expect(queue).not.toHaveBeenCalled();
  });
});

/* Review finding 1: a 401 (expired or revoked session) ends the session through the same path as Sign out. */
describe('a session that ends with a 401', () => {
  it('at start: the pending-wipe check runs first, and a 401 from /v1/me ends the session', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN'); });
    await render(<App />);
    await waitFor(() => expect(endSession).toHaveBeenCalledWith('EXPIRED'));
    expect(finishPendingWipe.mock.invocationCallOrder[0]).toBeLessThan(api.mock.invocationCallOrder[0]!);
    expect(setOwner).not.toHaveBeenCalled();
  });
  it('at start: a 401 saying the account was deleted elsewhere ends the session as DELETED (finding 8)', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN', 'ACCOUNT_DELETED'); });
    await render(<App />);
    await waitFor(() => expect(endSession).toHaveBeenCalledWith('DELETED'));
  });
  it('at start: the signed-in person is remembered with the token, so a later 401 knows whose captures to keep', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    await render(<App />);
    await waitFor(() => expect(rememberOwner).toHaveBeenCalledWith(7));
  });
  // Owner decision, 2026-12-04 (review of the fixes, finding 4): the person is told their captures are waiting.
  it('after an expiry, the sign-in screen says how many captures are waiting and that they go only to their owner', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    heldCaptures.mockResolvedValue({ count: 2, endingSoon: 0, nextRemovalAt: 1 });
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN'); });
    await render(<App />);
    expect((await screen.findByTestId('held'))).toBeTruthy();
    expect(screen.getByText(/2 captures saved offline are waiting on this phone\. They will be sent when the person who saved them signs in again, and never to another account\./)).toBeTruthy();
    expect(screen.queryByTestId('held-soon')).toBeNull(); // none within 2 days of removal
  });
  // Owner decisions, 2026-12-04: a warning in the last 2 of the 30 days, and Discard with a confirm step.
  it('warns when any waiting capture will be removed within 2 days', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    heldCaptures.mockResolvedValue({ count: 3, endingSoon: 1, nextRemovalAt: 1 });
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN'); });
    await render(<App />);
    expect(await screen.findByText('1 of them will be removed within 2 days unless that person signs in. Captures wait at most 30 days.')).toBeTruthy();
  });
  it('Discard asks first: Keep changes nothing; confirming discards them and the notice goes', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    heldCaptures.mockResolvedValue({ count: 2, endingSoon: 0, nextRemovalAt: 1 }); discardHeldCaptures.mockResolvedValue(2);
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN'); });
    await render(<App />);
    await fireEvent.press(await screen.findByTestId('held-discard'));
    expect(screen.getByText('Discard these 2 captures? They will never be sent, and this cannot be undone.')).toBeTruthy();
    expect(discardHeldCaptures).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('held-keep'));
    expect(screen.queryByTestId('held-discard-confirm')).toBeNull(); expect(discardHeldCaptures).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('held-discard'));
    heldCaptures.mockResolvedValue({ count: 0, endingSoon: 0, nextRemovalAt: null });
    await fireEvent.press(screen.getByTestId('held-discard-confirm'));
    await waitFor(() => expect(discardHeldCaptures).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('2 captures discarded')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('held')).toBeNull());
  });
  it('with nothing waiting, the sign-in screen says nothing about it', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    api.mockImplementationOnce(async () => { throw new ApiError(401, 'SIGN_IN'); });
    await render(<App />);
    await waitFor(() => expect(heldCaptures).toHaveBeenCalled());
    expect(screen.queryByTestId('held')).toBeNull();
  });
  it('mid-use: any action answered with 401 does the full wipe and returns to sign-in', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    await render(<App />);
    await waitFor(() => expect(setOwner).toHaveBeenCalledWith(7));
    api.mockImplementation(async (_m: string, path: string) => { if (path === '/v1/privacy') throw new ApiError(401, 'SIGN_IN'); return path === '/v1/me' ? mockMe : {}; });
    await fireEvent.press(await screen.findByTestId('ghost'));
    await waitFor(() => expect(endSession).toHaveBeenCalledWith('EXPIRED'));
  });
});

describe('sheets that must be answered still have a Close, and closing has a stated meaning (Wave 2C, D03-16)', () => {
  it('closing updated terms signs out; nothing is accepted', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null); mockMe.needsTerms = true;
    await render(<App />);
    expect(await screen.findByText('Updated guidelines and terms')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close'));
    await waitFor(() => expect(endSession).toHaveBeenCalledWith('SIGN_OUT'));
    expect(api).not.toHaveBeenCalledWith('POST', '/v1/terms', expect.anything());
  });
  it('closing the consent sheet records Essential only, and says so on the sheet', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null); mockMe.needsChoice = true;
    await render(<App />);
    expect(await screen.findByText(/Closing this keeps Essential only\./)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close'));
    await waitFor(() => expect(api).toHaveBeenCalledWith('PUT', '/v1/privacy', { taste: false, ads: false, partner: false, sensitive: false }));
  });
  it('a page that fails to load says so, with Try again, instead of an endless Loading (D03-16)', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    api.mockImplementation(async (_m: string, path: string) => { if (path === '/v1/feed') throw new ApiError(503, 'UNAVAILABLE'); return path === '/v1/me' ? mockMe : path === '/v1/drafts' ? { open: false, posted: false, drafts: [] } : {}; });
    await render(<App />);
    await fireEvent.press(await screen.findByRole('tab', { name: 'Friends' }));
    expect(await screen.findByText('Friends did not load')).toBeTruthy();
    expect(screen.getByTestId('retry')).toBeTruthy();
  });
  it('a denied notification permission says why beside the switch, with a way to Settings (D03-16)', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    setReminder.mockResolvedValueOnce('DENIED');
    api.mockImplementation(async (m: string, path: string) => (path === '/v1/circle' ? { people: [] } : path === '/v1/safety' ? { blocked: [], muted: [] } : apiDefault(m, path)));
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await render(<App />);
    await fireEvent.press(await screen.findByRole('tab', { name: 'You' }));
    await fireEvent(await screen.findByTestId('sw-remind'), 'valueChange', true);
    expect(await screen.findByText(/Notifications are off for Echo on this phone/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-settings'));
    expect(settings).toHaveBeenCalledTimes(1);
  });
  it('the tab bar names every tab, and the Ghost Mode control is there', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    await render(<App />);
    await screen.findByTestId('tabbar');
    for (const l of ['Tonight', 'Friends', 'Log', 'You']) expect(screen.getByRole('tab', { name: l })).toBeTruthy();
    expect(screen.getByLabelText('Ghost, tap to pause recording')).toBeTruthy();
  });
});

/* Local demo mode (Wave 5A): every screen the demo server fills says "Demo data", and the switch moves the clock. */
describe('demo data label', () => {
  it('is absent on a normal server, on tabs and sheets', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    const empty: Record<string, unknown> = { '/v1/log': { items: [] }, '/v1/circle': { people: [] }, '/v1/safety': { blocked: [], muted: [] } };
    api.mockImplementation(async (m: string, path: string) => (path.startsWith('/v1/feed') ? { items: [], nextCursor: null } : empty[path] ?? apiDefault(m, path)));
    await render(<App />);
    await screen.findByTestId('tabbar');
    expect(screen.queryByText('Demo data')).toBeNull();
    await fireEvent.press(await screen.findByTestId('n-you'));
    await fireEvent.press(await screen.findByTestId('delete-account'));
    expect(screen.getByText('Delete your account?')).toBeTruthy();
    expect(screen.queryByTestId('sheet-demo')).toBeNull();
  });
  it('shows on every tab and every sheet of a demo server, and the switch moves the demo clock', async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValue(null);
    const empty: Record<string, unknown> = { '/v1/log': { items: [] }, '/v1/circle': { people: [] }, '/v1/safety': { blocked: [], muted: [] } };
    api.mockImplementation(async (m: string, path: string, b?: unknown) => (path === '/v1/me' ? { ...mockMe, demo: { at: 'at' } } : path === '/v1/demo/clock' ? b
      : path.startsWith('/v1/feed') ? { items: [], nextCursor: null } : empty[path] ?? apiDefault(m, path)));
    await render(<App />);
    for (const tab of ['tonight', 'friends', 'log', 'you']) {
      await fireEvent.press(await screen.findByTestId(`n-${tab}`));
      expect(screen.getByText('Demo data')).toBeTruthy();
    }
    // A sheet covers the bar with its scrim, so the sheet says it too (L7).
    await fireEvent.press(await screen.findByTestId('n-you'));
    await fireEvent.press(await screen.findByTestId('delete-account'));
    expect(screen.getByText('Delete your account?')).toBeTruthy();
    expect(screen.getByTestId('sheet-demo').props.children).toBe('Demo data');
    expect(screen.getByTestId('demo-at').props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId('demo-before'));
    await waitFor(() => expect(api).toHaveBeenCalledWith('PUT', '/v1/demo/clock', { at: 'before' }));
    await waitFor(() => expect(screen.getByTestId('demo-before').props.accessibilityState).toMatchObject({ checked: true }));
  });
});
