import { TERMS_VERSION } from '@echo/shared/contracts';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { api, ApiError, explain, flush, loadToken, newSession, setTelemetry, store, track } from './src/api';
import { Friends, Log, PURPOSES, saveCapture, Tonight, You, type Ctx, type Me, type Privacy } from './src/screens';
import { registerPushToken } from './src/notifications';
import { discardHeldCaptures, heldCaptures, replay, setOwner } from './src/offline';
import { type Ending, endingFor, endSession, finishPendingWipe, rememberOwner, sendLogouts, SHARES_OF } from './src/session';
import { mark, useMarkFirstFrame } from './src/perf';
import { drainSharedFiles, shareFromLink } from './src/shareInbox';
import { parseShare, type SharedPayload } from './src/capture';
import { RecoverySignIn, TermsToggle } from './src/Recovery';
import { Glass, LookProvider, TabIcon, useLook } from './src/look';
import { useTheme } from './src/theme';
import { Btn, DemoCtx, Screen, Sheet, T, ToastHost, Toggle, useToast } from './src/ui';
import { DemoBar } from './src/DemoBar';

const TABS = [['tonight', 'Tonight'], ['friends', 'Friends'], ['log', 'Log'], ['you', 'You']] as const;
type Tab = (typeof TABS)[number][0];

