import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError, explain, flush, loadToken, saveToken, setTelemetry, track } from './src/api';
import { Friends, Log, PURPOSES, Tonight, You, type Ctx, type Me, type Privacy } from './src/screens';
import { useTheme } from './src/theme';
import { Btn, Field, Screen, Sheet, T, ToastHost, Toggle, useToast } from './src/ui';

const TABS = [['tonight', 'Tonight'], ['friends', 'Friends'], ['log', 'Log'], ['you', 'You']] as const;
type Tab = (typeof TABS)[number][0];

function Shell() {
  const t = useTheme(), toast = useToast();
  const [me, setMe] = useState<Me | null>(null), [ready, setReady] = useState(false), [tab, setTab] = useState<Tab>('tonight');
  const signOut = useCallback(async () => { await api('POST', '/v1/auth/logout', {}).catch(() => undefined); await saveToken(null); setTelemetry(false); setMe(null); }, []);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); } catch (e) {
      if (e instanceof ApiError && e.status === 401) { await saveToken(null); setMe(null); }
      toast(explain(e));
    }
  }, [toast]);
  const boot = useCallback(async () => {
    try { if (await loadToken()) { const m = await api<Me>('GET', '/v1/me'); setMe(m); setTelemetry(m.privacy.taste && !m.privacy.ghost); track({ type: 'SESSION_START', surface: 'app' }); } }
    catch (e) { if (e instanceof ApiError && e.status === 401) await saveToken(null); else toast(explain(e)); }
    setReady(true);
  }, [toast]);
  useEffect(() => { void boot(); }, [boot]);
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => { if (st === 'active') track({ type: 'SESSION_START', surface: 'app' }); else { track({ type: 'SESSION_END', surface: 'app' }); void flush(); } }); return () => sub.remove(); }, []);
  const setPrivacy = useCallback(async (p: Partial<Privacy>) => {
    const privacy = await api<Privacy>('PUT', '/v1/privacy', p);
    setMe((m) => (m ? { ...m, privacy, needsChoice: false } : m)); setTelemetry(privacy.taste && !privacy.ghost);
  }, []);
  const go = useCallback((x: string) => { setTab(x as Tab); track({ type: 'TAP', surface: x }); }, []);
  const ctx = useMemo<Ctx | null>(() => (me ? { me, setPrivacy, go, signOut, run } : null), [me, setPrivacy, go, signOut, run]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!ctx) return <SignIn onDone={boot} run={run} />;
  const Page = { tonight: Tonight, friends: Friends, log: Log, you: You }[tab];
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaView edges={['top']} style={[st.header]}>
        <Text accessibilityRole="header" style={[st.logo, { color: t.fg }]}>echo</Text>
        <Btn small quiet testID="ghost" label={ctx.me.privacy.ghost ? 'Ghost on' : 'Ghost'} a11y={ctx.me.privacy.ghost ? 'Ghost on, tap to turn off' : 'Ghost, tap to pause recording'}
          onPress={() => void run(async () => { const on = !ctx.me.privacy.ghost; await setPrivacy({ ghost: on }); toast(on ? 'Ghost Mode on. Nothing is recorded.' : 'Ghost Mode off'); })} />
      </SafeAreaView>
      <View style={{ flex: 1 }}><Page key={`${tab}-${ctx.me.privacy.ghost}-${ctx.me.privacy.taste}`} ctx={ctx} /></View>
      <SafeAreaView edges={['bottom']} accessibilityRole="tablist" style={[st.nav, { backgroundColor: t.surface, borderColor: t.line }]}>
        {TABS.map(([k, l]) => (
          <Pressable key={k} testID={`n-${k}`} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => go(k)} style={[st.tab, tab === k && { borderTopColor: t.fg }]}>
            <Text style={{ color: tab === k ? t.fg : t.muted, fontWeight: tab === k ? '700' : '500', fontSize: 14 }}>{l}</Text>
          </Pressable>
        ))}
      </SafeAreaView>
      <Consent ctx={ctx} />
    </View>
  );
}

/* Development sign-in. Passkeys need a real domain, so they come with hosting. */
function SignIn({ onDone, run }: { onDone: () => Promise<void>; run: Ctx['run'] }) {
  const t = useTheme();
  const [handle, setHandle] = useState(''), [country, setCountry] = useState('IN'), [adult, setAdult] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen>
        <Text accessibilityRole="header" style={[st.logo, { fontSize: 56, color: t.fg, marginTop: 40 }]}>echo</Text>
        <T>What you are really into, one card a day.</T>
        <Field label="Handle" value={handle} onChangeText={setHandle} autoCapitalize="none" maxLength={20} />
        <T kind="small" muted>3 to 20 lowercase letters, numbers or underscores.</T>
        <Field label="Country code" value={country} onChangeText={(v) => setCountry(v.toUpperCase())} autoCapitalize="characters" maxLength={2} />
        <Toggle testID="adult" label="I am 18 or older" text="Echo is for adults." value={adult} onChange={setAdult} />
        <Btn testID="create" label="Create account" disabled={!adult} onPress={() => void run(async () => {
          const r = await api<{ token: string }>('POST', '/v1/dev/session', { handle: handle.trim(), country, adult: true, client: 'mobile' });
          await saveToken(r.token); await onDone();
        })} />
        <T kind="small" muted>Development build: passkey sign-in arrives with hosting.</T>
      </Screen>
    </SafeAreaView>
  );
}

/* Three equal choices, nothing pre-selected, and no way past without choosing. */
function Consent({ ctx }: { ctx: Ctx }) {
  const t = useTheme(), [more, setMore] = useState(false), pick = useRef<Partial<Privacy>>({}), [, redraw] = useState(0);
  const save = (p: Partial<Privacy>) => void ctx.run(() => ctx.setPrivacy({ taste: false, ads: false, partner: false, sensitive: false, ...p }));
  const choice = (id: string, label: string, onPress: () => void) => (
    <Pressable testID={id} accessibilityRole="button" onPress={onPress} style={[st.choice, { borderColor: t.line, backgroundColor: t.surface }]}><Text style={{ color: t.fg, fontWeight: '500' }}>{label}</Text></Pressable>
  );
  return (
    <Sheet title="Your data, your choice" visible={ctx.me.needsChoice} onClose={() => undefined} canClose={false}>
      <T>Echo can record your activity to make your nightly drafts, choose ads and share with partners. You can change this any time in You.</T>
      {ctx.me.gpc && <T kind="small">Global Privacy Control honored: partner sharing stays off.</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {choice('c-essential', 'Essential only', () => save({}))}
        {choice('c-choose', 'Choose', () => setMore(!more))}
        {choice('c-all', 'Accept all', () => save({ taste: true, ads: true, partner: true }))}
      </View>
      {more && <View>
        {PURPOSES.map(([k, l, d]) => <Toggle key={k} label={l} text={d} value={Boolean(pick.current[k])} onChange={(v) => { pick.current[k] = v; redraw((n) => n + 1); }} />)}
        <Btn testID="save-choices" label="Save choices" onPress={() => save(pick.current)} />
      </View>}
      <T kind="small" muted>Accept all does not include sensitive items. Without Personalization, Echo cannot make drafts.</T>
    </Sheet>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ToastHost><Shell /></ToastHost>
        <StatusBar style="auto" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
const st = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8 },
  logo: { fontSize: 24, fontWeight: '800', letterSpacing: -1 },
  nav: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: 'transparent' },
  choice: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
