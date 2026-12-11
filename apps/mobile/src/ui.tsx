import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEMO_LABEL } from '@echo/shared/contracts';
import { SOURCES, type SourceLook } from '@echo/shared/tokens';
import { useReducedMotion } from './look';
import { DOMAIN, INK, useTheme } from './theme';

export interface Explain { count: number; usual: number; unit: string }
export interface CardData { title: string; domain: string; proof: string; explanation: Explain; take?: string | null; source?: string | null }

export function T({ children, kind = 'body', muted, style, testID, live }: { children: ReactNode; kind?: 'h1' | 'h2' | 'body' | 'small' | 'bold'; muted?: boolean; style?: object; testID?: string; live?: boolean }) {
  const t = useTheme();
  return <Text testID={testID} accessibilityLiveRegion={live ? 'polite' : undefined} accessibilityRole={kind === 'h1' || kind === 'h2' ? 'header' : 'text'} style={[s[kind], { color: muted ? t.muted : t.fg }, style]}>{children}</Text>;
}
export function Btn({ label, onPress, quiet, danger, small, disabled, a11y, testID }: { label: string; onPress: () => void; quiet?: boolean; danger?: boolean; small?: boolean; disabled?: boolean; a11y?: string; testID?: string }) {
  const t = useTheme();
  const bg = danger ? t.danger : quiet ? 'transparent' : t.action, fg = danger ? '#fff' : quiet ? t.fg : t.on;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, small && s.btnSm, { backgroundColor: bg, borderColor: quiet ? t.line : bg, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}
/* A labelled text field. `hint` sits under it; `error` replaces the hint in red, is announced by screen readers,
   and turns the border red, so people see what is wrong while they type rather than after a failed try. */
export function Field({ label, hint, error, ...p }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const t = useTheme();
  const note = error ?? hint;
  return (
    <View style={{ gap: 6 }}>
      <T kind="bold">{label}</T>
      <TextInput accessibilityLabel={label} accessibilityHint={note ?? undefined} aria-invalid={Boolean(error)} placeholderTextColor={t.muted} autoCorrect={false} {...p}
        style={[s.field, { borderColor: error ? t.alert : t.muted, borderWidth: error ? 2 : 1.5, color: t.fg, backgroundColor: t.bg }]} />
      {note ? <Text accessibilityLiveRegion={error ? 'polite' : 'none'} role={error ? 'alert' : undefined}
        style={[s.small, { color: error ? t.alert : t.muted, fontWeight: error ? '600' : '400' }]}>{note}</Text> : null}
    </View>
  );
}
export function Toggle({ label, text, value, onChange, disabled, testID }: { label: string; text: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <View style={[s.row, { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line }]}>
      <View style={{ flex: 1, gap: 2 }}><T kind="bold">{label}</T><T kind="small" muted>{text}</T></View>
      <Switch testID={testID} accessibilityLabel={label} accessibilityHint={text} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: t.focus, false: t.muted }} />
    </View>
  );
}
export function Panel({ children, style, testID }: { children: ReactNode; style?: ViewStyle; testID?: string }) {
  const t = useTheme();
  return <View testID={testID} style={[s.panel, { backgroundColor: t.surface }, style]}>{children}</View>;
}
/** Room under the last item for the floating tab bar, so nothing ends up behind its glass. */
export const useTabSpace = () => 88 + useSafeAreaInsets().bottom;
export function Screen({ children, onScroll }: { children: ReactNode; onScroll?: (pct: number) => void }) {
  const space = useTabSpace();
  return (
    <ScrollView contentContainerStyle={[s.screen, { paddingBottom: space }]} keyboardShouldPersistTaps="handled" scrollEventThrottle={250}
      onScroll={onScroll && ((e) => { const n = e.nativeEvent; onScroll(Math.min(100, Math.round(100 * (n.contentOffset.y + n.layoutMeasurement.height) / Math.max(1, n.contentSize.height)))); })}>
      {children}
    </ScrollView>
  );
}
/* A bottom sheet. Every sheet has a visible Close at the top right, and Close, the system back gesture and (when
   `scrimCloses`) a tap on the dimmed area all call onClose, which says what closing means for this sheet (D03-16).
   It rises on a spring (the deck's: period 0.36 s, damping 0.78), or fades when the person asked for less motion.
   On close the screen reader returns to the page behind. */
