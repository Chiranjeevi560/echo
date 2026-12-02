import { CARD, hex } from '@echo/shared/tokens';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
