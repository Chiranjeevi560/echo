import { CARD, hex, SOURCES } from '@echo/shared/tokens';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DevSignIn } from '../src/DevSignIn';
import { RecoverySignIn } from '../src/Recovery';
import { ReportSheet, type Ctx } from '../src/screens';
import { DOMAIN } from '../src/theme';
import { Btn, Card, ToastHost } from '../src/ui';

// The swipe deck needs Reanimated's native engine, which Jest cannot load; it is covered by the flow tests.
jest.mock('../src/SwipeCard', () => ({ SwipeCard: () => null }));
jest.mock('../src/api', () => ({ api: jest.fn().mockResolvedValue({}), track: jest.fn(), explain: () => 'x' }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { api } = require('../src/api') as { api: jest.Mock };
const wrap = (ui: React.ReactElement) => render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ToastHost>{ui}</ToastHost></SafeAreaProvider>);

describe('Card', () => {
  const c = { title: 'Husn', domain: 'MUSIC', proof: 'VERIFIED', explanation: { count: 7, usual: 1, unit: 'plays' }, take: 'on loop' };
  it('reads as one sentence to screen readers', async () => {
    await render(<Card c={c} />);
    expect(screen.getByLabelText('Husn. 7 plays today. Captured automatically. Take: on loop')).toBeTruthy();
  });
  it('uses the shared OKLCH token for its color', async () => {
    await render(<Card c={c} />);
    const bg = StyleSheet.flatten(screen.getByLabelText(/^Husn\./).props.style).backgroundColor;
    expect(bg).toBe(hex(CARD.MUSIC!)); expect(DOMAIN.MUSIC).toBe(hex(CARD.MUSIC!));
  });
  it('says when a card was logged by hand', async () => {
    await render(<Card c={{ ...c, proof: 'LOGGED', take: null }} />);
    expect(screen.getByLabelText('Husn. 7 plays today. Logged by hand.')).toBeTruthy();
  });
  it("takes its source app's colours and names the app, on the ring theme only", async () => {
    await render(<Card c={{ ...c, source: 'spotify' }} />);
    const card = screen.getByLabelText('Spotify. Husn. 7 plays today. Captured automatically. Take: on loop');
    expect(StyleSheet.flatten(card.props.style).backgroundColor).toBe(SOURCES.spotify!.solid);
    expect(screen.getByTestId('card-source')).toBeTruthy();
    await render(<Card c={{ ...c, source: 'spotify' }} theme="stub" />);
    expect(screen.queryByTestId('card-source')).toBeNull();
    await render(<Card c={{ ...c, source: 'steam' }} />);
    expect(StyleSheet.flatten(screen.getByLabelText(/^Husn\./).props.style).backgroundColor).toBe(hex(CARD.MUSIC!));
  });
});
describe('Btn', () => {
  it('is at least 48 points tall and reports disabled', async () => {
    const onPress = jest.fn();
    await render(<Btn label="Post" onPress={onPress} disabled />);
    const b = screen.getByRole('button', { name: 'Post' });
    expect(StyleSheet.flatten(b.props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(b.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(b); expect(onPress).not.toHaveBeenCalled();
  });
});
describe('ReportSheet', () => {
  const ctx = { run: async (fn: () => Promise<unknown>) => { await fn(); } } as unknown as Ctx;
  it('cannot be sent until a reason is chosen, then sends it', async () => {
    const onClose = jest.fn();
    await wrap(<ReportSheet target={{ kind: 'CARD', id: 9, what: "dev's card" }} ctx={ctx} onClose={onClose} />);
    expect(screen.getByTestId('send-report').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Harassment or bullying' }));
    await fireEvent.press(screen.getByTestId('send-report'));
    await screen.findByText('Thanks. Our team will review it.');
    expect(api).toHaveBeenCalledWith('POST', '/v1/reports', { kind: 'CARD', id: 9, reason: 'HARASSMENT', note: '' });
    expect(onClose).toHaveBeenCalled();
  });
  it('renders nothing without a target', async () => {
    await wrap(<ReportSheet target={null} ctx={ctx} onClose={() => undefined} />);
    expect(screen.queryByText(/Report/)).toBeNull();
  });
});

describe('Sheets can always be left', () => {
  const run = async (fn: () => Promise<unknown>) => { await fn(); };
  it('the recovery sheet closes with Cancel', async () => {
    await wrap(<RecoverySignIn onDone={async () => undefined} run={run} />);
    await fireEvent.press(screen.getByTestId('recover'));
    expect(screen.getByTestId('recover-go')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('recover-go')).toBeNull();
  });
  it('the recovery sheet closes by tapping the dimmed area', async () => {
    await wrap(<RecoverySignIn onDone={async () => undefined} run={run} />);
    await fireEvent.press(screen.getByTestId('recover'));
    await fireEvent.press(screen.getByTestId('sheet-scrim', { includeHiddenElements: true }));
    expect(screen.queryByTestId('recover-go')).toBeNull();
  });
});

describe('Sign-up says what is wrong while you type', () => {
  const run = async (fn: () => Promise<unknown>) => { await fn(); };
  const ready = async () => { await fireEvent(screen.getByLabelText('I am 18 or older'), 'valueChange', true); await fireEvent(screen.getByLabelText('I agree to the community guidelines and terms'), 'valueChange', true); };
  it('never rewrites what you type: capitals get a message with the handle to use; a bad character is named; "too short" waits until you leave', async () => {
    await wrap(<DevSignIn onDone={async () => undefined} run={run} />); await ready();
    const field = screen.getByTestId('handle');
    expect(screen.getByText('3 to 20 characters: lowercase letters, numbers and underscores.')).toBeTruthy();
    await fireEvent.changeText(field, 'Chiru_18');
    expect(field.props.value).toBe('Chiru_18');
    expect(screen.getByText('Use lowercase letters: chiru_18')).toBeTruthy();
    expect(screen.getByTestId('create').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(field, 'chiru_18');
    expect(screen.getByTestId('create').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.changeText(field, 'chiru 18');
    expect(screen.getByText('Spaces cannot be used. Try an underscore instead.')).toBeTruthy();
    expect(screen.getByTestId('create').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(field, 'ch');
    expect(screen.queryByText(/at least 3/)).toBeNull();
    await fireEvent(field, 'blur');
    expect(screen.getByText('Use at least 3 characters. You have 2.')).toBeTruthy();
  });
  it('shows a taken handle under the field, and clears it when you edit', async () => {
    api.mockRejectedValueOnce(new Error('HANDLE_TAKEN'));
    await wrap(<DevSignIn onDone={async () => undefined} run={run} />); await ready();
    await fireEvent.changeText(screen.getByTestId('handle'), 'chiru_18');
    await fireEvent.press(screen.getByTestId('create'));
    expect(await screen.findByText('That handle is taken. Pick another.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('handle'), 'chiru_19');
    expect(screen.queryByText('That handle is taken. Pick another.')).toBeNull();
  });
});
