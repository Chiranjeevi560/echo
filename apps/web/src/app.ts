import { COUNTRY_HINT, countryProblem, DEMO_LABEL, DEMO_TIMES, ERROR_TEXT, errorText, HANDLE_HINT, handleProblem, PURPOSES, REPORT_LABELS, REPORT_REASONS, TERMS_VERSION, type Draft, type ModReport, type FeedItem, type Me, type Message, type Privacy, type RecoveryUsed, type SafetyLists, type SignedInSessions } from '../../../packages/shared/src/contracts/api.ts';
import { api, ApiError, explain, passkeyAssert, passkeyRegister, passkeysWork, setTelemetry, track } from './api.ts';

type Item = FeedItem;
interface Explain { count: number; usual: number; unit: string }
type Kid = Node | string | false | null | undefined;

/* DOM helpers. Text is always a text node, so nothing people write is parsed as HTML. */
function h(tag: string, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, String(v));
  }
  e.append(...kids.filter((x): x is Node | string => Boolean(x)));
  return e;
}
const svg = (cls: string, box: string, shapes: [string, Record<string, string | number>][]): SVGElement => {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true');
  for (const [t, a] of shapes) { const c = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) c.setAttribute(k, String(v)); s.append(c); }
  return s;
};
const btn = (label: string, fn: () => unknown, cls = 'btn', more: object = {}) => h('button', { type: 'button', class: cls, onclick: () => void act(fn), ...more }, label);
const $ = (s: string) => document.querySelector<HTMLElement>(s);
let me: Me | null = null, tab = 'tonight', toastT = 0, pulse = false;
// The guard is its own file (see guard.ts); the path is a variable so the bundler leaves the import alone.
const GUARD = '/guard.js', loadGuard = () => import(GUARD) as Promise<typeof import('./guard.ts')>;

/* Appearance: System, Light or Dark, kept on this device only (nothing is sent). Applied before the first paint. */
const THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const;
const store = (k: string, v?: string): string | null => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return null; } };
function applyTheme(): void { const t = store('theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
applyTheme();

function toast(text: string, undo?: () => unknown): void {
  clearTimeout(toastT);
  const t = $('#toast')!;
  t.replaceChildren(h('div', { class: 'toast' }, h('span', {}, text), undo && btn('Undo', () => { t.replaceChildren(); return undo(); }, 'link')));
  toastT = window.setTimeout(() => t.replaceChildren(), undo ? 5000 : 4000);
}
async function act(fn: () => unknown): Promise<void> {
  try { await fn(); } catch (e) {
    if (e instanceof ApiError && e.status === 401 && me) { me = null; setTelemetry(false); await signIn(); }
    if (e instanceof DOMException && e.name === 'NotAllowedError') toast('Passkey cancelled.'); else toast(explain(e));
  }
}
/* Runs an action that needs a recent sign-in, confirming with a passkey first if asked. */
async function withStepUp<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (!(e instanceof ApiError) || e.message !== 'STEP_UP') throw e;
    const m = await api<{ oauth: boolean }>('GET', '/v1/auth/methods');
    try { await passkeyAssert('/v1/auth/stepup/passkey'); } catch (x) { if (m.oauth) location.href = '/v1/auth/oauth/start?stepup=1'; throw x; }
    return fn();
  }
}

function art(n: number): SVGElement {
  const k = Math.max(1, Math.min(n, 12)), step = k > 8 ? 21 : 28;
  // As the prototype: the rings keep their size and the art covers the card, anchored right, whatever its height.
  const s = svg('art', '0 0 350 380', Array.from({ length: k }, (_, i) => ['circle', { cx: 300, cy: 150, r: (i + 1) * step + (k > 8 ? 0.5 : 0), fill: 'none', stroke: '#14171c', 'stroke-opacity': (0.5 - 0.3 * (i + 1) / k).toFixed(2), 'stroke-width': k > 8 ? 7 : 10 }]));
  s.setAttribute('preserveAspectRatio', 'xMaxYMid slice');
  return s;
}
function cardEl(c: { title: string; domain: string; proof: string; explanation: Explain; take?: string | null }, theme = 'rings', cls = ''): HTMLElement {
  const n = c.explanation.count ?? 1;
  return h('div', { class: `card ${theme} d-${c.domain.toLowerCase()} ${cls}` }, art(n),
    h('div', { class: 'meta' }, h('span', { class: 'proof' }, icon(c.proof === 'VERIFIED' ? 'check' : 'hand'), c.proof === 'VERIFIED' ? 'Captured automatically' : 'Logged by hand')),
    h('div', { class: 'stat' }, String(n), h('small', {}, `${c.explanation.unit ?? 'shares'} today`)),
    h('div', { class: 'foot' }, h('div', { class: 'title' }, c.title), c.take && h('div', { class: 'take' }, `“${c.take}”`)));
}

/* Dialogs use the native element, which traps focus. Every sheet has a visible Close button (D03-16), and Close and
   Escape do the same thing: `dismiss`, which is plain closing unless the sheet says what closing means (closing the
   consent sheet is Essential only; closing updated terms signs out). */
