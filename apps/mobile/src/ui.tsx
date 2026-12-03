import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOMAIN, INK, useTheme } from './theme';

export interface Explain { count: number; usual: number; unit: string }
export interface CardData { title: string; domain: string; proof: string; explanation: Explain; take?: string | null }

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
export function Screen({ children, onScroll }: { children: ReactNode; onScroll?: (pct: number) => void }) {
  return (
    <ScrollView contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled" scrollEventThrottle={250}
      onScroll={onScroll && ((e) => { const n = e.nativeEvent; onScroll(Math.min(100, Math.round(100 * (n.contentOffset.y + n.layoutMeasurement.height) / Math.max(1, n.contentSize.height)))); })}>
      {children}
    </ScrollView>
  );
}
/* A bottom sheet. On close the screen reader returns to the page behind. */
export function Sheet({ title, visible, onClose, children, canClose = true }: { title: string; visible: boolean; onClose: () => void; children: ReactNode; canClose?: boolean }) {
  const t = useTheme(), inset = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (canClose) onClose(); }} statusBarTranslucent>
      <View style={[s.scrim, { backgroundColor: t.scrim }]}>
        {/* Tapping the dimmed area closes a sheet that may close; screen readers use the sheet's own Cancel or Close. */}
        <Pressable testID="sheet-scrim" accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={canClose ? onClose : undefined} />
        <View accessibilityViewIsModal role="dialog" aria-modal aria-label={title} style={[s.sheet, { backgroundColor: t.bg, paddingBottom: 20 + inset.bottom }]}>
          <ScrollView contentContainerStyle={{ gap: 16 }} keyboardShouldPersistTaps="handled">
            <T kind="h2">{title}</T>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* Card art: one ring per repeat, up to twelve. */
export function Rings({ n, color = INK, cx = 0.86, cy = 0.4, max = 12 }: { n: number; color?: string; cx?: number; cy?: number; max?: number }) {
  const k = Math.max(1, Math.min(n, max)), step = k > 8 ? 21 : 28;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: k }, (_, i) => {
        const r = (i + 1) * step;
        return <View key={i} style={{ position: 'absolute', left: `${cx * 100}%`, top: `${cy * 100}%`, width: r * 2, height: r * 2, marginLeft: -r, marginTop: -r, borderRadius: r, borderWidth: k > 8 ? 7 : 10, borderColor: color, opacity: 0.5 - 0.3 * (i + 1) / k }} />;
      })}
    </View>
  );
}
export function Card({ c, theme = 'rings', style }: { c: CardData; theme?: string; style?: ViewStyle }) {
  const color = DOMAIN[c.domain] ?? DOMAIN.LIFESTYLE!, n = c.explanation?.count ?? 1;
  const bg = theme === 'stub' ? '#fbfcfa' : theme === 'type' ? INK : color, fg = theme === 'type' ? color : INK;
  const label = `${c.title}. ${n} ${c.explanation?.unit ?? 'shares'} today. ${c.proof === 'VERIFIED' ? 'Captured automatically' : 'Logged by hand'}.${c.take ? ` Take: ${c.take}` : ''}`;
  return (
    <View accessible accessibilityLabel={label} style={[s.card, { backgroundColor: bg }, style]}>
      {theme === 'rings' && <Rings n={n} />}
      <View style={[theme === 'stub' && { backgroundColor: color, margin: -20, marginBottom: 0, padding: 18 }]}>
        <Text style={[s.meta, { color: fg }]}>{c.proof === 'VERIFIED' ? 'Captured automatically' : 'Logged by hand'}</Text>
      </View>
      <View>
        <Text style={[s.stat, { color: fg, fontSize: theme === 'type' ? 96 : 64, lineHeight: theme === 'type' ? 92 : 62 }]}>{n}</Text>
        <Text style={[s.unit, { color: fg }]}>{c.explanation?.unit ?? 'shares'} today</Text>
      </View>
      <View style={theme === 'stub' ? { borderTopWidth: 2, borderStyle: 'dashed', borderColor: '#8a8f94', marginHorizontal: -20, paddingHorizontal: 20, paddingTop: 14 } : undefined}>
        <Text style={[s.title, { color: fg }]}>{c.title}</Text>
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
  card: { borderRadius: 22, padding: 20, minHeight: 320, justifyContent: 'space-between', overflow: 'hidden' },
  meta: { fontSize: 13, fontWeight: '600' },
  stat: { fontWeight: '800', letterSpacing: -2 },
  unit: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  title: { fontSize: 20, fontWeight: '700' },
  take: { fontSize: 15, fontWeight: '600', marginTop: 6 },
  toast: { position: 'absolute', left: 20, right: 20, borderRadius: 16, paddingLeft: 16, paddingRight: 6, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  undo: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, justifyContent: 'center' },
});