export const SPRING = { stiffness: (2 * Math.PI / 0.36) ** 2, damping: 2 * 0.78 * (2 * Math.PI / 0.36), mass: 1 };
/* Local demo server only: true while /v1/me says demo, so every sheet says "Demo data" in its header too, not only the
   bar the sheet's scrim covers (review of Wave 5A slices 1-3, L7). */
export const DemoCtx = createContext(false);
export function Sheet({ title, visible, onClose, children, scrimCloses = true }: { title: string; visible: boolean; onClose: () => void; children: ReactNode; scrimCloses?: boolean }) {
  const t = useTheme(), inset = useSafeAreaInsets(), reduced = useReducedMotion(), demo = useContext(DemoCtx);
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) { rise.setValue(0); return; }
    const a = reduced ? Animated.timing(rise, { toValue: 1, duration: 150, useNativeDriver: true }) : Animated.spring(rise, { toValue: 1, ...SPRING, useNativeDriver: true });
    a.start(); return () => a.stop();
  }, [visible, reduced, rise]);
  const motion = reduced ? { opacity: rise } : { opacity: rise.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }] };
  return (
    <Modal testID="sheet-modal" visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.scrim, { backgroundColor: t.scrim }]}>
        <Pressable testID="sheet-scrim" accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={scrimCloses ? onClose : undefined} />
        <Animated.View testID="sheet" accessibilityViewIsModal role="dialog" aria-modal aria-label={title} style={[s.sheet, { backgroundColor: t.bg, paddingBottom: 20 + inset.bottom }, motion]}>
          <ScrollView contentContainerStyle={{ gap: 16 }} keyboardShouldPersistTaps="handled">
            {demo && <Text testID="sheet-demo" style={s.demo}>{DEMO_LABEL}</Text>}
            <T kind="h2" style={{ paddingRight: 48 }}>{title}</T>
            {children}
          </ScrollView>
          <Pressable testID="sheet-close" accessibilityRole="button" accessibilityLabel="Close" hitSlop={4} onPress={onClose}
            style={({ pressed }) => [s.close, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
            <View style={[s.xa, { backgroundColor: t.fg }]} /><View style={[s.xb, { backgroundColor: t.fg }]} />
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

/* Card art: one ring per repeat, up to twelve. */
/* The rings sit where the prototype's do on the draft card: its art is a 350 by 380 box, right-aligned and centred
   vertically, with the centre at (300, 150), which lands at (300, 148) on a 350 by 376 card.
   The ring pulse (blueprint: a soft success pulse on publishing or joining a collision): the rings breathe out once.
   Nothing moves when the person asked for less motion. */
/* Where ring sets sit. A card's rings sit as the prototype's art does (viewBox 350x380, "xMaxYMid slice"): 50 from the
   right edge and 40 above the middle, so they stay put whatever the card's height. A collision's sets sit as its art
   does (viewBox 350x340, "xMidYMid slice"), measured from the card's center. Rings keep their size. */
export type RingsAt = { dx: number; dy: number; from: 'right' | 'center' };
const CARD_RINGS: RingsAt = { dx: -50, dy: -40, from: 'right' };
export const COLLIDE_AT: readonly RingsAt[] = [[90, 130], [260, 130], [175, 60], [175, 210]].map(([x, y]) => ({ dx: x! - 175, dy: y! - 170, from: 'center' as const }));
export function Rings({ n, color = INK, at = CARD_RINGS, max = 12, pulse = false, collision = false, mark }: { n: number; color?: string; at?: RingsAt; max?: number; pulse?: boolean; collision?: boolean; mark?: SourceLook }) {
  const k = collision ? 7 : Math.max(1, Math.min(n, max)), step = collision ? 22 : k > 8 ? 21 : 28, reduced = useReducedMotion(), play = pulse && !reduced, [grow] = useState(() => new Animated.Value(pulse ? 0 : 1));
  useEffect(() => {
    if (!play) { grow.setValue(1); return; }
    const a = Animated.spring(grow, { toValue: 1, ...SPRING, useNativeDriver: true }); a.start(); return () => a.stop();
  }, [play, grow]);
  return (
    <Animated.View testID={play ? 'pulse' : undefined} pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: grow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }] }]}>
      {Array.from({ length: k }, (_, i) => {
        // The prototype's rings are SVG strokes centred on the radius; a border is drawn inside its box, so the box
        // grows by half the stroke to put the ring in the same place. An odd stroke sits on a half-pixel radius so
        // both its edges fall on whole pixels (pixel alignment, Apple HIG), as the prototype draws it.
        const w = collision ? 5 : k > 8 ? 7 : 10, r = (i + 1) * step + (w % 2) / 2 + w / 2;
        const opacity = collision ? 1 - (i + 1) * 0.1 : 0.5 - 0.3 * (i + 1) / k;
        return <View key={i} style={{ position: 'absolute', left: at.from === 'right' ? '100%' : '50%', top: '50%', width: r * 2, height: r * 2, marginLeft: at.dx - r, marginTop: at.dy - r, borderRadius: r, borderWidth: w, borderColor: color, opacity }} />;
      })}
      {mark && (() => {
        // A source card's centre holds the app's mark, as the prototype's: a disc inside the first ring, with the app's initial.
        const r = k > 8 ? 15 : 20;
        return <View style={{ position: 'absolute', left: at.from === 'right' ? '100%' : '50%', top: '50%', width: r * 2, height: r * 2, marginLeft: at.dx - r, marginTop: at.dy - r, borderRadius: r, backgroundColor: mark.mark, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: mark.markInk, fontSize: 34, lineHeight: 34, fontWeight: '800' }}>{mark.name[0]}</Text>
        </View>;
      })()}
    </Animated.View>
  );
}
/* A ring card from a known source app (Spotify, Netflix and 13 more, the owner's designs of 2026-12-11) takes that app's
   colours and names the app above the title, as the prototype's card does; the empty line under the title is where the
   artist goes once drafts carry one (docs/design/source-cards.md). The mark is the app's initial, not its logo. A
   gradient falls back to its first colour where the platform draws no background image. */
