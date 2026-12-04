/* Wave 2C on the phone: every sheet closes, appearance, glass only where allowed, motion that respects the system
   setting, designed screen states and the tab icons (D03-16, D02-17, D02-21). */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Glass, glassKind, isLook, LookProvider, readSystemFlags, TabIcon, useLook } from '../src/look';
import { Pending } from '../src/screens';
import { useTheme } from '../src/theme';
import { Rings, Sheet, ToastHost, useTabSpace } from '../src/ui';
import { DARK, LIGHT, palette } from '@echo/shared/tokens';

jest.mock('../src/SwipeCard', () => ({ SwipeCard: () => null }));
jest.mock('expo-glass-effect', () => {
  const { View: V } = jest.requireActual('react-native');
  return { isLiquidGlassAvailable: jest.fn(() => false), GlassView: (p: object) => <V {...p} testID="glass-view" /> };
});
const mockMem = new Map<string, string>();
jest.mock('../src/api', () => {
  class ApiError extends Error { status: number; constructor(status: number, code: string) { super(code); this.status = status; } }
  return { api: jest.fn(), track: jest.fn(), explain: (e: Error) => `Explained: ${e.message}`, ApiError,
    store: { get: jest.fn(async (k: string) => mockMem.get(k) ?? null), set: jest.fn(async (k: string, v: string) => { mockMem.set(k, v); }) } };
});
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ApiError } = require('../src/api') as { ApiError: new (s: number, c: string) => Error };
const insets = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (ui: React.ReactElement) => render(<SafeAreaProvider initialMetrics={insets}><LookProvider><ToastHost>{ui}</ToastHost></LookProvider></SafeAreaProvider>);
beforeEach(() => { mockMem.clear(); });
afterEach(cleanup); // a sheet left mounted is modal and would hide the next test's tree