function Shell() {
  const t = useTheme(), toast = useToast();
  const [me, setMe] = useState<Me | null>(null), [ready, setReady] = useState(false), [tab, setTab] = useState<Tab>('tonight');
  /* Every way a session ends (Sign out, a 401 from an expired or revoked session, account deletion) does the same
     full wipe in endSession (src/session.ts). The screen goes back to sign-in even if a step of the wipe failed;
     the wipe is then finished at the next start. */
  const end = useCallback(async (how: Ending) => { setMe(null); await endSession(how); }, []);
  const signOut = useCallback(() => end('SIGN_OUT'), [end]);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); } catch (e) {
      if (e instanceof ApiError && e.status === 401) await end(endingFor(e.reason)).catch(() => undefined);
      toast(explain(e));
    }
  }, [toast, end]);
  const boot = useCallback(async () => {
    try {
      await finishPendingWipe();
      void sendLogouts();
      if (await loadToken()) {
        const m = await api<Me>('GET', '/v1/me'); setOwner(m.userId); await rememberOwner(m.userId); setMe(m);
        setTelemetry(m.privacy.taste && !m.privacy.ghost); track({ type: 'SESSION_START', surface: 'app' }); mark('signed-in');
      }
    } catch (e) { if (e instanceof ApiError && e.status === 401) await end(endingFor(e.reason)).catch(() => undefined); else toast(explain(e)); }
    setReady(true);
  }, [toast, end]);
  // Runs once: boot only changes if toast does, and toast is stable.
  useEffect(() => { void Promise.resolve().then(boot); }, [boot]);
  useMarkFirstFrame('first-frame', ready);

  /* Shares from other apps and the outbox.
     iOS shares come from Echo's own extension through the App Group and are saved straight away. Android shares
     arrive as echo://share links, which any app or web page could also open, so each one is shown first and saved
     only if the person says so. A link that arrives before sign-in waits for it. */
  const held = useRef<SharedPayload[]>([]), [heldN, setHeldN] = useState(0), [asked, setAsked] = useState<SharedPayload | null>(null);
  const signedIn = me !== null, userId = me?.userId, ghost = Boolean(me?.privacy.ghost);
  // Ghost Mode records nothing, shares included: they are dropped on the phone, not queued for later.
  const save = useCallback(async (p: SharedPayload) => { if (ghost) throw new Error('ghost'); return saveCapture(p); }, [ghost]);
  const takeShare = useCallback(async (p: SharedPayload) => {
    if (ghost) { toast('Ghost Mode is on, so that share was not saved.'); return; }
    if ((await save(p)) === 'NEEDS_TITLE') toast('That share had no https link and title to save.'); else toast('Saved to your log');
  }, [ghost, save, toast]);
  useEffect(() => { if (signedIn && !asked && held.current.length) setAsked(held.current.shift()!); }, [signedIn, asked, heldN]);
  const sync = useCallback(() => {
    if (!signedIn) return;
    // A share made while nobody was signed in may be someone else's: the first ones after a sign-in are shown and saved
    // only if the person says so, like Android's (scan candidate 41).
    const who = String(userId), ask = async (p: SharedPayload) => { held.current.push(p); setHeldN((n) => n + 1); };
    void store.get(SHARES_OF).then((of) => drainSharedFiles(ghost ? async () => undefined : of === who ? save : ask)).then(() => store.set(SHARES_OF, who)).catch(() => undefined);
    void replay().catch(() => undefined);
  }, [signedIn, userId, ghost, save]);
  useEffect(() => {
    sync();
    if (!signedIn) return;
    void registerPushToken().catch(() => undefined);
    const every = setInterval(() => void replay().catch(() => undefined), 30_000);
    return () => clearInterval(every);
  }, [signedIn, sync]);
  // Subscribed once: the link the app was opened with is read a single time, so it is never handled twice.
  useEffect(() => {
    const open = (url: string | null | undefined) => { const p = url ? shareFromLink(url) : null; if (p) { held.current.push(p); setHeldN((n) => n + 1); } };
    void Linking.getInitialURL().then(open);
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { void sendLogouts(); newSession(); track({ type: 'SESSION_START', surface: 'app' }); sync(); } else { track({ type: 'SESSION_END', surface: 'app' }); void flush(); } }); return () => sub.remove(); }, [sync]);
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
    <DemoCtx.Provider value={Boolean(ctx.me.demo)}>
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaView edges={['top']} style={[st.header]}>
        <Text accessibilityRole="header" style={[st.logo, { color: t.fg }]}>echo</Text>
        {/* Glass on the floating controls only: this button and the tab bar (owner, Wave 2C). */}
        {/* The outline is drawn inside the control, as the prototype's inset shadow is, so the 44-point target and the
            prototype's size both hold. */}
        <Glass testID="ghost-control" solid={t.surface} style={st.ghost}>
          <Pressable testID="ghost" accessibilityRole="button" accessibilityState={{ selected: ctx.me.privacy.ghost }} accessibilityLabel={ctx.me.privacy.ghost ? 'Ghost on, tap to turn off' : 'Ghost, tap to pause recording'}
            onPress={() => void run(async () => { const on = !ctx.me.privacy.ghost; void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined); await setPrivacy({ ghost: on }); toast(on ? 'Ghost Mode on. Nothing is recorded.' : 'Ghost Mode off'); })}
            style={({ pressed }) => [st.ghostIn, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <TabIcon name="ghost" color={t.fg} size={18} /><Text style={{ color: t.fg, fontWeight: '600', fontSize: 14 }}>{ctx.me.privacy.ghost ? 'Ghost on' : 'Ghost'}</Text>
          </Pressable>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.ghostLine, { borderColor: t.line }]} />
        </Glass>
      </SafeAreaView>
      {ctx.me.demo && <DemoBar at={ctx.me.demo.at} run={run} onChange={(at) => setMe((m) => (m ? { ...m, demo: { at } } : m))} />}
      <View style={{ flex: 1 }}><Page key={`${tab}-${ctx.me.privacy.ghost}-${ctx.me.privacy.taste}-${ctx.me.demo?.at ?? ''}`} ctx={ctx} /></View>
      <Glass testID="tabbar" solid={t.surface} style={[st.nav, { borderColor: t.line }]}>
        <SafeAreaView edges={['bottom']} accessibilityRole="tablist" style={{ flexDirection: 'row', paddingTop: 6, paddingBottom: 6 }}>
          {TABS.map(([k, l]) => (
            <Pressable key={k} testID={`n-${k}`} accessibilityRole="tab" accessibilityLabel={l} accessibilityState={{ selected: tab === k }} onPress={() => go(k)} style={st.tab}>
              <TabIcon name={k} color={tab === k ? t.fg : t.muted} />
              <Text style={{ color: tab === k ? t.fg : t.muted, fontWeight: tab === k ? '700' : '500', fontSize: 12 }}>{l}</Text>
            </Pressable>
          ))}
        </SafeAreaView>
      </Glass>
      <Terms ctx={ctx} onAccepted={() => setMe((m) => (m ? { ...m, needsTerms: false } : m))} />
      <Consent ctx={ctx} />
      <Sheet title="Save to your log?" visible={asked !== null && !ctx.me.needsTerms && !ctx.me.needsChoice} onClose={() => setAsked(null)}>
        <T>{asked ? (parseShare(asked)?.title ?? 'This share has no https link and title Echo can read.') : ''}</T>
        {asked && parseShare(asked) && <T kind="small" muted>{parseShare(asked)!.url}</T>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Btn quiet label="Don't save" onPress={() => setAsked(null)} /></View>
          <View style={{ flex: 1 }}><Btn testID="save-share" label="Save" disabled={!asked || !parseShare(asked)} onPress={() => { const p = asked; setAsked(null); if (p) void run(() => takeShare(p)); }} /></View>
        </View>
      </Sheet>
    </View>
    </DemoCtx.Provider>
  );
}

