import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { PURPOSES as SHARED_PURPOSES, REPORT_LABELS, REPORT_REASONS, type Draft as SharedDraft, type DraftsResponse, type FeedItem, type FeedResponse, type LogItem, type Me, type Message, type Person, type Privacy, type SafetyLists, type SignedInSessions } from '@echo/shared/contracts';
import { api, API_URL, ApiError, explain, track, withStepUp } from './api';
import { confirmIdentity } from './biometric';
import { capture } from './capture';
import { reminderIsOn, setReminder } from './notifications';
import { loadWithSnapshot, onReplay, offline, owner, queue } from './offline';
import type { Item } from './offline/outbox';
import { perfMarks, useMarkFirstFrame } from './perf';
import { SwipeCard, type SwipeHandle } from './SwipeCard';
import { LOOKS, useLook } from './look';
import { COLLIDE, DOMAIN, useTheme } from './theme';
import { Btn, Card, COLLIDE_AT, Field, Panel, Rings, Screen, Sheet, T, Toggle, useTabSpace, useToast, type CardData } from './ui';

export type { Me, Privacy };
export interface Ctx { me: Me; setPrivacy: (p: Partial<Privacy>) => Promise<void>; go: (tab: string) => void; signOut: () => Promise<void>; run: (fn: () => Promise<unknown>) => Promise<void> }
type Draft = SharedDraft & CardData;

/* Loads on mount and when asked. With a snapshot name, the last good copy is kept on the phone and shown when
   offline (savedAt says when it was saved; null means the data is live). A failure is returned as `failed`, so the
   screen shows its own error page with Try again (D03-16) instead of a toast over an endless "Loading…"; a 401 still
   ends the session through ctx.run. */