const ICONS: Record<string, string> = { tonight: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18', friends: 'M9 6a6 6 0 1 0 0 12 6 6 0 1 0 0-12M15 6a6 6 0 1 0 0 12 6 6 0 1 0 0-12',
  log: 'M4 6h16M4 12h16M4 18h10', you: 'M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21c1-5 4-7 8-7s7 2 8 7', ghost: 'M5 21V11a7 7 0 0 1 14 0v10l-3.5-2.5L12 21l-3.5-2.5zM9.5 11h.01M14.5 11h.01', x: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12l5 5 9-10', hand: 'M12 20V5M6 11l6-6 6 6' };
const icon = (n: string) => svg('i', '0 0 24 24', [['path', { d: ICONS[n]! }]]);
function dialog(title: string, build: (close: () => void) => Kid[], dismiss?: (close: () => void) => unknown, onClose?: () => void): HTMLDialogElement {
  const d = h('dialog', { 'aria-labelledby': 'dlg' }) as HTMLDialogElement;
  const close = () => d.close(), out = () => void act(() => (dismiss ?? close)(close));
  // Close comes last in the DOM, so focus starts on the sheet's content; it is drawn top right.
  // On the local demo server every sheet says "Demo data" too: its backdrop covers the bar (review of Wave 5A, L7).
  d.append(...(me?.demo ? [h('p', { class: 'demo-tag' }, DEMO_LABEL)] : []), h('h2', { id: 'dlg' }, title), ...build(close).filter((x): x is Node | string => Boolean(x)), h('button', { type: 'button', class: 'x', id: 'x', 'aria-label': 'Close', onclick: out }, icon('x')));
  d.addEventListener('cancel', (e) => { e.preventDefault(); out(); });
  d.addEventListener('close', () => { d.remove(); onClose?.(); });
  document.body.append(d);
  d.showModal();
  return d;
}
const field = (id: string, label: string, more: object = {}) => h('label', { for: id }, label, h('input', { id, class: 'field', autocomplete: 'off', ...more }));
const val = (id: string) => ($(`#${id}`) as HTMLInputElement).value.trim();

/* Sign in */
function signupFields(): HTMLElement {
  const region = /-([A-Z]{2})\b/.exec(navigator.language)?.[1] ?? 'IN';
  return h('div', { class: 'stack' }, field('handle', 'Handle', { maxlength: 20, autocapitalize: 'none', spellcheck: 'false', 'aria-describedby': 'handle-note' }),
    h('p', { id: 'handle-note', class: 'muted small', 'aria-live': 'polite' }, HANDLE_HINT),
    field('country', 'Country code', { value: region, maxlength: 2, 'aria-describedby': 'country-note' }),
    h('p', { id: 'country-note', class: 'muted small', 'aria-live': 'polite' }, COUNTRY_HINT),
    h('label', { class: 'check', for: 'adult' }, h('input', { id: 'adult', type: 'checkbox', required: true }), 'I am 18 or older'),
    termsCheck());
}
const termsCheck = () => h('label', { class: 'check', for: 'terms' }, h('input', { id: 'terms', type: 'checkbox', required: true }),
  h('span', {}, 'I agree to the ', h('a', { href: '/guidelines', target: '_blank' }, 'community guidelines'), ' and ', h('a', { href: '/terms', target: '_blank' }, 'terms'),
    '. Echo does not tolerate abuse or objectionable content.'));
/* Says what is wrong under each field while people type, in the same words as the phone app. Returns true when
   everything is fine; with `done`, also reports "too short" and moves focus to the first field that needs work. */
// What people type is never rewritten for them: capitals in a handle get a message with the handle to use.
const CHECKS = [['handle', HANDLE_HINT, handleProblem], ['country', COUNTRY_HINT, countryProblem]] as const;
function showProblem(id: string, hint: string, problem: string | null): void {
  const input = $(`#${id}`) as HTMLInputElement, note = $(`#${id}-note`)!;
  note.textContent = problem ?? hint; note.className = problem ? 'small alert' : 'muted small';
  if (problem) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
}
function checkFields(done: boolean): boolean {
  let first: HTMLInputElement | null = null;
  for (const [id, hint, problem] of CHECKS) {
    const input = $(`#${id}`) as HTMLInputElement | null;
    if (!input) continue;
    const p = problem(input.value, done || input.dataset.left === '1');
    showProblem(id, hint, p);
    if (p && !first) first = input;
  }
  if (done && first) first.focus();
  return !first;
}
function liveChecks(): void {
  for (const [id] of CHECKS) {
    const input = $(`#${id}`) as HTMLInputElement | null;
    if (!input) continue;
    input.addEventListener('input', () => checkFields(false));
    input.addEventListener('blur', () => { input.dataset.left = '1'; checkFields(false); });
  }
}
const signup = () => ({ handle: val('handle'), country: val('country').toUpperCase(), adult: ($('#adult') as HTMLInputElement).checked, terms: TERMS_VERSION });
async function signIn(): Promise<void> {
  const m = await api<{ oauth: boolean; dev: boolean }>('GET', '/v1/auth/methods');
  const finish = location.hash === '#finish';
  const submit = (path: 'passkey' | 'oauth') => async (e: Event) => {
    e.preventDefault();
    if (!checkFields(true)) return;
    await act(async () => {
      const s = signup();
      try {
        if (path === 'oauth') await api('POST', '/v1/auth/oauth/finish', s); else await passkeyRegister(s);
      } catch (err) {
        // A taken handle is shown under the handle field, where the fix is made.
        if (err instanceof ApiError && err.message === 'HANDLE_TAKEN') { showProblem('handle', HANDLE_HINT, ERROR_TEXT.HANDLE_TAKEN ?? null); ($('#handle') as HTMLInputElement).focus(); return; }
        throw err;
      }
      location.hash = '#tonight';
      await boot();
    });
  };
  $('#app')!.replaceChildren(h('main', { class: 'auth' }, h('h1', { class: 'logo' }, 'echo'), h('p', { class: 'lead' }, 'What you are really into, one card a day.'),
    !finish && passkeysWork() && btn('Sign in with a passkey', async () => { await passkeyAssert('/v1/auth/passkey/login/verify'); await boot(); }),
    !finish && m.oauth && h('a', { class: 'btn quiet', href: '/v1/auth/oauth/start' }, 'Continue with your provider'),
    (finish || passkeysWork()) && h('form', { class: 'panel', onsubmit: submit(finish ? 'oauth' : 'passkey') }, h('h2', {}, finish ? 'Finish signing up' : 'New here?'), signupFields(),
      h('button', { class: 'btn', id: 'create' }, finish ? 'Create account' : 'Create account with a passkey')),
    !passkeysWork() && !m.oauth && h('p', {}, 'This browser does not support passkeys. Update it and try again.'),
    !finish && btn('Lost your passkey? Use a recovery code', recover, 'link', { id: 'recover' })));
  liveChecks();
}
function recover(): void {
  dialog('Use a recovery code', (close) => [h('form', { class: 'stack', onsubmit: (e: Event) => { e.preventDefault(); void act(async () => {
    const { codes } = await api<RecoveryUsed>('POST', '/v1/auth/recovery/use', { handle: val('r-handle'), code: val('r-code') }); close(); await boot();
    // ID-02: the old codes and every other sign-in ended; the new codes are shown this once.
    showCodes(codes, 'You are signed in here and signed out everywhere else. Your old recovery codes no longer work: these ten replace them. Keep them somewhere safe, they are shown only now. Then add a new passkey in You.');
  }); } }, field('r-handle', 'Handle', { required: true, autocapitalize: 'none' }), field('r-code', 'Recovery code', { required: true, autocapitalize: 'characters', placeholder: 'XXXX-XXXX-XXXX-XXXX' }),
    h('p', { class: 'muted small' }, 'Each code works once.'), h('div', { class: 'two' }, btn('Cancel', close, 'btn quiet'), h('button', { class: 'btn', id: 'r-go' }, 'Sign in')))]);
}
function showCodes(codes: string[], intro: string): void {
  dialog('Your recovery codes', (close) => [h('p', {}, intro), h('ol', { class: 'codes', id: 'codes' }, ...codes.map((c) => h('li', {}, c))), btn('I saved them', close)]);
}
/* Shown when the terms changed since this person last accepted them. */
function terms(): void {
  dialog('Updated guidelines and terms', (close) => [h('p', {}, 'Please read and accept them to keep using Echo.'),
    h('form', { class: 'stack', onsubmit: (e: Event) => { e.preventDefault(); void act(async () => { await api('POST', '/v1/terms', { version: TERMS_VERSION }); me!.needsTerms = false; close(); if (me!.needsChoice) consent(); }); } },
      termsCheck(), h('button', { class: 'btn', id: 'accept-terms' }, 'Continue'))], async (close) => { close(); await signOut(); toast('Signed out. Accept the updated terms to keep using Echo.'); });
}

/* Consent: three equal choices, nothing pre-selected, none harder to reach than another. */
async function setPrivacy(p: Partial<Privacy>): Promise<void> {
  me!.privacy = await api<Privacy>('PUT', '/v1/privacy', p);
  setTelemetry(me!.privacy.taste && !me!.privacy.ghost);
}
function toggles(get: (k: keyof Privacy) => boolean, set: (k: keyof Privacy, v: boolean) => unknown): HTMLElement {
  return h('ul', { class: 'list' }, ...PURPOSES.map(([k, l, t]) => h('li', {}, h('div', {}, h('b', { id: `l-${k}` }, l), h('p', { class: 'muted small', id: `t-${k}` }, t)),
    h('button', { type: 'button', role: 'switch', class: 'sw', id: `sw-${k}`, 'aria-checked': String(get(k)), 'aria-labelledby': `l-${k}`, 'aria-describedby': `t-${k}`,
      disabled: k === 'partner' && me!.gpc, onclick: (e: Event) => { const b = e.currentTarget as HTMLElement, v = b.getAttribute('aria-checked') !== 'true'; void act(async () => { await set(k, v); b.setAttribute('aria-checked', String(get(k))); }); } }))));
}
function consent(): void {
  const pick: Partial<Privacy> = {};
  const save = async (p: Partial<Privacy>, d: () => void) => { await setPrivacy({ taste: false, ads: false, partner: false, sensitive: false, ...p }); me!.needsChoice = false; d(); await render(); };
  dialog('Your data, your choice', (close) => {
    const more = h('div', { hidden: true }, toggles((k) => Boolean(pick[k]), (k, v) => { pick[k] = v; }), btn('Save choices', () => save(pick, close), 'btn', { id: 'save-choices' }));
    return [h('p', {}, 'Echo can record your activity to make your nightly drafts, choose ads and share with partners. You can change this any time in You.'),
      me!.gpc && h('p', { class: 'note' }, 'Global Privacy Control honored: partner sharing stays off.'),
      h('div', { class: 'three' },
        btn('Essential only', () => save({}, close), 'choice', { id: 'c-essential' }),
        btn('Choose', () => { more.hidden = !more.hidden; }, 'choice', { id: 'c-choose' }),
        btn('Accept all', () => save({ taste: true, ads: true, partner: true }, close), 'choice', { id: 'c-all' })),
      more, h('p', { class: 'muted small' }, 'Accept all does not include sensitive items. Without Personalization, Echo cannot make drafts. Closing this keeps Essential only.')];
  }, (close) => save({}, close));
}

/* Tonight */
let pendingDelete: { id: number; timer: number } | null = null;
async function commitDelete(): Promise<void> {
  if (!pendingDelete) return;
  const { id, timer } = pendingDelete;
  clearTimeout(timer); pendingDelete = null;
  track({ type: 'DRAFT_DELETE', surface: 'tonight' });
  await api('DELETE', `/v1/drafts/${id}`);
}
async function tonight(isStale: () => boolean = () => false): Promise<Kid[]> {
  const p = me!.privacy;
  if (p.ghost) return [h('h1', {}, 'Ghost Mode is on'), h('p', { class: 'muted' }, 'Echo is not recording anything, and drafts are paused.'), btn('Turn off Ghost Mode', ghost)];
  if (!p.taste) return [h('h1', {}, 'No drafts yet'), h('p', { class: 'muted' }, 'Drafts need Personalization, which is off.'), btn('Open privacy choices', () => go('you'))];
  const r = await api<{ open: boolean; posted: boolean; drafts: Draft[] }>('GET', '/v1/drafts');
  if (isStale()) return [];
  if (r.posted) return [h('h1', {}, 'Posted for today'), h('p', { class: 'muted' }, 'One card a day. Unposted drafts are deleted after midnight.'), btn('See friends', () => go('friends'))];
  if (!r.open) return [h('h1', {}, 'Drafts open at 9 PM'), h('p', { class: 'muted' }, 'Only you will see them.'), btn('Share something to Echo', () => go('log'))];
  const ds = r.drafts.filter((d) => d.id !== pendingDelete?.id);
  if (!ds.length) return [h('h1', {}, 'Nothing unusual today'), h('p', { class: 'muted' }, 'Echo makes a draft only when something stands out from your normal.')];
  const top = ds[0]!;
  track({ type: 'DRAFT_OPEN', surface: 'tonight' });
  const el = cardEl(top, 'rings', 'top-card');
  el.append(h('span', { class: 'hint post' }, 'Post'), h('span', { class: 'hint del' }, 'Delete'));
  const del = async () => {
    await commitDelete();
    pendingDelete = { id: top.id, timer: window.setTimeout(() => void act(commitDelete), 5000) };
    await render();
    toast(`Deleted “${top.title}”`, async () => { if (pendingDelete) { clearTimeout(pendingDelete.timer); pendingDelete = null; } await render(); });
  };
  const home = swipe(el, () => compose(top, () => home()), () => void act(del));
  return [h('div', {}, h('h1', {}, ds.length === 1 ? 'Only you can see this' : 'Only you can see these'), h('p', { class: 'muted' }, `${ds.length} ${ds.length === 1 ? 'draft' : 'drafts'}. Post one today, or none.`)),
    h('div', { class: 'deck' }, ...ds.slice(1, 3).map((d, i) => { const c = cardEl(d, 'rings', `u${i + 1}`); c.setAttribute('aria-hidden', 'true'); return c; }).reverse(), el),
    h('div', { class: 'two' }, btn('Delete', del, 'btn quiet', { id: 'b-del' }), btn('Post this one', () => compose(top, () => home()), 'btn', { id: 'b-post' })),
    h('p', { class: 'muted small' }, `Your usual is about ${Math.max(1, Math.round(top.explanation.usual))}. Today it was ${top.explanation.count}.`)];
}
function compose(d: Draft, onCancel: () => void): void {
  let theme = 'rings', posted = false;
  dialog('Post this card', (close) => {
    const view = h('div', {});
    const draw = () => view.replaceChildren(cardEl({ ...d, take: ($('#take') as HTMLInputElement | null)?.value ?? null }, theme));
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Card theme' }, ...['rings', 'stub', 'type'].map((t) => h('button', { type: 'button', 'aria-pressed': String(t === theme), onclick: (e: Event) => {
      theme = t; for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); draw();
    } }, t[0]!.toUpperCase() + t.slice(1))));
    draw();
    return [view, seg, field('take', 'Your one-line take (optional)', { maxlength: 180, oninput: draw }), h('p', { class: 'muted small' }, 'This is your one card for today. People you added will see it.'),
      h('div', { class: 'two' }, btn('Back', close, 'btn quiet'), btn('Post to friends', async () => {
        // Posting a draft deleted a moment ago (inside its undo window) cancels that delete: posting is the newer choice.
        if (pendingDelete?.id === d.id) { clearTimeout(pendingDelete.timer); pendingDelete = null; } else await commitDelete();
        await api('POST', `/v1/drafts/${d.id}/publish`, { theme, take: val('take') });
        track({ type: 'PUBLISH', surface: 'tonight' }); posted = true; pulse = true; close(); go('friends'); toast('Posted to friends');
      }, 'btn', { id: 'publish' }))];
  }, undefined, () => { if (!posted) onCancel(); });
}
/* 1:1 drag with velocity hand-off; grabbing again interrupts it. */
function swipe(el: HTMLElement, right: () => void, left: () => void): () => void {
  let x = 0, v = 0, raf = 0, done = false, drag: { id: number; ox: number; sx: number; live: boolean; hist: [number, number][] } | null = null;
  const paint = () => {
    el.style.transform = `translateX(${x}px) rotate(${x / 24}deg)`;
    (el.querySelector('.post') as HTMLElement).style.opacity = String(Math.max(0, Math.min(1, x / 90)));
    (el.querySelector('.del') as HTMLElement).style.opacity = String(Math.max(0, Math.min(1, -x / 90)));
  };
  const spring = (to: number, damp: number, cb?: () => void) => {
    cancelAnimationFrame(raf);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { x = to; v = 0; paint(); cb?.(); return; }
    const w = 2 * Math.PI / 0.36;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0, now - last) / 1000) / 4; last = now;
      for (let i = 0; i < 4; i++) { v += (-w * w * (x - to) - 2 * damp * w * v) * dt; x += v * dt; }
      paint();
      if (cb && Math.abs(x) >= 430) { cb(); return; }
      if (Math.abs(x - to) < 0.5 && Math.abs(v) < 8) { x = to; v = 0; paint(); cb?.(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  el.addEventListener('pointerdown', (e) => { if (done || e.button) return; cancelAnimationFrame(raf); drag = { id: e.pointerId, ox: e.clientX - x, sx: e.clientX, live: Math.abs(x) > 1, hist: [[e.clientX, e.timeStamp]] }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.hist.push([e.clientX, e.timeStamp]); if (drag.hist.length > 5) drag.hist.shift();
    if (!drag.live) { if (Math.abs(e.clientX - drag.sx) < 8) return; drag.live = true; drag.ox = e.clientX - x; }
    x = e.clientX - drag.ox; paint();
  });
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = drag.hist[0]!, b = drag.hist.at(-1)!, dt = b[1] - a[1];
    v = dt > 0 && e.timeStamp - b[1] < 90 ? (b[0] - a[0]) / dt * 1000 : 0; drag = null;
    const end = x + v / 1000 * 0.99 / 0.01;
    if (e.type === 'pointerup' && end > 130 && x > 20) { done = true; spring(460, 1, right); } else if (e.type === 'pointerup' && end < -130 && x < -20) { done = true; spring(-460, 1, left); } else spring(0, 0.8);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  return () => { done = false; v = 0; spring(0, 1); };
}

/* Report: a reason, an optional note, then a thank-you. Moderators see a copy of what was reported. */
function report(kind: 'CARD' | 'MESSAGE' | 'USER', id: number, what: string): void {
  let reason = '';
  dialog(`Report ${what}`, (close) => [h('div', { class: 'stack', role: 'radiogroup', 'aria-label': 'Reason' }, ...REPORT_REASONS.map((r) => h('label', { class: 'check', for: `r-${r}` },
      h('input', { type: 'radio', name: 'reason', id: `r-${r}`, onchange: () => { reason = r; } }), REPORT_LABELS[r]))),
    field('note', 'Anything else (optional)', { maxlength: 500 }),
    h('div', { class: 'two' }, btn('Cancel', close, 'btn quiet'), btn('Send report', async () => {
      if (!reason) { toast('Pick a reason.'); return; }
      await api('POST', '/v1/reports', { kind, id, reason, note: val('note') }); close(); toast('Thanks. Our team will review it.');
    }, 'btn', { id: 'send-report' }))]);
}
async function blockOrMute(path: 'blocks' | 'mutes', userId: number, who: string): Promise<void> {
  await api('POST', `/v1/${path}`, { userId });
  if (path === 'mutes') track({ type: 'MUTE', surface: 'safety' });
  await render();
  toast(path === 'blocks' ? `Blocked @${who}. They can no longer see your cards or add you.` : `Muted @${who}. They are not told.`);
}

/* Friends */
let seen: IntersectionObserver | null = null;
function observe(el: HTMLElement, entity: number, card: number): void {
  let since = 0, counted = false;
  const base = { surface: 'feed', entity_id: entity, card_id: card };
  seen ??= new IntersectionObserver((es) => es.forEach((e) => e.target.dispatchEvent(new CustomEvent('seen', { detail: e.isIntersecting }))), { threshold: 0.5 });
  el.addEventListener('seen', (e) => {
    if ((e as CustomEvent<boolean>).detail) { since = performance.now(); if (!counted) { counted = true; track({ type: 'IMPRESSION', ...base }); } }
    else if (since) { track({ type: 'DWELL', dwell_ms: Math.round(performance.now() - since), ...base }); since = 0; }
  });
  seen.observe(el);
}
const hidden = new Set<number>();
/** One set of seven rings per person in a collision, placed as the prototype places them (two side by side, a third
 *  above between them, a fourth below), covering the card from its center. */
const COLLIDE_AT = [[90, 130], [260, 130], [175, 60], [175, 210]] as const;
function collisionArt(counts: number[]): SVGElement {
  const s = svg('art', '0 0 350 340', counts.slice(0, 4).flatMap((_c, n) => Array.from({ length: 7 }, (_, k): [string, Record<string, string | number>] =>
    ['circle', { cx: COLLIDE_AT[n]![0], cy: COLLIDE_AT[n]![1], r: (k + 1) * 22 + 0.5, fill: 'none', class: `c${n}`, 'stroke-width': 5, 'stroke-opacity': (1 - (k + 1) * 0.1).toFixed(1) }])));
  s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  return s;
}
async function friends(isStale: () => boolean = () => false): Promise<Kid[]> {
  const { items } = await api<{ items: Item[] }>('GET', '/v1/feed');
  if (isStale()) return [];
  const out = items.filter((i) => !hidden.has(i.entityId)).map((i) => {
    const c = i.cards[0]!, names = i.cards.map((x) => x.who), stack = i.kind === 'COLLISION_STACK', fresh = pulse && i.cards.some((x) => x.mine) ? 'pulse' : '';
    const total = i.cards.reduce((s, x) => s + (x.explanation.count ?? 1), 0);
    const el = h('article', { class: 'post', 'aria-label': `${c.title}, ${names.join(', ')}` },
      h('p', {}, h('b', {}, names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!), stack && ' collided'),
      stack ? h('div', { class: `card collide ${fresh}` }, collisionArt(i.cards.map((x) => x.explanation.count ?? 1)),
        h('div', { class: 'meta' }, h('span', {}, 'Collision'), h('span', {}, 'Last 3 days')),
        h('div', { class: 'foot' }, h('div', { class: 'stat' }, String(names.length), h('small', {}, 'people, one thing')), h('div', { class: 'title' }, c.title), h('div', {}, `${total} between you.`),
          ...i.cards.filter((x) => x.take).map((x) => h('div', { class: 'take' }, `${x.who}: “${x.take}”`)))) : cardEl(c, c.theme, fresh),
      h('div', { class: 'row' }, btn('Thread', () => thread(i.entityId, c.title), 'btn quiet sm', { 'aria-label': `Thread about ${c.title}` }),
        btn('Hide', () => { hidden.add(i.entityId); track({ type: 'HIDE', surface: 'feed', entity_id: i.entityId }); el.remove(); toast('Hidden'); }, 'btn quiet sm', { 'aria-label': `Hide ${c.title}` }),
        ...i.cards.filter((x) => x.mine).map((x) => btn('Delete my card', async () => { await api('DELETE', `/v1/cards/${x.cardId}`); await render(); toast('Deleted'); }, 'btn quiet sm')),
        ...i.cards.filter((x) => !x.mine).flatMap((x) => [
          btn('Report', () => report('CARD', x.cardId, `${x.who}'s card`), 'btn quiet sm', { 'aria-label': `Report ${x.who}'s card` }),
          btn('Mute', () => blockOrMute('mutes', x.userId, x.who), 'btn quiet sm', { 'aria-label': `Mute ${x.who}` }),
          btn('Block', () => blockOrMute('blocks', x.userId, x.who), 'btn quiet sm', { 'aria-label': `Block ${x.who}` })])));
    observe(el, i.entityId, c.cardId);
    return el;
  });
  pulse = false; // the pulse plays once, on the first Friends page after posting
  return [h('h1', {}, 'Friends'), ...out, out.length ? h('p', { class: 'muted small' }, 'That is everyone. One card per friend per day.')
    : h('p', { class: 'muted' }, 'No cards in the last 3 days. Add people in You, and ask them to add you.')];
}
async function thread(entity: number, title: string): Promise<void> {
  track({ type: 'TAP', surface: 'thread', entity_id: entity });
  const list = h('div', { class: 'stack', role: 'log', 'aria-label': 'Messages' });
  const load = async () => {
    const { messages } = await api<{ messages: Message[] }>('GET', `/v1/threads/${entity}`);
    list.replaceChildren(...(messages.length ? messages.map((m) => h('div', { class: 'msg' }, h('b', { class: 'small' }, m.who), h('p', {}, m.body),
      m.who !== 'You' && btn('Report', () => report('MESSAGE', m.id, 'message'), 'link', { 'aria-label': `Report message from ${m.who}` }))) : [h('p', { class: 'muted' }, 'No messages yet.')]));
  };
  await load();
  dialog(title, (close) => [list, h('form', { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); void act(async () => {
    const t = val('msg'); if (!t) return;
    await api('POST', `/v1/threads/${entity}`, { body: t }); ($('#msg') as HTMLInputElement).value = ''; await load();
  }); } }, h('input', { id: 'msg', class: 'field', 'aria-label': 'Message', maxlength: 300, autocomplete: 'off' }), h('button', { class: 'btn' }, 'Send')), btn('Close', close, 'btn quiet')]);
}