/* Production builds have no development sign-in: __DEV__ is false there, so the bundler drops this file entirely
   (checked by test/production-bundle.test.ts). Real sign-in (passkeys, OAuth) arrives with a domain. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DevSignIn: typeof import('./src/DevSignIn').DevSignIn | null = __DEV__ ? require('./src/DevSignIn').DevSignIn : null;
function SignIn({ onDone, run }: { onDone: () => Promise<void>; run: Ctx['run'] }) {
  const t = useTheme();
  if (DevSignIn) return <View style={{ flex: 1, backgroundColor: t.bg }}><SafeAreaView edges={['top']}><Held /></SafeAreaView><DevSignIn onDone={onDone} run={run} /></View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen>
        <Text accessibilityRole="header" style={[st.logo, { fontSize: 56, color: t.fg, marginTop: 40 }]}>echo</Text>
        <Held />
        <T>Sign-in with a passkey opens when Echo launches.</T>
        <RecoverySignIn onDone={onDone} run={run} />
      </Screen>
    </SafeAreaView>
  );
}

/* After a session expires, the person's unsent captures stay on the phone for them (src/session.ts). This says so,
   with counts only: what they are stays private to the person who made them. They wait at most 30 days; once any
   will go within 2 days, it says so. Discard removes them all, after a confirm step (owner decisions, 2026-12-04). */
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
function Held() {
  const [h, setH] = useState({ count: 0, endingSoon: 0 }), [confirming, setConfirming] = useState(false), toast = useToast();
  const read = useCallback(() => heldCaptures().then(setH).catch(() => undefined), []);
  useEffect(() => { void read(); }, [read]);
  if (!h.count) return null;
  const n = h.count;
  return (
    <View testID="held" accessibilityLiveRegion="polite" style={{ paddingHorizontal: 20, paddingTop: 8, gap: 8 }}>
      <T>{`${plural(n, '1 capture', `${n} captures`)} saved offline ${plural(n, 'is', 'are')} waiting on this phone. ${plural(n, 'It', 'They')} will be sent when the person who saved ${plural(n, 'it', 'them')} signs in again, and never to another account.`}</T>
      {h.endingSoon > 0 && <T testID="held-soon">{`${plural(h.endingSoon, '1 of them', `${h.endingSoon} of them`)} will be removed within 2 days unless that person signs in. Captures wait at most 30 days.`}</T>}
      {confirming ? (
        <View style={{ gap: 8 }}>
          <T>{`Discard ${plural(n, 'this capture', `these ${n} captures`)}? ${plural(n, 'It', 'They')} will never be sent, and this cannot be undone.`}</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Btn quiet testID="held-keep" label="Keep" onPress={() => setConfirming(false)} /></View>
            <View style={{ flex: 1 }}><Btn danger testID="held-discard-confirm" label="Discard" onPress={() => void discardHeldCaptures().then((k) => { setConfirming(false); toast(`${plural(k, '1 capture', `${k} captures`)} discarded`); return read(); }).catch(() => toast('Could not discard them. Try again.'))} /></View>
          </View>
        </View>
      ) : <Btn small quiet testID="held-discard" label="Discard" a11y={`Discard ${plural(n, 'the waiting capture', `the ${n} waiting captures`)}`} onPress={() => setConfirming(true)} />}
    </View>
  );
}