function useLoad<T>(load: () => Promise<T>, ctx: Ctx, snapshot?: string): [T | null, () => Promise<void>, number | null, unknown] {
  const [data, setData] = useState<T | null>(null), [savedAt, setSavedAt] = useState<number | null>(null), [failed, setFailed] = useState<unknown>(null);
  const reload = useCallback(() => ctx.run(async () => {
    try {
      if (!snapshot) setData(await load());
      else { const r = await loadWithSnapshot(snapshot, load); setData(r.data); setSavedAt(r.savedAt); }
      setFailed(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw e;
      setFailed(e);
    }
  }), [load, ctx, snapshot]);
  useEffect(() => { void reload(); }, [reload]);
  return [data, reload, savedAt, failed];
}
/** A screen's first load, or what went wrong with it and a way to try again; worded for being offline. */
export function Pending({ failed, what, retry }: { failed: unknown; what: string; retry: () => Promise<void> }) {
  if (!failed) return <T muted live>Loading…</T>;
  const off = failed instanceof ApiError && failed.message === 'OFFLINE';
  return (
    <View testID="failed" role="alert" style={{ gap: 12 }}>
      <T kind="h1">{off ? 'You are offline' : `${what} did not load`}</T>
      <T muted>{off ? 'This page loads again when you are back online. Nothing you saved is lost.' : explain(failed)}</T>
      <Btn testID="retry" label="Try again" onPress={() => void retry()} />
    </View>
  );
}
/** Shown when a screen is reading its saved copy because the phone is offline. */
function OfflineNote({ savedAt }: { savedAt: number | null }) {
  if (savedAt === null) return null;
  const at = new Date(savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return <T kind="small" muted live>{`Offline. Showing what was saved at ${at}.`}</T>;
}
const getDrafts = () => api<DraftsResponse>('GET', '/v1/drafts') as Promise<DraftsResponse & { drafts: Draft[] }>;

export function Tonight({ ctx }: { ctx: Ctx }) {
  const p = ctx.me.privacy, toast = useToast(), card = useRef<SwipeHandle>(null);
  const [r, reload, savedAt, failed] = useLoad(getDrafts, ctx, 'drafts');
  const [hidden, setHidden] = useState<number | null>(null), [compose, setCompose] = useState<Draft | null>(null);
  const pending = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const commit = useCallback(async () => {
    const d = pending.current; if (!d) return;
    clearTimeout(d.timer); pending.current = null;
    track({ type: 'DRAFT_DELETE', surface: 'tonight' });
    await api('DELETE', `/v1/drafts/${d.id}`);
  }, []);
  useEffect(() => () => { void commit(); }, [commit]);
  const drafts = (r?.drafts ?? []).filter((d) => d.id !== hidden), top = drafts[0];
  useEffect(() => { if (top) track({ type: 'DRAFT_OPEN', surface: 'tonight' }); }, [top]);
  if (p.ghost) return <Screen><T kind="h1">Ghost Mode is on</T><T muted>Echo is not recording anything, and drafts are paused.</T><Btn testID="state-action" label="Turn off Ghost Mode" onPress={() => void ctx.run(() => ctx.setPrivacy({ ghost: false }))} /></Screen>;
  if (!p.taste) return <Screen><T kind="h1">No drafts yet</T><T muted>Drafts need Personalization, which is off.</T><Btn label="Open privacy choices" onPress={() => ctx.go('you')} /></Screen>;
  if (!r) return <Screen><Pending failed={failed} what="Tonight" retry={reload} /></Screen>;
  if (r.posted) return <Screen><T kind="h1">Posted for today</T><T muted>One card a day. Unposted drafts are deleted after midnight.</T><Btn label="See friends" onPress={() => ctx.go('friends')} /></Screen>;
  if (!r.open) return <Screen><T kind="h1">Drafts open at 9 PM</T><T muted>Only you will see them.</T><Btn testID="state-action" label="Share something to Echo" onPress={() => ctx.go('log')} /></Screen>;
  if (!top) return <Screen><T kind="h1">Nothing unusual today</T><T muted>Echo makes a draft only when something stands out from your normal.</T></Screen>;
  const del = () => void ctx.run(async () => {
    await commit();
    pending.current = { id: top.id, timer: setTimeout(() => void ctx.run(commit), 5000) };
    setHidden(top.id);
    toast(`Deleted “${top.title}”`, () => { if (pending.current) { clearTimeout(pending.current.timer); pending.current = null; } setHidden(null); });
  });
  return (
    <Screen>
      <OfflineNote savedAt={savedAt} />
      <View><T kind="h1">{drafts.length === 1 ? 'Only you can see this' : 'Only you can see these'}</T><T muted>{`${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}. Post one today, or none.`}</T></View>
      <View testID="deck" style={{ height: 400 }}>{/* the prototype's deck: 400 high, the card 376 */}
        {/* The next two drafts peek out below, as the prototype stacks them: card i moves down 12·i and shrinks by 4% each. */}
        {drafts.slice(1, 3).map((d, i) => ({ d, i: i + 1 })).reverse().map(({ d, i }) => <View key={d.id} testID={`behind-${i}`} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { bottom: 24, transform: [{ translateY: 12 * i }, { scale: 1 - 0.04 * i }] }]}><Card c={d} style={{ flex: 1 }} /></View>)}
        <SwipeCard key={top.id} ref={card} onRight={() => setCompose(top)} onLeft={del}><Card c={top} style={{ flex: 1 }} /></SwipeCard>
      </View>
      <View testID="tonight-actions" style={st.two}>
        <View style={{ flex: 1 }}><Btn testID="b-del" label="Delete" quiet onPress={() => card.current?.fling(-1)} /></View>
        <View style={{ flex: 1 }}><Btn testID="b-post" label="Post" onPress={() => setCompose(top)} /></View>
      </View>
      <T kind="small" muted>{`Your usual is about ${Math.max(1, Math.round(top.explanation.usual))}. Today it was ${top.explanation.count}.`}</T>
      {compose && <Compose d={compose} ctx={ctx} onClose={(posted) => { setCompose(null); if (posted) { void reload(); ctx.go('friends'); } else card.current?.home(); }} />}
    </Screen>
  );
}
/** Set by a publish; the next Friends page pulses the person's card (or the collision it joined) once. */
const pulseDue = { set: false };
const takePulse = (): boolean => { const due = pulseDue.set; pulseDue.set = false; return due; };
function Compose({ d, ctx, onClose }: { d: Draft; ctx: Ctx; onClose: (posted: boolean) => void }) {
  const [theme, setTheme] = useState('rings'), [take, setTake] = useState(''), toast = useToast(), t = useTheme();
  return (
    <Sheet title="Post this card" visible onClose={() => onClose(false)}>
      <Card testID="compose-card" c={{ ...d, take }} theme={theme} style={{ minHeight: 290 }} />
      <View testID="themes" accessibilityRole="radiogroup" accessibilityLabel="Card theme" style={st.three}>
        {['rings', 'stub', 'type'].map((k) => (
          <Pressable key={k} accessibilityRole="radio" aria-checked={theme === k} accessibilityState={{ checked: theme === k }} onPress={() => setTheme(k)}
            style={[st.choice, { minHeight: 44, borderWidth: theme === k ? 0 : 1.5, borderColor: t.line, backgroundColor: theme === k ? t.action : 'transparent' }]}>
            <Text style={{ color: theme === k ? t.on : t.fg, fontWeight: '600' }}>{k[0]!.toUpperCase() + k.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <Field testID="take" label="Your one-line take (optional)" value={take} onChangeText={setTake} maxLength={180} />
      <T kind="small" muted>This is your one card for today. People you added will see it.</T>
      <View testID="compose-actions" style={st.two}>
        <View style={{ flex: 1 }}><Btn label="Back" quiet onPress={() => onClose(false)} /></View>
        <View style={{ flex: 1 }}><Btn testID="publish" label="Post to friends" onPress={() => void ctx.run(async () => {
          await api('POST', `/v1/drafts/${d.id}/publish`, { theme, take });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
          track({ type: 'PUBLISH', surface: 'tonight' }); pulseDue.set = true; onClose(true); toast('Posted to friends');
        })} /></View>
      </View>
    </Sheet>
  );
}

/* Report: pick a reason, add a note if you like. Moderators get a copy of what was reported. */
export function ReportSheet({ target, ctx, onClose }: { target: { kind: 'CARD' | 'MESSAGE' | 'USER'; id: number; what: string } | null; ctx: Ctx; onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null), [note, setNote] = useState(''), toast = useToast(), t = useTheme();
  if (!target) return null;
  return (
    <Sheet title={`Report ${target.what}`} visible onClose={onClose}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Reason" style={{ gap: 8 }}>
        {REPORT_REASONS.map((r) => (
          <Pressable key={r} accessibilityRole="radio" aria-checked={reason === r} accessibilityState={{ checked: reason === r }} onPress={() => setReason(r)}
            style={[st.reason, { borderColor: reason === r ? t.focus : t.line, backgroundColor: t.surface }]}>
            <Text style={{ color: t.fg, fontWeight: reason === r ? '700' : '400' }}>{REPORT_LABELS[r]}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Anything else (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
      <View style={st.two}>
        <View style={{ flex: 1 }}><Btn label="Cancel" quiet onPress={onClose} /></View>
        <View style={{ flex: 1 }}><Btn testID="send-report" label="Send report" disabled={!reason} onPress={() => void ctx.run(async () => {
          await api('POST', '/v1/reports', { kind: target.kind, id: target.id, reason, note }); onClose(); toast('Thanks. Our team will review it.');
        })} /></View>
      </View>
    </Sheet>
  );
}
type ReportTarget = { kind: 'CARD' | 'MESSAGE' | 'USER'; id: number; what: string } | null;
const blockOrMute = async (path: 'blocks' | 'mutes', userId: number) => { await api('POST', `/v1/${path}`, { userId }); if (path === 'mutes') track({ type: 'MUTE', surface: 'safety' }); };

const getFeed = () => api<FeedResponse>('GET', '/v1/feed');
/** A feed row's key: the entity, which appears once per feed (D02-14). */
export const feedKey = (i: FeedItem): string => String(i.entityId);
export function Friends({ ctx }: { ctx: Ctx }) {
  const [r, reload, savedAt, failed] = useLoad(getFeed, ctx, 'feed'), toast = useToast(), space = useTabSpace();
  const [hidden, setHidden] = useState<number[]>([]), [thread, setThread] = useState<{ id: number; title: string } | null>(null), [reporting, setReporting] = useState<ReportTarget>(null);
  const seen = useRef(new Set<number>()), [pulse] = useState(takePulse); // taken once, when Friends opens after a publish
  const items = (r?.items ?? []).filter((i) => !hidden.includes(i.entityId));
  useMarkFirstFrame('feed-ready', r !== null);
  useEffect(() => { for (const i of items) if (!seen.current.has(i.entityId)) { seen.current.add(i.entityId); track({ type: 'IMPRESSION', surface: 'feed', entity_id: i.entityId, card_id: i.cards[0]!.cardId }); } }, [items]);
  useEffect(() => { const started = Date.now(); return () => track({ type: 'DWELL', surface: 'feed', dwell_ms: Date.now() - started }); }, []);
  const row = ({ item: i }: { item: FeedItem }) => {
    const c = i.cards[0]!, names = i.cards.map((x) => x.who), stack = i.kind === 'COLLISION_STACK';
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!;
    return (
      <View style={{ gap: 10, paddingBottom: 16 }}>
        <T><Text style={{ fontWeight: '700' }}>{who}</Text>{stack ? ' collided' : ''}</T>
        {stack ? <Collision i={i} pulse={pulse && i.cards.some((x) => x.mine)} /> : <Card testID="feed-card" c={c} theme={c.theme} style={{ minHeight: 270 }} pulse={pulse && c.mine} />}
        <View style={st.row}>
          <Btn small quiet label="Thread" a11y={`Thread about ${c.title}`} onPress={() => { track({ type: 'TAP', surface: 'thread', entity_id: i.entityId }); setThread({ id: i.entityId, title: c.title }); }} />
          <Btn small quiet label="Hide" a11y={`Hide ${c.title}`} onPress={() => { setHidden([...hidden, i.entityId]); track({ type: 'HIDE', surface: 'feed', entity_id: i.entityId }); toast('Hidden'); }} />
          {i.cards.filter((x) => x.mine).map((x) => <Btn key={x.cardId} small quiet label="Delete my card" onPress={() => void ctx.run(async () => { await api('DELETE', `/v1/cards/${x.cardId}`); await reload(); toast('Deleted'); })} />)}
          {i.cards.filter((x) => !x.mine).map((x) => [
            <Btn key={`r${x.cardId}`} small quiet label="Report" a11y={`Report ${x.who}'s card`} onPress={() => setReporting({ kind: 'CARD', id: x.cardId, what: `${x.who}'s card` })} />,
            <Btn key={`m${x.cardId}`} small quiet label="Mute" a11y={`Mute ${x.who}`} onPress={() => void ctx.run(async () => { await blockOrMute('mutes', x.userId); await reload(); toast(`Muted ${x.who}. They are not told.`); })} />,
            <Btn key={`b${x.cardId}`} small quiet label="Block" a11y={`Block ${x.who}`} onPress={() => void ctx.run(async () => { await blockOrMute('blocks', x.userId); await reload(); toast(`Blocked ${x.who}. They can no longer see your cards or add you.`); })} />,
          ])}
        </View>
      </View>
    );
  };
  // FlashList (D02-14) recycles rows, so a long feed scrolls without building every card; keys are the entity ids.
  return (
    <View style={{ flex: 1 }}>
      <FlashList testID="feed" data={r ? items : []} keyExtractor={feedKey} getItemType={(i) => i.kind} renderItem={row}
        contentContainerStyle={{ padding: 20, paddingBottom: space }} keyboardShouldPersistTaps="handled" scrollEventThrottle={250}
        onScroll={(e) => { const n = e.nativeEvent; track({ type: 'SCROLL', surface: 'feed', scroll_pct: Math.min(100, Math.round(100 * (n.contentOffset.y + n.layoutMeasurement.height) / Math.max(1, n.contentSize.height))) }); }}
        ListHeaderComponent={<View style={{ gap: 8, paddingBottom: 16 }}><OfflineNote savedAt={savedAt} />{!(r === null && failed) && <T kind="h1">Friends</T>}{!r && <Pending failed={failed} what="Friends" retry={reload} />}</View>}
        ListFooterComponent={r ? (items.length ? <T kind="small" muted>That is everyone. One card per friend per day.</T> : <T muted>No cards in the last 3 days. Add people in You, and ask them to add you.</T>) : null} />
      {thread && <Thread {...thread} ctx={ctx} onClose={() => setThread(null)} />}
      <ReportSheet target={reporting} ctx={ctx} onClose={() => setReporting(null)} />
    </View>
  );
}
function Collision({ i, pulse = false }: { i: FeedItem; pulse?: boolean }) {
  const c = i.cards[0]!, total = i.cards.reduce((n, x) => n + (x.explanation.count ?? 1), 0);
  return (
    <View testID="collision" accessible accessibilityLabel={`Collision: ${i.cards.length} people, ${c.title}. ${total} between you.`} style={st.collide}>
      {i.cards.slice(0, 4).map((x, n) => <View key={x.cardId} style={StyleSheet.absoluteFill}><Rings collision n={7} color={COLLIDE[n]} at={COLLIDE_AT[n]} pulse={pulse} /></View>)}
      <Text style={[st.cMeta]}>Collision · Last 3 days</Text>
      <View style={st.cFoot}>
        <Text style={[st.cStat, st.cShadow]}>{i.cards.length}</Text><Text style={[st.cUnit, st.cShadow]}>people, one thing</Text>
        <Text style={[st.cTitle, st.cShadow]}>{c.title}</Text><Text style={[{ color: '#fff' }, st.cShadow]}>{`${total} between you.`}</Text>
        {i.cards.filter((x) => x.take).map((x) => <Text key={x.cardId} style={[{ color: '#fff', fontWeight: '600' }, st.cShadow]}>{`${x.who}: “${x.take}”`}</Text>)}
      </View>
    </View>
  );
}
function Thread({ id, title, ctx, onClose }: { id: number; title: string; ctx: Ctx; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Message[] | null>(null), [text, setText] = useState(''), [reporting, setReporting] = useState<ReportTarget>(null), t = useTheme();
  const load = useCallback(() => ctx.run(async () => setMsgs((await api<{ messages: Message[] }>('GET', `/v1/threads/${id}`)).messages)), [ctx, id]);
  useEffect(() => { void load(); }, [load]);
  const send = () => void ctx.run(async () => { const b = text.trim(); if (!b) return; await api('POST', `/v1/threads/${id}`, { body: b }); setText(''); await load(); });
  return (
    <Sheet title={title} visible onClose={onClose}>
      <View accessibilityLabel="Messages" style={{ gap: 10 }}>
        {msgs === null ? <T muted>Loading…</T> : msgs.length ? msgs.map((m) => <View key={m.id} style={{ gap: 2 }}><T kind="small" style={{ fontWeight: '700' }}>{m.who}</T><Text testID="bubble" style={[st.bubble, { backgroundColor: t.surface, color: t.fg }]}>{m.body}</Text>
          {m.who !== 'You' && <Pressable accessibilityRole="button" accessibilityLabel={`Report message from ${m.who}`} onPress={() => setReporting({ kind: 'MESSAGE', id: m.id, what: 'message' })} style={st.linkBtn}><Text style={{ color: t.muted, textDecorationLine: 'underline' }}>Report</Text></Pressable>}</View>) : <T muted>No messages yet.</T>}
      </View>
      {/* As the prototype: the message field and Send on one line, Close below. The label stays visible. */}
      <T kind="bold">Message</T>
      <View testID="say" style={[st.two, { alignItems: 'center' }]}>
        <TextInput accessibilityLabel="Message" value={text} onChangeText={setText} maxLength={300} onSubmitEditing={send} returnKeyType="send" autoCorrect={false} placeholderTextColor={t.muted}
          style={[st.input, { borderColor: t.muted, color: t.fg, backgroundColor: t.bg }]} />
        <Btn label="Send" onPress={send} />
      </View>
      <Btn label="Close" quiet onPress={onClose} />
      <ReportSheet target={reporting} ctx={ctx} onClose={() => setReporting(null)} />
    </Sheet>
  );
}

const getLog = () => api<{ items: LogItem[] }>('GET', '/v1/log');
/** Changes written on the phone that have not reached the server yet (the outbox). */
function useWaiting(): Item[] {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void offline().then((o) => { const who = owner(); return o && who !== null ? o.outbox.pending(who) : []; }).then((p) => { if (live && p) setItems(p); }).catch(() => undefined);
    read();
    const off = onReplay(read);
    return () => { live = false; off(); };
  }, []);
  return items;
}
/** Captures go through the outbox: saved on the phone at once, sent when there is a connection. */
export const saveCapture = (p: Parameters<typeof capture>[1]) => capture((m, path, body) => queue(m as 'POST', path, body, (body as { title?: string }).title), p);

export function Log({ ctx }: { ctx: Ctx }) {
  const [r, reload, , failed] = useLoad(getLog, ctx), [url, setUrl] = useState(''), [title, setTitle] = useState(''), toast = useToast(), t = useTheme();
  const waiting = useWaiting().filter((i) => i.path === '/v1/capture');
  useEffect(() => onReplay((x) => { if (x.sent) void reload(); for (const i of x.rejected) toast(`Could not save “${i.label ?? 'a link'}”.`);
    // Final review of Wave 2B, finding 1: an item given up after 23 hours is never removed without a word.
    for (const i of x.expired) toast(`Could not confirm “${i.label ?? 'a link'}” was saved. Check your log and save it again if it is missing.`); }), [reload, toast]);
  return (
    <Screen>
      <View><T kind="h1">Your log</T><T muted>Friends never see this.</T></View>
      <Panel>
        <T kind="h2">Share to Echo</T>
        <T kind="small" muted>Use the Share button in any app and pick Echo, or paste a link or everything an app shared.</T>
        <Field label="Link or shared text" value={url} onChangeText={setUrl} autoCapitalize="none" maxLength={2000} />
        <Field label="Title (if it is not in the text)" value={title} onChangeText={setTitle} maxLength={200} />
        <Btn testID="save" label="Save" onPress={() => void ctx.run(async () => {
          const r = await saveCapture({ text: url, title });
          if (r === 'NEEDS_TITLE') { toast('Add a full https link and a title.'); return; }
          track({ type: 'SAVE', surface: 'log' }); setUrl(''); setTitle(''); await reload(); toast('Saved to your log');
        })} />
      </Panel>
      {waiting.length > 0 && <Panel testID="waiting" style={{ gap: 4 }}>
        <T kind="h2">Waiting to send</T>
        {waiting.map((i) => <T key={i.id} kind="small">{`${i.label ?? 'A link'}${i.attempts ? ' (will try again)' : ''}`}</T>)}
      </Panel>}
      {!r && <Pending failed={failed} what="Your log" retry={reload} />}
      {/* One line a capture, as the prototype's log: its kind's color, what it was, and how it was recorded. */}
      {r && (r.items.length ? <Panel testID="log-list" style={{ gap: 0 }}>{r.items.map((i, n) => (
        <View key={i.id} style={[st.logRow, { borderTopWidth: n ? 1 : 0, minHeight: n ? 47.5 : 46.5, borderColor: t.line }]}>{/* the border sits inside the height here */}
          <View style={[st.logRow, { flex: 1, minHeight: 0, gap: 10 }]}><View style={[st.dot, { backgroundColor: DOMAIN[i.domain] ?? DOMAIN.LIFESTYLE }]} /><T style={{ flexShrink: 1 }}>{i.title}</T></View>
          <T kind="small" muted>{i.sensitive ? 'Sensitive' : i.proof === 'VERIFIED' ? 'Captured' : 'Logged'}</T>
          <Btn small quiet label="Delete" a11y={`Delete ${i.title}`} onPress={() => void ctx.run(async () => { await api('DELETE', `/v1/captures/${i.id}`); await reload(); })} />
        </View>))}</Panel> : <T muted>Nothing saved yet.</T>)}
    </Screen>
  );
}

export const PURPOSES = SHARED_PURPOSES;
/* Appearance: System, Light or Dark (owner, Wave 2C), kept on this phone. */
function Appearance() {
  const t = useTheme(), { look, setLook } = useLook();
  return (
    <Panel>
      <T kind="h2">Appearance</T>
      <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={st.three}>
        {LOOKS.map(([k, l]) => (
          <Pressable key={k} testID={`look-${k}`} accessibilityRole="radio" accessibilityLabel={l} aria-checked={look === k} accessibilityState={{ checked: look === k }} onPress={() => setLook(k)}
            style={[st.choice, { borderColor: t.line, backgroundColor: look === k ? t.action : t.surface }]}>
            <Text style={{ color: look === k ? t.on : t.fg, fontWeight: '600' }}>{l}</Text>
          </Pressable>
        ))}
      </View>
    </Panel>
  );
}
const getCircle = () => Promise.all([api<{ people: Person[] }>('GET', '/v1/circle'), api<SafetyLists>('GET', '/v1/safety'), api<SignedInSessions>('GET', '/v1/auth/sessions')])
  .then(([c, safety, s]) => ({ ...c, safety, sessions: s.sessions ?? [] }));
const KIND_LABEL = { WEB: 'Web browser', MOBILE: 'Echo app', EXTENSION: 'Echo extension' } as const;
export function You({ ctx }: { ctx: Ctx }) {
  const [r, reload, , failed] = useLoad(getCircle, ctx), [add, setAdd] = useState(''), [confirm, setConfirm] = useState(false), [codes, setCodes] = useState<string[] | null>(null), [reporting, setReporting] = useState<ReportTarget>(null), [open, setOpen] = useState<number | null>(null), toast = useToast(), t = useTheme();
  const [remind, setRemind] = useState<boolean | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => { void reminderIsOn().then(setRemind).catch(() => setRemind(false)); }, []);
  /** Face ID, fingerprint or passcode first (D02-11); then the server's own step-up. */
  const guarded = (reason: string, fn: () => Promise<unknown>) => void ctx.run(async () => { if (!(await confirmIdentity(reason))) { toast('Not confirmed. Nothing was changed.'); return; } await fn(); });
  const lists = r ? [...r.safety.blocked.map((p) => ['blocks', 'Blocked', 'Unblock', p] as const), ...r.safety.muted.map((p) => ['mutes', 'Muted', 'Unmute', p] as const)] : [];
  return (
    <Screen>
      <T kind="h1">{`@${ctx.me.handle}`}</T>
      {!r && <Pending failed={failed} what="Your people" retry={reload} />}
      <Panel>
        <T kind="h2">Who sees your cards</T>
        <View style={st.row}>
          <View style={{ flex: 1 }}><Field label="Handle to add" value={add} onChangeText={setAdd} autoCapitalize="none" placeholder="handle" /></View>
          <View style={{ alignSelf: 'flex-end' }}><Btn label="Add" onPress={() => void ctx.run(async () => { const q = add.trim().replace(/^@/, ''); track({ type: 'SEARCH', surface: 'circle', query: q }); await api('POST', '/v1/circle', { handle: q }); setAdd(''); await reload(); toast(`Added @${q}`); })} /></View>
        </View>
        {r?.people.map((p) => (
          <View key={p.id} style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingTop: 10 }]}>
            <View style={{ flex: 1 }}>
              {/* A profile visit (D05-03): opening a person shows what you share and how to mute them. */}
              <Pressable accessibilityRole="button" accessibilityLabel={`@${p.handle}`} accessibilityState={{ expanded: open === p.id }} hitSlop={8}
                onPress={() => { const o = open === p.id ? null : p.id; setOpen(o); if (o !== null) track({ type: 'PROFILE_VISIT', surface: 'circle' }); }}>
                <T style={{ textDecorationLine: 'underline' }}>{`@${p.handle}`}</T>
              </Pressable>
              <T kind="small" muted>{p.seesMe && p.iSee ? 'You see each other' : p.seesMe ? 'Sees your cards' : 'Shares with you'}</T>
              {open === p.id && <View style={{ gap: 6, paddingTop: 6 }}>
                <T kind="small">{p.iSee ? 'Their cards reach your feed.' : 'Their cards do not reach your feed.'}</T>
                <Btn small quiet label="Mute" a11y={`Mute ${p.handle}`} onPress={() => void ctx.run(async () => { await blockOrMute('mutes', p.id); await reload(); toast(`Muted @${p.handle}. They are not told.`); })} />
              </View>}
            </View>
            <Btn small quiet label="Remove" a11y={`Remove ${p.handle}`} onPress={() => void ctx.run(async () => { await api('DELETE', `/v1/circle/${p.id}`); await reload(); })} />
            <Btn small quiet label="Report" a11y={`Report ${p.handle}`} onPress={() => setReporting({ kind: 'USER', id: p.id, what: `@${p.handle}` })} />
            <Btn small quiet label="Block" a11y={`Block ${p.handle}`} onPress={() => void ctx.run(async () => { await blockOrMute('blocks', p.id); await reload(); toast(`Blocked @${p.handle}.`); })} />
          </View>
        ))}
      </Panel>
      {lists.length > 0 && <Panel>
        <T kind="h2">Blocked and muted</T>
        {lists.map(([path, state, verb, p]) => (
          <View key={`${path}${p.id}`} style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingTop: 10 }]}>
            <View style={{ flex: 1 }}><T>{`@${p.handle}`}</T><T kind="small" muted>{state}</T></View>
            <Btn small quiet label={verb} a11y={`${verb} ${p.handle}`} onPress={() => void ctx.run(async () => { await api('DELETE', `/v1/${path}/${p.id}`); await reload(); })} />
          </View>
        ))}
      </Panel>}
      <ReportSheet target={reporting} ctx={ctx} onClose={() => setReporting(null)} />
      <Panel style={{ gap: 0 }}>
        <T kind="h2" style={{ marginBottom: 8 }}>Privacy choices</T>
        {PURPOSES.map(([k, l, d]) => <Toggle key={k} testID={`sw-${k}`} label={l} text={d} value={ctx.me.privacy[k]} disabled={k === 'partner' && ctx.me.gpc} onChange={(v) => void ctx.run(() => ctx.setPrivacy({ [k]: v }))} />)}
        <T kind="small" muted style={{ marginTop: 8 }}>Turning off Personalization deletes your log, drafts and activity.</T>
      </Panel>
      <Panel style={{ gap: 0 }}>
        <Toggle testID="sw-remind" label="Remind me at 9 PM" text="A note on this phone when your drafts open. Nothing is sent to Echo." value={Boolean(remind)} disabled={remind === null}
          onChange={(v) => void ctx.run(async () => { const r = await setReminder(v); setRemind(r === 'ON'); setDenied(r === 'DENIED'); })} />
        {denied && (/* permission denied: say why it did not turn on, beside the switch, and the way to fix it (D03-16) */
          <View testID="remind-denied" accessibilityLiveRegion="polite" style={{ gap: 8, paddingTop: 8 }}>
            <T muted>Notifications are off for Echo on this phone, so the reminder cannot turn on. Allow them in Settings, then try again.</T>
            <Btn quiet testID="open-settings" label="Open Settings" onPress={() => void Linking.openSettings().catch(() => undefined)} />
          </View>
        )}
      </Panel>
      <Appearance />
      {/* ID-01: where this account is signed in, and signing any of it out (after confirming it is you, ASVS 5.0 7.5.2). */}
      {r && r.sessions.length > 0 && <Panel>
        <T kind="h2">Where you are signed in</T>
        {r.sessions.map((x) => (
          <View key={x.id} testID={`signin-${x.id}`} style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingTop: 10 }]}>
            <View style={{ flex: 1 }}><T>{x.label ?? KIND_LABEL[x.kind]}</T><T kind="small" muted>{x.current ? 'This phone' : `Last used ${new Date(x.lastUsedAt).toLocaleDateString()}`}</T></View>
            {!x.current && <Btn small quiet label="Sign out" a11y={`Sign out ${x.label ?? KIND_LABEL[x.kind]}`} onPress={() => guarded('Confirm it is you to sign out a device', async () => {
              await withStepUp(() => api('DELETE', `/v1/auth/sessions/${x.id}`)); await reload(); toast('Signed out there'); })} />}
          </View>
        ))}
        {r.sessions.some((x) => !x.current) && <Btn quiet testID="signout-others" label="Sign out everywhere else" onPress={() => guarded('Confirm it is you to sign out everywhere else', async () => {
          const { ended } = await withStepUp(() => api<{ ended: number }>('POST', '/v1/auth/sessions/revoke-others', {})); await reload();
          toast(ended === 1 ? 'Signed out 1 other session' : `Signed out ${ended} other sessions`); })} />}
      </Panel>}
      <Panel>
        <T kind="h2">Account</T>
        <Btn quiet testID="export" label="Share a copy of my data" onPress={() => guarded('Confirm it is you to export your data', async () => { const data = await withStepUp(() => api('GET', '/v1/export')); await Share.share({ title: 'echo-data.json', message: JSON.stringify(data, null, 2) }); })} />
        <Btn quiet testID="recovery-codes" label="Recovery codes" onPress={() => guarded('Confirm it is you to make new recovery codes', async () => setCodes((await withStepUp(() => api<{ codes: string[] }>('POST', '/v1/auth/recovery', {}))).codes))} />
        <Btn quiet label="Sign out" onPress={() => void ctx.run(ctx.signOut)} />
        <Btn quiet testID="delete-account" label="Delete account" onPress={() => setConfirm(true)} />
        <Btn quiet label="Guidelines and terms" onPress={() => void Linking.openURL(`${API_URL}/guidelines`)} />
        {__DEV__ && <T kind="small" muted testID="perf">{`Start-up (from JavaScript): ${Object.entries(perfMarks()).map(([k, v]) => `${k} ${v} ms`).join(', ') || 'not yet'}`}</T>}
      </Panel>
      <Sheet title="Delete your account?" visible={confirm} onClose={() => setConfirm(false)}>
        <T>This deletes your cards, log, activity and messages. It cannot be undone.</T>
        <View style={st.two}><View style={{ flex: 1 }}><Btn label="Keep account" quiet onPress={() => setConfirm(false)} /></View>
          <View style={{ flex: 1 }}><Btn danger testID="delete-forever" label="Delete forever" onPress={() => guarded('Confirm it is you to delete your account', async () => { await withStepUp(() => api('DELETE', '/v1/me')); setConfirm(false); await ctx.signOut(); toast('Account deleted'); })} /></View></View>
      </Sheet>
      <Sheet title="Your recovery codes" visible={codes !== null} onClose={() => setCodes(null)} scrimCloses={false}>
        <T>If you lose your way in, one of these signs you in. Each works once. They are shown only now, and older codes stop working.</T>
        <View testID="codes">{codes?.map((c) => <Text key={c} selectable style={{ color: t.fg, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'], lineHeight: 30 }}>{c}</Text>)}</View>
        <Btn label="I saved them" onPress={() => setCodes(null)} />
      </Sheet>
    </Screen>
  );
}


const st = StyleSheet.create({
  two: { flexDirection: 'row', gap: 10 },
  three: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  choice: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  reason: { minHeight: 48, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, justifyContent: 'center' },
  linkBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  bubble: { borderRadius: 16, borderTopLeftRadius: 4, paddingHorizontal: 13, paddingVertical: 9, alignSelf: 'flex-start', overflow: 'hidden', fontSize: 15, lineHeight: 22.5 },
  collide: { borderRadius: 22, minHeight: 340, backgroundColor: '#14171c', overflow: 'hidden', justifyContent: 'space-between' },
  input: { flex: 1, minHeight: 48, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46.5 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  cMeta: { color: '#fff', fontSize: 13, fontWeight: '600', padding: 20 },
  cFoot: { padding: 20, gap: 2 },
  // No band behind the words, as the prototype; a shadow keeps them readable over the rings.
  cShadow: { textShadowColor: '#14171c', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  cStat: { color: '#fff', fontSize: 64, lineHeight: 62, fontWeight: '800', letterSpacing: -2 },
  cUnit: { color: '#fff', fontSize: 22, fontWeight: '700' },
  cTitle: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: 6 },
});