describe('every sheet has a visible Close (D03-16)', () => {
  it('Close, the system back gesture and the dimmed area all call onClose', async () => {
    const onClose = jest.fn();
    await wrap(<Sheet title="Anything" visible onClose={onClose}><Text>body</Text></Sheet>);
    await fireEvent.press(screen.getByLabelText('Close'));
    await fireEvent(screen.getByTestId('sheet-modal', { includeHiddenElements: true }), 'requestClose'); // Android back
    await fireEvent.press(screen.getByTestId('sheet-scrim', { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
  it('a sheet whose closing means something (terms, consent, codes) ignores a stray tap on the dimmed area, never Close', async () => {
    const onClose = jest.fn();
    await wrap(<Sheet title="Your data, your choice" visible scrimCloses={false} onClose={onClose}><Text>body</Text></Sheet>);
    await fireEvent.press(screen.getByTestId('sheet-scrim', { includeHiddenElements: true }));
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('Close is a full-size target', async () => {
    await wrap(<Sheet title="T" visible onClose={() => undefined}><Text>x</Text></Sheet>);
    const st = StyleSheet.flatten(screen.getByTestId('sheet-close').props.style);
    expect([st.width >= 44, st.height >= 44]).toEqual([true, true]);
  });
});

describe('appearance: System, Light or Dark, kept on the phone', () => {
  function Probe() { const t = useTheme(), { look, setLook } = useLook(); return <Text testID="probe" onPress={() => setLook('dark')}>{`${look} ${t.bg}`}</Text>; }
  it('starts on System, follows a choice at once, and stores it under its own key', async () => {
    await wrap(<Probe />);
    expect(screen.getByTestId('probe').props.children).toBe(`system ${palette(LIGHT).bg}`);
    await fireEvent.press(screen.getByTestId('probe'));
    expect(screen.getByTestId('probe').props.children).toBe(`dark ${palette(DARK).bg}`);
    expect(mockMem.get('echo-appearance')).toBe('dark');
  });
  it('a stored choice is applied when the app opens; anything else stored is ignored', async () => {
    mockMem.set('echo-appearance', 'dark');
    await wrap(<Probe />);
    expect(screen.getByTestId('probe').props.children).toBe(`dark ${palette(DARK).bg}`);
    expect([isLook('light'), isLook('system'), isLook('sepia'), isLook(null)]).toEqual([true, true, false, false]);
  });
});

describe('glass only on the floating controls, solid when the system asks', () => {
  it('is glass only on iOS with Liquid Glass and neither Reduce Transparency nor Increase Contrast', () => {
    const base = { os: 'ios', available: true, lessGlass: false, contrast: false };
    expect(glassKind(base)).toBe('glass');
    expect(glassKind({ ...base, lessGlass: true })).toBe('solid');
    expect(glassKind({ ...base, contrast: true })).toBe('solid');
    expect(glassKind({ ...base, available: false })).toBe('solid');
    expect(glassKind({ ...base, os: 'android' })).toBe('solid');
  });
  it('renders system glass only when allowed, and a plain view in the solid color otherwise', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const g = require('expo-glass-effect') as { isLiquidGlassAvailable: jest.Mock };
    const one = async () => { await wrap(<Glass testID="g" solid="#123456"><Text>x</Text></Glass>); const found = screen.queryByTestId('glass-view') ? 'glass' : StyleSheet.flatten(screen.getByTestId('g').props.style).backgroundColor; await cleanup(); return found; };
    g.isLiquidGlassAvailable.mockReturnValue(false); expect(await one()).toBe('#123456');
    g.isLiquidGlassAvailable.mockReturnValue(true); expect(await one()).toBe('glass'); // Jest runs as iOS
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(true);
    await act(readSystemFlags); expect(await one()).toBe('#123456');
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'isDarkerSystemColorsEnabled').mockResolvedValue(true);
    await act(readSystemFlags); expect(await one()).toBe('#123456');
    jest.spyOn(AccessibilityInfo, 'isDarkerSystemColorsEnabled').mockResolvedValue(false);
    await act(readSystemFlags); g.isLiquidGlassAvailable.mockReturnValue(false);
  });
});

describe('a platform without some accessibility readers (react-native-web)', () => {
  it('still starts: a missing or throwing reader counts as off', async () => {
    const A = AccessibilityInfo as unknown as Record<string, unknown>;
    const saved = { t: A.isReduceTransparencyEnabled, d: A.isDarkerSystemColorsEnabled };
    try {
      A.isReduceTransparencyEnabled = undefined;
      A.isDarkerSystemColorsEnabled = () => { throw new Error('not here'); };
      await act(readSystemFlags); // does not throw
      await wrap(<Glass testID="g" solid="#123456"><Text>x</Text></Glass>);
      expect(StyleSheet.flatten(screen.getByTestId('g').props.style).backgroundColor).toBe('#123456');
    } finally { A.isReduceTransparencyEnabled = saved.t; A.isDarkerSystemColorsEnabled = saved.d; }
  });
});

describe('motion respects Reduce Motion', () => {
  it('the ring pulse plays on a fresh card and never with Reduce Motion on; sheets fade instead of rising', async () => {
    await wrap(<Rings n={7} pulse />);
    expect(screen.getByTestId('pulse')).toBeTruthy();
    await cleanup();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await act(readSystemFlags);
    await wrap(<Rings n={7} pulse />);
    expect(screen.queryByTestId('pulse')).toBeNull();
    await cleanup();
    await wrap(<Sheet title="T" visible onClose={() => undefined}><View /></Sheet>);
    expect(StyleSheet.flatten(screen.getByTestId('sheet', { includeHiddenElements: true }).props.style).transform).toBeUndefined(); // no rise, only a fade
    await cleanup();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await act(readSystemFlags);
    await wrap(<Sheet title="T" visible onClose={() => undefined}><View /></Sheet>);
    expect(StyleSheet.flatten(screen.getByTestId('sheet', { includeHiddenElements: true }).props.style).transform).toBeDefined();
    await wrap(<Rings n={7} />);
    expect(screen.queryByTestId('pulse')).toBeNull();
  });
});

describe('designed states (D03-16)', () => {
  it('loading, then an offline page or an error page, each with Try again', async () => {
    const retry = jest.fn().mockResolvedValue(undefined);
    await wrap(<Pending failed={null} what="Friends" retry={retry} />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    await cleanup(); await wrap(<Pending failed={new ApiError(0, 'OFFLINE')} what="Friends" retry={retry} />);
    expect(screen.getByText('You are offline')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('retry'));
    expect(retry).toHaveBeenCalledTimes(1);
    await cleanup(); await wrap(<Pending failed={new ApiError(503, 'UNAVAILABLE')} what="Friends" retry={retry} />);
    expect(screen.getByText('Friends did not load')).toBeTruthy();
    expect(screen.getByText('Explained: UNAVAILABLE')).toBeTruthy();
  });
});

describe('the floating tab bar never covers the end of a page', () => {
  it('every screen keeps the bar height plus the home indicator free at the bottom', async () => {
    function Space() { return <Text testID="space">{String(useTabSpace())}</Text>; }
    await render(<SafeAreaProvider initialMetrics={{ ...insets, insets: { ...insets.insets, bottom: 34 } }}><Space /></SafeAreaProvider>);
    expect(screen.getByTestId('space').props.children).toBe('122');
  });
});

describe('tab icons from the prototype', () => {
  it('draws every tab icon and the ghost in the given color, hidden from screen readers', async () => {
    for (const n of ['tonight', 'friends', 'log', 'you', 'ghost']) {
      await render(<TabIcon name={n} color="#abcdef" />);
      expect([n, JSON.stringify(screen.toJSON()).includes('#abcdef')]).toEqual([n, true]);
      expect(screen.toJSON()).toMatchObject({ props: { importantForAccessibility: 'no-hide-descendants', accessible: false } });
      await cleanup();
    }
  });
});