/* Log */
async function pendingShare(): Promise<{ url: string; title: string } | null> {
  if (!('caches' in window)) return null;
  const c = await caches.open('share'), r = await c.match('/pending-share');
  if (!r) return null;
  await c.delete('/pending-share');
  return await r.json() as { url: string; title: string };
}
async function log(isStale: () => boolean = () => false): Promise<Kid[]> {
  void loadGuard().catch(() => undefined); // fetched now, so Save does not wait for it
  const s = await pendingShare(), { items } = await api<{ items: { id: number; title: string; proof: string; sensitive: boolean; domain: string }[] }>('GET', '/v1/log');
  if (isStale()) return [];
  return [h('h1', {}, 'Your log'), h('p', { class: 'muted' }, 'Friends never see this.'),
    h('form', { class: 'panel', onsubmit: (e: Event) => { e.preventDefault(); void act(async () => {
      // Checked here first, so a banking page, a medical record or a password never leaves the browser (E-8).
      // The server checks again.
      const item = { url: val('url'), title: val('title') }, g = (await loadGuard()).guardCapture(item);
      if (!g.allowed) { toast(errorText('BLOCKED', g.reason)); return; }
      await api('POST', '/v1/capture', item); track({ type: 'SAVE', surface: 'log' }); await render(); toast('Saved to your log'); }); } },
      h('h2', {}, s ? 'Save this share?' : 'Share to Echo'), field('url', 'Link', { type: 'url', required: true, value: s?.url ?? '', maxlength: 2000 }), field('title', 'Title', { required: true, value: s?.title ?? '', maxlength: 200 }),
      h('button', { class: 'btn', id: 'save' }, 'Save')),
    // One line a capture, as the prototype's log: its kind's color, what it was, and how it was recorded.
    items.length ? h('ul', { class: 'list panel log' }, ...items.map((i) => h('li', {}, h('div', { class: 'row' }, h('span', { class: `dot d-${i.domain.toLowerCase()}` }), h('span', {}, i.title)),
      h('div', { class: 'row' }, h('span', { class: 'muted small' }, i.sensitive ? 'Sensitive' : i.proof === 'VERIFIED' ? 'Captured' : 'Logged'),
        btn('Delete', async () => { await api('DELETE', `/v1/captures/${i.id}`); await render(); }, 'btn quiet sm', { 'aria-label': `Delete ${i.title}` }))))) : h('p', { class: 'muted' }, 'Nothing saved yet.')];
}