const gradient = (bg: string): ViewStyle => (bg.startsWith('linear-gradient') ? (Platform.OS === 'web' ? { backgroundImage: bg } : { experimental_backgroundImage: bg }) as unknown as ViewStyle : {});
export function Card({ c, theme = 'rings', style, pulse, testID }: { c: CardData; theme?: string; style?: ViewStyle; pulse?: boolean; testID?: string }) {
  const color = DOMAIN[c.domain] ?? DOMAIN.LIFESTYLE!, n = c.explanation?.count ?? 1, look = theme === 'rings' && c.source ? SOURCES[c.source] : undefined;
  const bg = look ? look.solid : theme === 'stub' ? '#fbfcfa' : theme === 'type' ? INK : color, fg = look ? look.ink : theme === 'type' ? color : INK;
  const label = `${look ? `${look.name}. ` : ''}${c.title}. ${n} ${c.explanation?.unit ?? 'shares'} today. ${c.proof === 'VERIFIED' ? 'Captured automatically' : 'Logged by hand'}.${c.take ? ` Take: ${c.take}` : ''}`;
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={[s.card, { backgroundColor: bg }, look && gradient(look.bg), style]}>
      {theme === 'rings' && <Rings n={n} pulse={pulse} color={look?.ring} mark={look} />}
      <View style={[theme === 'stub' && { backgroundColor: color, margin: -20, marginBottom: 0, padding: 18 }]}>
        <Text style={[s.meta, { color: fg }]}>{c.proof === 'VERIFIED' ? 'Captured automatically' : 'Logged by hand'}</Text>
      </View>
      <View>
        <Text style={[s.stat, { color: fg, fontSize: theme === 'type' ? 96 : 64, lineHeight: theme === 'type' ? 92 : 62 }]}>{n}</Text>
        <Text style={[s.unit, { color: fg }]}>{c.explanation?.unit ?? 'shares'} today</Text>
      </View>
      <View style={theme === 'stub' ? { borderTopWidth: 2, borderStyle: 'dashed', borderColor: '#8a8f94', marginHorizontal: -20, paddingHorizontal: 20, paddingTop: 14 } : undefined}>
        {look && <View testID="card-source" style={s.src}><View style={[s.mark, { backgroundColor: look.mark }]}><Text style={[s.markText, { color: look.markInk }]}>{look.name[0]}</Text></View><Text style={[s.srcText, { color: fg }]}>{look.name}</Text></View>}
        <Text style={[s.title, { color: fg }]}>{c.title}</Text>
        {look && <View style={{ height: 24 }} />}
        {c.take ? <Text style={[s.take, { color: fg }]}>“{c.take}”</Text> : null}
      </View>
    </View>
  );
}

