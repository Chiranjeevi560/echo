import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, Appearance, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { store } from './api';

/* Appearance (owner, Wave 2C): System follows the phone; Light and Dark override it. The choice is kept on this phone
   only (it is not personal data and is never sent), and it survives sign-out. */
export type Look = 'system' | 'light' | 'dark';
export const LOOKS: readonly (readonly [Look, string])[] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
const KEY = 'echo-appearance';
const LookCtx = createContext<{ look: Look; setLook: (l: Look) => void }>({ look: 'system', setLook: () => undefined });
export const useLook = () => useContext(LookCtx);
export const isLook = (v: unknown): v is Look => v === 'system' || v === 'light' || v === 'dark';

// Native alerts, the keyboard and the status bar follow too, where the platform allows it.
function applyLook(l: Look, set: (l: Look) => void) { set(l); if (Platform.OS !== 'web') Appearance.setColorScheme?.(l === 'system' ? 'unspecified' : l); }
export function LookProvider({ children }: { children: ReactNode }) {
  const [look, set] = useState<Look>('system');
  useEffect(() => { void store.get(KEY).then((v) => { if (isLook(v)) applyLook(v, set); }).catch(() => undefined); }, []);
  const apply = (l: Look) => applyLook(l, set);
  const setLook = (l: Look) => { apply(l); void store.set(KEY, l).catch(() => undefined); };
  return <LookCtx.Provider value={{ look, setLook }}>{children}</LookCtx.Provider>;
}

/* System accessibility settings, read once when the app starts and kept current by the system's events, so a sheet or
   a pulse that appears later already knows them (a per-view read would animate before the answer came). */
type Flag = 'reduceMotion' | 'reduceTransparency' | 'moreContrast';
const flags: Record<Flag, boolean> = { reduceMotion: false, reduceTransparency: false, moreContrast: false };
const subs = new Set<() => void>();
const setFlag = (k: Flag) => (v: boolean) => { flags[k] = v; for (const f of subs) f(); };
/* A platform may lack a reader (react-native-web has no Reduce Transparency or darker colors): the flag is then false,
   and the app still starts. */
const ask = (read: (() => Promise<boolean>) | undefined): Promise<boolean> => {
  try { return typeof read === 'function' ? read().then((v) => v === true, () => false) : Promise.resolve(false); } catch { return Promise.resolve(false); }
};
export function readSystemFlags(): Promise<void> {
  const A = AccessibilityInfo as Partial<typeof AccessibilityInfo>;
  const ios = Platform.OS === 'ios';
  return Promise.all([
    ask(A.isReduceMotionEnabled?.bind(A)).then(setFlag('reduceMotion')),
    ask(A.isReduceTransparencyEnabled?.bind(A)).then(setFlag('reduceTransparency')),
    ask(ios ? A.isDarkerSystemColorsEnabled?.bind(A) : undefined).then(setFlag('moreContrast')),
  ]).then(() => undefined);
}
void readSystemFlags();
for (const [ev, k] of [['reduceMotionChanged', 'reduceMotion'], ['reduceTransparencyChanged', 'reduceTransparency'], ['darkerSystemColorsChanged', 'moreContrast']] as const) {
  try { AccessibilityInfo.addEventListener?.(ev, setFlag(k)); } catch { /* not on this platform */ }
}
const useFlag = (k: Flag): boolean => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => flags[k]);
/** True while the person asked the system for less motion: springs become fades and nothing pulses. */
export const useReducedMotion = (): boolean => useFlag('reduceMotion');

/* iOS Liquid Glass, used only on the floating controls: the tab bar and the Ghost Mode button (owner, Wave 2C). It
   falls back to a solid surface when Reduce Transparency or Increase Contrast is on, before iOS 26, and on Android and
   the web, where there is no system glass. */
export function Glass({ children, style, solid, testID }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; solid: string; testID?: string }) {
  const lessGlass = useFlag('reduceTransparency'), contrast = useFlag('moreContrast');
  const glass = glassKind({ os: Platform.OS, available: isLiquidGlassAvailable(), lessGlass, contrast }) === 'glass';
  if (glass) return <GlassView testID={testID} glassEffectStyle="regular" isInteractive style={style}>{children}</GlassView>;
  return <View testID={testID} style={[StyleSheet.flatten(style), { backgroundColor: solid }, contrast && { borderWidth: 1.5 }]}>{children}</View>;
}
export const glassKind = (opts: { os: string; available: boolean; lessGlass: boolean; contrast: boolean }): 'glass' | 'solid' =>
  opts.os === 'ios' && opts.available && !opts.lessGlass && !opts.contrast ? 'glass' : 'solid';

/* The prototype's tab icons (prototype/echo.html, P), drawn with plain views: no SVG library is needed for four
   shapes. 22 points, the stroke in the label's color. */
/** `size` scales the 22-point drawing, so the header's Ghost control can use the prototype's 18. */
export function TabIcon({ name, color, size = 22 }: { name: string; color: string; size?: number }) {
  if (size !== 22) return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><View style={{ transform: [{ scale: size / 22 }] }}><TabIcon name={name} color={color} /></View></View>;
  const ring = (d: number, extra: ViewStyle = {}) => <View style={[{ position: 'absolute', width: d, height: d, borderRadius: d / 2, borderWidth: 2, borderColor: color }, extra]} />;
  const line = (w: number, top: number) => <View style={{ position: 'absolute', left: 3, top, width: w, height: 2, borderRadius: 1, backgroundColor: color }} />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      {name === 'tonight' && <>{ring(20)}{ring(6)}</>}
      {name === 'friends' && <>{ring(13, { left: 2 })}{ring(13, { right: 2 })}</>}
      {name === 'log' && <>{line(16, 4)}{line(16, 10)}{line(10, 16)}</>}
      {name === 'you' && <>{ring(9, { top: 2 })}<View style={{ position: 'absolute', bottom: 1, width: 17, height: 8, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} /></>}
      {name === 'ghost' && <View style={{ width: 14, height: 16, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderWidth: 2, borderBottomWidth: 0, borderColor: color, flexDirection: 'row', justifyContent: 'center', gap: 3, paddingTop: 4 }}>
        <View style={{ width: 2, height: 2, backgroundColor: color }} /><View style={{ width: 2, height: 2, backgroundColor: color }} /></View>}
    </View>
  );
}