/* You */
async function signOut(): Promise<void> { await api('POST', '/v1/auth/logout', {}); me = null; setTelemetry(false); await signIn(); }
async function ghost(): Promise<void> { await setPrivacy({ ghost: !me!.privacy.ghost }); await render(); toast(me!.privacy.ghost ? 'Ghost Mode on. Nothing is recorded.' : 'Ghost Mode off'); }
/* Moderators only: the API refuses everyone else (ADR 0005). */
async function moderation(): Promise<HTMLElement> {
  const { reports } = await api<{ reports: ModReport[] }>('GET', '/v1/ops/reports');
  const decide = (r: ModReport, action: 'ACT' | 'DISMISS') => async () => { await withStepUp(() => api('POST', `/v1/ops/reports/${r.id}`, { action })); await render(); toast(action === 'ACT' ? 'Removed' : 'Dismissed'); };
  return h('section', { class: 'panel', 'aria-label': 'Moderation' }, h('h2', {}, `Reports to review (${reports.length})`),
    reports.length ? h('ul', { class: 'list' }, ...reports.map((r) => h('li', {}, h('div', {}, h('b', {}, `${REPORT_LABELS[r.reason as keyof typeof REPORT_LABELS] ?? r.reason}: ${r.kind.toLowerCase()} by @${r.target ?? 'deleted'}`),
      r.snapshot && h('p', { class: 'small' }, `“${r.snapshot}”`), r.note && h('p', { class: 'muted small' }, `Reporter: ${r.note}`)),
      h('div', { class: 'row' }, btn(r.kind === 'USER' ? 'Action' : 'Remove', decide(r, 'ACT'), 'btn danger sm', { 'aria-label': `Remove reported ${r.kind.toLowerCase()} ${r.id}` }),
        btn('Dismiss', decide(r, 'DISMISS'), 'btn quiet sm', { 'aria-label': `Dismiss report ${r.id}` })))))
      : h('p', { class: 'muted' }, 'Nothing to review.'));
}
const KIND_LABEL = { WEB: 'Web browser', MOBILE: 'Echo app', EXTENSION: 'Echo extension' } as const;
const day = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
async function you(isStale: () => boolean = () => false): Promise<Kid[]> {
  const [{ people }, safety, mod, { sessions }] = await Promise.all([api<{ people: { id: number; handle: string; seesMe: boolean; iSee: boolean }[] }>('GET', '/v1/circle'), api<SafetyLists>('GET', '/v1/safety'),
    me!.moderator ? moderation() : null, api<SignedInSessions>('GET', '/v1/auth/sessions')]);
  const others = sessions.filter((x) => !x.current);
  if (isStale()) return [];
  return [h('h1', {}, `@${me!.handle}`), mod,
    h('section', { class: 'panel', 'aria-label': 'Circle' }, h('h2', {}, 'Who sees your cards'), h('form', { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); void act(async () => {
      const q = val('add').replace(/^@/, ''); track({ type: 'SEARCH', surface: 'circle', query: q }); await api('POST', '/v1/circle', { handle: q }); await render(); toast(`Added @${q}`);
    }); } }, h('input', { id: 'add', class: 'field', 'aria-label': 'Handle to add', placeholder: 'handle', autocapitalize: 'none', autocomplete: 'off' }), h('button', { class: 'btn' }, 'Add')),
      h('ul', { class: 'list' }, ...people.map((p) => h('li', {}, h('div', {}, btn(`@${p.handle}`, () => {
        // A profile visit (D05-03): opening a person shows what you share and how to mute them.
        const d = $(`#who-${p.id}`)!, open = d.hidden; d.hidden = !open;
        $(`[aria-controls="who-${p.id}"]`)?.setAttribute('aria-expanded', String(open));
        if (open) track({ type: 'PROFILE_VISIT', surface: 'circle' });
      }, 'link', { 'aria-controls': `who-${p.id}`, 'aria-expanded': 'false' }), h('p', { class: 'muted small' }, p.seesMe && p.iSee ? 'You see each other' : p.seesMe ? 'Sees your cards' : 'Shares with you'),
        h('p', { id: `who-${p.id}`, class: 'small', hidden: true }, p.iSee ? 'Their cards reach your feed. ' : 'Their cards do not reach your feed. ',
          btn('Mute', () => blockOrMute('mutes', p.id, p.handle), 'link', { 'aria-label': `Mute ${p.handle}` }))),
        h('div', { class: 'row' }, btn('Remove', async () => { await api('DELETE', `/v1/circle/${p.id}`); await render(); }, 'btn quiet sm', { 'aria-label': `Remove ${p.handle}` }),
          btn('Report', () => report('USER', p.id, `@${p.handle}`), 'btn quiet sm', { 'aria-label': `Report ${p.handle}` }),
          btn('Block', () => blockOrMute('blocks', p.id, p.handle), 'btn quiet sm', { 'aria-label': `Block ${p.handle}` })))))),
    (safety.blocked.length || safety.muted.length) ? h('section', { class: 'panel', 'aria-label': 'Blocked and muted' }, h('h2', {}, 'Blocked and muted'),
      h('ul', { class: 'list' }, ...[...safety.blocked.map((p) => ['blocks', 'Blocked', 'Unblock', p] as const), ...safety.muted.map((p) => ['mutes', 'Muted', 'Unmute', p] as const)].map(([path, state, verb, p]) =>
        h('li', {}, h('div', {}, `@${p.handle}`, h('p', { class: 'muted small' }, state)), btn(verb, async () => { await api('DELETE', `/v1/${path}/${p.id}`); await render(); }, 'btn quiet sm', { 'aria-label': `${verb} ${p.handle}` }))))) : null,
    h('section', { class: 'panel', 'aria-label': 'Privacy' }, h('h2', {}, 'Privacy choices'), me!.gpc && h('p', { class: 'note' }, 'Global Privacy Control honored: partner sharing stays off.'),
      toggles((k) => me!.privacy[k], async (k, v) => { await setPrivacy({ [k]: v }); for (const [p] of PURPOSES) $(`#sw-${p}`)?.setAttribute('aria-checked', String(me!.privacy[p])); }),
      h('p', { class: 'muted small' }, 'Turning off Personalization deletes your log, drafts and activity.')),
    h('section', { class: 'panel', 'aria-label': 'Appearance' }, h('h2', {}, 'Appearance'), h('div', { class: 'three', role: 'group', 'aria-label': 'Appearance' },
      ...THEMES.map(([k, l]) => h('button', { type: 'button', class: 'choice', id: `look-${k}`, 'aria-pressed': String((store('theme') ?? 'system') === k), onclick: (e: Event) => {
        store('theme', k); applyTheme();
        for (const b of (e.currentTarget as HTMLElement).parentElement!.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      } }, l)))),
    // ID-01: where this account is signed in, and signing any of it out (after a fresh sign-in, ASVS 5.0 7.5.2).
    h('section', { class: 'panel', 'aria-label': 'Where you are signed in' }, h('h2', {}, 'Where you are signed in'),
      h('ul', { class: 'list', id: 'signins' }, ...sessions.map((x) => h('li', {}, h('div', {}, x.label ?? KIND_LABEL[x.kind], h('p', { class: 'muted small' }, x.current ? 'This device' : `Last used ${day(x.lastUsedAt)}`)),
        x.current ? null : btn('Sign out', async () => { await withStepUp(() => api('DELETE', `/v1/auth/sessions/${x.id}`)); await render(); toast('Signed out there'); }, 'btn quiet sm',
          { 'aria-label': `Sign out ${x.label ?? KIND_LABEL[x.kind]}` })))),
      others.length > 0 && btn('Sign out everywhere else', async () => {
        const { ended } = await withStepUp(() => api<{ ended: number }>('POST', '/v1/auth/sessions/revoke-others', {})); await render();
        toast(ended === 1 ? 'Signed out 1 other session' : `Signed out ${ended} other sessions`);
      }, 'btn quiet', { id: 'signout-others' })),
    h('section', { class: 'panel', 'aria-label': 'Account' }, h('h2', {}, 'Account'),
      btn('Download my data', async () => {
        const data = await withStepUp(() => api('GET', '/v1/export')), a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: 'echo-data.json' }) as HTMLAnchorElement;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }, 'btn quiet'),
      btn('Connect browser extension', async () => {
        const { token } = await withStepUp(() => api<{ token: string }>('POST', '/v1/extension/token', {}));
        dialog('Extension code', (close) => [h('p', {}, 'Paste this into the extension’s options. It is shown once.'), h('input', { class: 'field', readonly: true, value: token, 'aria-label': 'Extension code' }), btn('Done', close)]);
      }, 'btn quiet'),
      passkeysWork() && btn('Add a passkey', async () => { await withStepUp(() => passkeyRegister({}, 'add')); toast('Passkey added'); }, 'btn quiet'),
      btn('Recovery codes', async () => {
        const { codes } = await withStepUp(() => api<{ codes: string[] }>('POST', '/v1/auth/recovery', {}));
        showCodes(codes, 'If you lose every passkey, one of these signs you in. Each works once. Keep them somewhere safe: they are shown only now, and any older codes no longer work.');
      }, 'btn quiet'),
      btn('Sign out', signOut, 'btn quiet'),
      btn('Delete account', () => { dialog('Delete your account?', (close) => [h('p', {}, 'This deletes your cards, log, activity and messages. It cannot be undone.'), h('div', { class: 'two' }, btn('Keep account', close, 'btn quiet'),
        btn('Delete forever', async () => { await withStepUp(() => api('DELETE', '/v1/me')); close(); me = null; setTelemetry(false); await signIn(); toast('Account deleted'); }, 'btn danger'))]); }, 'btn quiet'))];
}