/* Toasts, with an optional undo. */
type ToastFn = (text: string, undo?: () => void) => void;
const ToastCtx = createContext<ToastFn>(() => undefined);
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }: { children: ReactNode }) {
  const t = useTheme(), inset = useSafeAreaInsets();
  const [msg, setMsg] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Stable across renders: screens depend on it, so a new identity would reload them every time a toast shows.
  const show = useCallback<ToastFn>((text, undo) => { clearTimeout(timer.current); setMsg(undo ? { text, undo } : { text }); timer.current = setTimeout(() => setMsg(null), undo ? 5000 : 4000); }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={[s.toast, { backgroundColor: t.action, bottom: 76 + inset.bottom }]}>
          <Text style={{ color: t.on, flex: 1 }}>{msg.text}</Text>
          {msg.undo && <Pressable accessibilityRole="button" onPress={() => { const u = msg.undo; setMsg(null); u?.(); }} style={s.undo}><Text style={{ color: t.on, fontWeight: '700', textDecorationLine: 'underline' }}>Undo</Text></Pressable>}
        </View>
      )}
    </ToastCtx.Provider>
  );
}

export const s = StyleSheet.create({
  // The demo bar's own yellow and ink, so the label reads the same on a sheet in light and dark.
  demo: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: '#f5c043', color: '#14171c', fontSize: 13, fontWeight: '700', lineHeight: 18 },
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, lineHeight: 32 },
  h2: { fontSize: 20, fontWeight: '700', lineHeight: 25 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  bold: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  btn: { minHeight: 48, paddingHorizontal: 20, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  btnSm: { minHeight: 44, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '600' },
  field: { minHeight: 48, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  panel: { borderRadius: 18, padding: 18, gap: 12 },
  screen: { padding: 20, paddingBottom: 32, gap: 16 },
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '94%', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20 },
  close: { position: 'absolute', top: 12, right: 12, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  xa: { position: 'absolute', width: 18, height: 2, borderRadius: 1, transform: [{ rotate: '45deg' }] }, xb: { position: 'absolute', width: 18, height: 2, borderRadius: 1, transform: [{ rotate: '-45deg' }] },
  card: { borderRadius: 22, padding: 20, minHeight: 360, justifyContent: 'space-between', overflow: 'hidden' },
  meta: { fontSize: 13, fontWeight: '600' },
  stat: { fontWeight: '800', letterSpacing: -2 },
  unit: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  title: { fontSize: 20, fontWeight: '700' },
  take: { fontSize: 15, fontWeight: '600', marginTop: 6 },
  src: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 },
  mark: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  markText: { fontSize: 14, lineHeight: 14, fontWeight: '800' },
  srcText: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  toast: { position: 'absolute', left: 20, right: 20, borderRadius: 16, paddingLeft: 16, paddingRight: 6, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  undo: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, justifyContent: 'center' },
});