/* Asked again whenever the terms change. Consent waits until this is done. */
function Terms({ ctx, onAccepted }: { ctx: Ctx; onAccepted: () => void }) {
  const [ok, setOk] = useState(false), toast = useToast();
  return (
    <Sheet title="Updated guidelines and terms" visible={ctx.me.needsTerms} scrimCloses={false}
      onClose={() => void ctx.run(async () => { await ctx.signOut(); toast('Signed out. Accept the updated terms to keep using Echo.'); })}>
      <T>Please read and accept them to keep using Echo.</T>
      <TermsToggle value={ok} onChange={setOk} />
      <Btn testID="accept-terms" label="Continue" disabled={!ok} onPress={() => void ctx.run(async () => { await api('POST', '/v1/terms', { version: TERMS_VERSION }); onAccepted(); })} />
    </Sheet>
  );
}

/* Three equal choices, nothing pre-selected. Closing the sheet is a choice too: Essential only. */
function Consent({ ctx }: { ctx: Ctx }) {
  const t = useTheme(), [more, setMore] = useState(false), [pick, setPick] = useState<Partial<Privacy>>({});
  const save = (p: Partial<Privacy>) => void ctx.run(() => ctx.setPrivacy({ taste: false, ads: false, partner: false, sensitive: false, ...p }));
  const choice = (id: string, label: string, onPress: () => void) => (
    <Pressable testID={id} accessibilityRole="button" onPress={onPress} style={[st.choice, { borderColor: t.line, backgroundColor: t.surface }]}><Text style={{ color: t.fg, fontWeight: '500' }}>{label}</Text></Pressable>
  );
  return (
    <Sheet title="Your data, your choice" visible={ctx.me.needsChoice && !ctx.me.needsTerms} scrimCloses={false} onClose={() => save({})}>
      <T>Echo can record your activity to make your nightly drafts, choose ads and share with partners. You can change this any time in You.</T>
      {ctx.me.gpc && <T kind="small">Global Privacy Control honored: partner sharing stays off.</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {choice('c-essential', 'Essential only', () => save({}))}
        {choice('c-choose', 'Choose', () => setMore(!more))}
        {choice('c-all', 'Accept all', () => save({ taste: true, ads: true, partner: true }))}
      </View>
      {more && <View>
        {PURPOSES.map(([k, l, d]) => <Toggle key={k} label={l} text={d} value={Boolean(pick[k])} onChange={(v) => setPick((p) => ({ ...p, [k]: v }))} />)}
        <Btn testID="save-choices" label="Save choices" onPress={() => save(pick)} />
      </View>}
      <T kind="small" muted>Accept all does not include sensitive items. Without Personalization, Echo cannot make drafts. Closing this keeps Essential only.</T>
    </Sheet>
  );
}

/** The status bar follows the Appearance choice, not only the phone's setting. */
function Bar() { const { look } = useLook(); return <StatusBar style={look === 'system' ? 'auto' : look === 'dark' ? 'light' : 'dark'} />; }
export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LookProvider>
          <ToastHost><Shell /></ToastHost>
          <Bar />
        </LookProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
const st = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  logo: { fontSize: 24, fontWeight: '800', letterSpacing: -1 },
  nav: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1 }, // the prototype's bar: 1 + 6 + 48 + 6
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 12 },
  ghost: { borderRadius: 22, overflow: 'hidden' }, ghostLine: { borderRadius: 22, borderWidth: 1.5 }, ghostIn: { minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  choice: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