/* Shell */
const TABS: Record<string, [string, (isStale: () => boolean) => Promise<Kid[]>]> = { tonight: ['Tonight', tonight], friends: ['Friends', friends], log: ['Log', log], you: ['You', you] };
function go(t: string): void { if (location.hash === `#${t}`) void act(render); else location.hash = `#${t}`; }
let turn = 0;
async function render(): Promise<void> {
  if (!me) return;
  // isStale tells a tab, once its data arrives, that a newer render has started, so it skips building a page
  // nobody will see; that wasted work would otherwise land in the frame after the person's next tap.
  const mine = ++turn;
  // Designed states (D03-16): a loading page while the first data comes, and a page that says what failed with a way
  // to try again, worded for being offline when there is no connection, instead of an empty screen and a toast.
  if (!$('#main')) shell(h('main', { id: 'main', tabindex: '-1', 'aria-busy': 'true' }, h('p', { class: 'muted', role: 'status' }, 'Loading…')));
  let kids: Kid[];
  try { kids = await TABS[tab]![1](() => mine !== turn); } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw e;
    const off = e instanceof ApiError && e.message === 'OFFLINE';
    kids = [h('div', { class: 'state', role: 'alert' }, h('h1', {}, off ? 'You are offline' : `${TABS[tab]![0]} did not load`),
      h('p', { class: 'muted' }, off ? 'This page loads again when you are back online. Nothing you saved is lost.' : explain(e)), btn('Try again', render, 'btn', { id: 'retry' }))];
  }
  if (mine !== turn || !me) return;
  seen?.takeRecords();
  const main = h('main', { id: 'main', tabindex: '-1' }, ...kids);
  let deep = 0;
  main.addEventListener('scroll', () => { const p = Math.round(100 * (main.scrollTop + main.clientHeight) / main.scrollHeight); if (p >= deep + 25) { deep = p - p % 25; track({ type: 'SCROLL', surface: tab, scroll_pct: Math.min(100, p) }); } }, { passive: true });
  shell(main);
}
/* Local demo server only: a label on every screen it fills, and the "Before 9 PM / At 9 PM" switch. */
function demoBar(): HTMLElement | null {
  const d = me!.demo;
  if (!d) return null;
  return h('div', { class: 'demo', id: 'demo' }, h('strong', { role: 'status' }, DEMO_LABEL),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Demo time' }, ...DEMO_TIMES.map(([at, label]) => h('button', { type: 'button', 'aria-pressed': String(d.at === at),
      onclick: () => void act(async () => { await api('PUT', '/v1/demo/clock', { at }); d.at = at; await render(); }) }, label))));
}
function shell(main: HTMLElement): void {
  const bar = demoBar();
  $('#app')!.replaceChildren(h('header', {}, h('span', { class: 'logo' }, 'echo'), h('button', { type: 'button', class: 'btn quiet sm', id: 'ghost', 'aria-pressed': String(me!.privacy.ghost), onclick: () => void act(ghost) }, icon('ghost'), me!.privacy.ghost ? 'Ghost on' : 'Ghost')),
    ...(bar ? [bar] : []), main, h('nav', { 'aria-label': 'Main' }, ...Object.entries(TABS).map(([k, [l]]) => h('a', { href: `#${k}`, id: `n-${k}`, 'aria-current': k === tab ? 'page' : null }, icon(k), l))));
}
async function route(): Promise<void> {
  const t = location.hash.slice(1);
  tab = TABS[t] ? t : 'tonight';
  // Show the tap at once (INP): the next frame marks the new tab and dims the old page, instead of painting nothing
  // until the new tab's data arrives. A frame without visible change does not count as a response.
  for (const a of document.querySelectorAll('nav a')) if (a.id === `n-${tab}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  const old = $('#main');
  old?.setAttribute('aria-busy', 'true');
  track({ type: 'TAP', surface: tab });
  try { await render(); } finally { old?.removeAttribute('aria-busy'); }
}
async function boot(): Promise<void> {
  try { me = await api<Me>('GET', '/v1/me'); } catch (e) {
    if (e instanceof ApiError && e.status === 401) return signIn();
    $('#app')!.replaceChildren(h('main', { class: 'auth' }, h('h1', { class: 'logo' }, 'echo'), h('p', {}, explain(e)), btn('Try again', boot)));
    return;
  }
  setTelemetry(me.privacy.taste && !me.privacy.ghost);
  track({ type: 'SESSION_START', surface: 'app' });
  await route();
  if (me.needsTerms) terms(); else if (me.needsChoice) consent();
}
addEventListener('hashchange', () => void act(route));
addEventListener('online', () => { if (me && $('#retry')) void act(render); });
addEventListener('pagehide', () => { if (pendingDelete) void fetch(`/v1/drafts/${pendingDelete.id}`, { method: 'DELETE', keepalive: true }); });
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js', { type: 'module' }).catch(() => undefined);
void act(boot);
