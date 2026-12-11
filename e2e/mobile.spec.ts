// Drives the Expo app's web build against the real API and a throwaway Postgres.
// Native-only parts (keychain, haptics, the native gesture recognizer) are not covered here.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import { startPg } from '../db/test/pg.ts';
import { appendReport } from '../scripts/report.ts';
import { CARD_PARTS, CARD_TOLERANCE, comparer, hideText, limit, pixelDiff, prototype, TOLERANCE } from './fidelity.ts';
import { secretsIn } from './secrets.ts';
import { buildServer } from '../apps/api/src/infrastructure/http/server.ts';

const ROOT = fileURLToPath(new URL('../apps/mobile/dist-web', import.meta.url)), PORT = 4174, ORIGIN = `http://localhost:${PORT}`, BIG: [number, number] = [100_000, 60];
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json' };
let db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, api: ReturnType<typeof buildServer>, web: FastifyInstance, n = 0;
test.beforeAll(async () => {
  db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner');
  api = buildServer({ pool, origin: ORIGIN, devAuth: true, now: () => new Date('2026-12-02T15:30:00Z'), limits: { auth: BIG, read: BIG, write: BIG, capture: BIG, events: BIG, account: BIG } });
  web = Fastify();
  web.addContentTypeParser('application/json', { parseAs: 'string' }, (_r, b, d) => d(null, b));
  // Same origin as the page, so the test needs no CORS. API calls go straight into the real server.
  web.all('/v1/*', async (req, rep) => {
    const r = await api.inject({ method: req.method as 'GET', url: req.url, headers: req.headers as Record<string, string>, ...(req.body ? { payload: req.body as string } : {}) });
    return rep.code(r.statusCode).headers({ 'content-type': String(r.headers['content-type'] ?? 'application/json') }).send(r.rawPayload);
  });
  web.get('/*', async (req, rep) => {
    const p = normalize(join(ROOT, decodeURIComponent(req.url.split('?')[0]!)));
    const f = p.startsWith(ROOT) && existsSync(p) && statSync(p).isFile() ? p : join(ROOT, 'index.html');
    return rep.type(MIME[extname(f)] ?? 'application/octet-stream').send(readFileSync(f));
  });
  await web.listen({ port: PORT, host: 'localhost' });
});
test.afterAll(async () => { await web?.close(); await api?.close(); await pool?.end(); await owner?.end(); db?.stop(); });

// Every window a test opens is closed after it, so no open connection can hold up the server's shutdown.
const contexts: BrowserContext[] = [];
const track = async (c: Promise<BrowserContext>): Promise<BrowserContext> => { const x = await c; contexts.push(x); return x; };
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });
async function open(browser: Browser, opts: object = {}): Promise<Page> {
  const p = await (await track(browser.newContext({ viewport: { width: 390, height: 844 }, ...opts }))).newPage();
  const bad: string[] = [];
  p.on('pageerror', (e) => bad.push(e.message));
  (p as Page & { bad: string[] }).bad = bad;
  await p.goto(ORIGIN);
  return p;
}
const clean = (p: Page) => expect((p as Page & { bad: string[] }).bad).toEqual([]);
async function signUp(p: Page, choice: 'c-essential' | 'c-all' = 'c-all'): Promise<string> {
  const handle = `m_${++n}`;
  await p.getByLabel('Handle').fill(handle);
  await p.getByTestId('adult').click(); await p.getByTestId('terms').click();
  await p.getByTestId('create').click();
  await p.getByTestId(choice).click();
  await expect(p.getByTestId('c-all')).toHaveCount(0);
  return handle;
}
const call = (p: Page, method: string, path: string, body?: object) => p.evaluate(async ([m, u, b]) => (await fetch(u as string, { method: m as string,
  headers: { authorization: `Bearer ${localStorage.getItem('echo-token')}`, ...(b ? { 'content-type': 'application/json' } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) })).status, [method, path, body ?? null] as const);
async function obsess(p: Page): Promise<void> {
  for (let i = 0; i < 6; i++) await call(p, 'POST', '/v1/capture', { url: `https://open.spotify.com/track/w${i}`, title: `W ${i}` });
  for (let i = 0; i < 7; i++) await call(p, 'POST', '/v1/capture', { url: 'https://open.spotify.com/track/husn', title: 'Husn' });
  await p.reload();
}
async function drag(p: Page, dx: number): Promise<void> {
  const b = (await p.getByTestId('top-card').boundingBox())!;
  await p.mouse.move(b.x + b.width / 2, b.y + 150); await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + dx, b.y + 150, { steps: 12 }); await p.mouse.up();
}
async function axe(p: Page, where: string): Promise<void> {
  // React Native Web's Modal wraps our dialog in a role-less div carrying aria-modal. That wrapper exists only
  // in the web build, and our own dialog inside it has role=dialog, so it is left out of the scan.
  // Judge a settled page: a sheet still fading in (its spring runs in JavaScript, not as a CSS animation) would be
  // scanned at half opacity.
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid=sheet]')].every((e) => getComputedStyle(e).opacity === '1'));
  const r = await new AxeBuilder({ page: p }).exclude('div[aria-modal]:not([role])').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  appendReport('axe', { app: 'mobile-web', where, engine: p.context().browser()?.browserType().name(), rules: r.passes.length, violations: r.violations.map((v) => v.id) });
  expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((x) => `${x.target.join(' ')} ${x.html.slice(0, 200)}`).join(' | ')}`)).toEqual([]);
}

test('sign up, consent choices are equal and unselected', async ({ browser }) => {
  const p = await open(browser);
  await axe(p, 'sign in');
  await expect(p.getByTestId('create')).toBeDisabled();
  await p.getByLabel('Handle').fill(`m_${++n}`); await p.getByTestId('adult').click();
  await expect(p.getByTestId('create')).toBeDisabled(); // terms not accepted yet
  await p.getByTestId('terms').click(); await p.getByTestId('create').click();
  const boxes = await Promise.all(['c-essential', 'c-choose', 'c-all'].map((id) => p.getByTestId(id).boundingBox()));
  for (const b of boxes) { expect(Math.round(b!.height)).toBe(Math.round(boxes[0]!.height)); expect(Math.round(b!.width)).toBe(Math.round(boxes[0]!.width)); expect(b!.height).toBeGreaterThanOrEqual(44); }
  await axe(p, 'consent');
  await p.getByTestId('c-choose').click();
  expect(await p.getByRole('switch', { checked: true }).count()).toBe(0);
  await p.getByTestId('c-essential').click();
  await expect(p.getByText('Drafts need Personalization, which is off.')).toBeVisible();
  await clean(p);
});
test('drag to post, collide, and talk', async ({ browser }) => {
  const a = await open(browser), b = await open(browser);
  const ha = await signUp(a), hb = await signUp(b);
  for (const [p, other] of [[a, hb], [b, ha]] as const) { await obsess(p); await call(p, 'POST', '/v1/circle', { handle: other }); }
  for (const p of [a, b]) {
    await expect(p.getByTestId('top-card')).toBeVisible();
    await expect(p.getByTestId('top-card')).toContainText('7');
    await drag(p, 20); await expect(p.getByTestId('publish')).toHaveCount(0);
    await drag(p, 260); await expect(p.getByTestId('publish')).toBeVisible();
    await p.getByRole('radio', { name: 'Stub' }).click();
    await p.getByLabel('Your one-line take (optional)').fill('<b>loud</b>');
    await axe(p, 'compose');
    await p.getByTestId('publish').click();
    await expect(p.getByRole('heading', { name: 'Friends' })).toBeVisible();
  }
  await b.reload(); await b.getByTestId('n-friends').click();
  await expect(b.getByText('collided')).toBeVisible();
  await expect(b.getByText(`${ha}: “<b>loud</b>”`)).toBeVisible();
  await axe(b, 'friends');
  await b.getByRole('button', { name: 'Thread about Husn' }).click();
  await b.getByLabel('Message', { exact: true }).fill('same'); await b.getByRole('button', { name: 'Send' }).click();
  await expect(b.getByText('same', { exact: true })).toBeVisible();
  await a.reload(); await a.getByTestId('n-friends').click(); await a.getByRole('button', { name: 'Thread about Husn' }).click();
  await expect(a.getByText('same', { exact: true })).toBeVisible();
  await clean(a); await clean(b);
});
test('drag to delete, undo, then delete for good', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p); await obsess(p);
  await expect(p.getByTestId('top-card')).toBeVisible();
  await drag(p, -260);
  await p.getByRole('button', { name: 'Undo' }).click();
  await expect(p.getByTestId('top-card')).toBeVisible();
  await p.getByTestId('b-del').click();
  await expect(p.getByText('Nothing unusual today')).toBeVisible();
  await expect.poll(async () => (await owner.query('SELECT 1 FROM app.draft_inbox JOIN app.users USING (user_id) WHERE handle=$1', [h])).rowCount, { timeout: 9000 }).toBe(0);
  await clean(p);
});
test('log blocks bank pages, Ghost Mode stops saving, privacy switches work', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p);
  await p.getByTestId('n-log').click();
  await p.getByLabel('Link or shared text').fill('Espresso by Sabrina Carpenter https://open.spotify.com/track/e1?si=x'); await p.getByTestId('save').click();
  await expect(p.getByText('Saved to your log')).toBeVisible(); await expect(p.getByText('Espresso by Sabrina Carpenter')).toBeVisible();
  await p.getByLabel('Link or shared text').fill('https://mybank.com/a'); await p.getByLabel('Title (if it is not in the text)').fill('Statement'); await p.getByTestId('save').click();
  await expect(p.getByText('Blocked: this looks like a banking or payment page. Nothing was stored.')).toBeVisible();
  await p.getByTestId('ghost').click(); await expect(p.getByTestId('ghost')).toHaveText('Ghost on');
  await p.getByLabel('Link or shared text').fill('https://youtu.be/abcdef1'); await p.getByLabel('Title (if it is not in the text)').fill('V'); await p.getByTestId('save').click();
  await expect(p.getByText('Ghost Mode is on, so nothing was saved.')).toBeVisible();
  await p.getByTestId('n-you').click();
  await p.getByRole('switch', { name: 'Personalized ads' }).click();
  await expect.poll(async () => (await owner.query('SELECT ads_consent a FROM app.users WHERE handle=$1', [h])).rows[0].a).toBe(false);
  await axe(p, 'you');
  await clean(p);
});
test('telemetry is sent with consent and stops in Ghost Mode', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p); await obsess(p);
  await p.getByTestId('b-post').click(); await p.getByTestId('publish').click();
  // Wait for the feed to show the card, so its impression is sent before leaving (CI run 46875783023 raced here).
  await expect(p.getByRole('button', { name: 'Delete my card' })).toBeVisible();
  await p.getByTestId('n-you').click();
  const types = async () => (await owner.query('SELECT type FROM app.user_behavior_events JOIN app.users USING (user_id) WHERE handle=$1', [h])).rows.map((r) => r.type);
  await expect.poll(types, { timeout: 15_000 }).toEqual(expect.arrayContaining(['SESSION_START', 'DRAFT_OPEN', 'PUBLISH', 'IMPRESSION', 'DWELL', 'TAP']));
  await p.getByTestId('ghost').click(); await expect(p.getByTestId('ghost')).toHaveText('Ghost on');
  const before = (await types()).length;
  for (const t of ['n-friends', 'n-log', 'n-tonight']) await p.getByTestId(t).click();
  await p.waitForTimeout(11_000);
  expect((await types()).length).toBe(before);
});
test('dark mode and small screens are readable', async ({ browser }) => {
  const p = await open(browser, { colorScheme: 'dark', viewport: { width: 320, height: 640 } }); await signUp(p); await obsess(p);
  for (const t of ['n-tonight', 'n-friends', 'n-log', 'n-you']) {
    await p.getByTestId(t).click(); await p.waitForTimeout(200);
    await axe(p, `${t} dark`);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  await p.screenshot({ path: 'test-results/mobile/you-dark.png' });
  await p.getByTestId('n-tonight').click(); await p.screenshot({ path: 'test-results/mobile/tonight-dark.png' });
});

test('report, mute and block from the feed', async ({ browser }) => {
  const a = await open(browser), b = await open(browser);
  const ha = await signUp(a), hb = await signUp(b);
  await obsess(a); await call(a, 'POST', '/v1/circle', { handle: hb }); await call(b, 'POST', '/v1/circle', { handle: ha });
  await a.getByTestId('b-post').click(); await a.getByTestId('publish').click();
  await b.reload(); await b.getByTestId('n-friends').click();
  await b.getByRole('button', { name: `Report ${ha}'s card` }).click();
  await expect(b.getByTestId('send-report')).toBeDisabled();
  await b.getByRole('radio', { name: 'Spam' }).click(); await b.getByTestId('send-report').click();
  await expect(b.getByText('Thanks. Our team will review it.')).toBeVisible();
  expect((await owner.query('SELECT reason FROM app.reports r JOIN app.users u ON u.user_id = r.reporter_id WHERE u.handle=$1', [hb])).rows).toEqual([{ reason: 'SPAM' }]);
  await b.getByRole('button', { name: `Mute ${ha}` }).click();
  await expect(b.getByText('No cards in the last 3 days.', { exact: false })).toBeVisible();
  await b.getByTestId('n-you').click();
  await expect(b.getByText('Muted', { exact: true })).toBeVisible();
  await axe(b, 'you with lists');
  await b.getByRole('button', { name: `Block ${ha}` }).click();
  await expect(b.getByText('Blocked', { exact: true })).toBeVisible();
  expect(await call(a, 'POST', '/v1/circle', { handle: hb })).toBe(404);
  await clean(a); await clean(b);
});

test('delete account works after the session is no longer fresh', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p);
  await owner.query("UPDATE app.sessions s SET auth_at = now() - interval '1 hour' FROM app.users u WHERE u.user_id = s.user_id AND u.handle = $1", [h]);
  await p.getByTestId('n-you').click();
  await p.getByTestId('delete-account').click();
  await p.getByTestId('delete-forever').click();
  await expect(p.getByTestId('create')).toBeVisible();
  expect((await owner.query('SELECT 1 FROM app.users WHERE handle = $1', [h])).rowCount).toBe(0);
  await clean(p);
});
test('recovery codes sign you back in on the phone', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p, 'c-essential');
  await p.getByTestId('n-you').click();
  await p.getByTestId('recovery-codes').click();
  const codes = (await p.getByTestId('codes').innerText()).split(/\s+/).filter(Boolean);
  expect(codes).toHaveLength(10);
  await axe(p, 'codes');
  await p.getByRole('button', { name: 'I saved them' }).click();
  await p.getByRole('button', { name: 'Sign out' }).click();
  await p.getByTestId('recover').click();
  await p.getByLabel('Handle', { exact: true }).last().fill(h); await p.getByRole('textbox', { name: 'Recovery code' }).fill(codes[0]!);
  await p.getByTestId('recover-go').click();
  const fresh = (await p.getByTestId('new-codes').innerText()).split(/\s+/).filter(Boolean); // ID-02
  expect(fresh).toHaveLength(10); expect(fresh).not.toContain(codes[0]);
  await p.getByTestId('saved-codes').click();
  await expect(p.getByTestId('n-you')).toBeVisible();
  await p.getByTestId('n-you').click();
  await expect(p.getByRole('heading', { name: `@${h}` })).toBeVisible();
  await clean(p);
});
test('updated terms are asked for again on the phone', async ({ browser }) => {
  const p = await open(browser), h = await signUp(p);
  await owner.query('UPDATE app.users SET terms_version = 0 WHERE handle = $1', [h]);
  await p.reload();
  await expect(p.getByTestId('accept-terms')).toBeDisabled();
  await axe(p, 'terms');
  await p.getByTestId('terms').click(); await p.getByTestId('accept-terms').click();
  await expect(p.getByTestId('accept-terms')).toHaveCount(0);
  expect((await owner.query('SELECT terms_version FROM app.users WHERE handle = $1', [h])).rows[0].terms_version).toBe(1);
  await clean(p);
});

test('phone: saves, mutes and profile visits are sent with a session id, and changes carry idempotency keys', async ({ browser }) => {
  const p = await open(browser), q = await open(browser);
  const me = await signUp(p), them = await signUp(q);
  await call(p, 'POST', '/v1/circle', { handle: them }); await call(q, 'POST', '/v1/circle', { handle: me });
  await p.getByTestId('n-log').click();
  await p.getByLabel('Link or shared text').fill('https://youtu.be/abcdef8'); await p.getByLabel('Title (if it is not in the text)').fill('Clip');
  await p.getByTestId('save').click();
  await expect(p.getByText('Saved to your log')).toBeVisible();
  await p.reload(); await p.getByTestId('n-you').click();
  await p.getByRole('button', { name: `@${them}` }).click();
  await p.getByRole('button', { name: `Mute ${them}` }).click();
  await expect(p.getByText(`Muted @${them}`)).toBeVisible();
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const id = Number((await owner.query('SELECT user_id FROM app.users WHERE handle=$1', [me])).rows[0].user_id);
  await expect.poll(async () => (await owner.query("SELECT array_agg(DISTINCT type ORDER BY type) t FROM app.user_behavior_events WHERE user_id=$1 AND type IN ('SAVE','MUTE','PROFILE_VISIT')", [id])).rows[0].t, { timeout: 15_000 })
    .toEqual(['MUTE', 'PROFILE_VISIT', 'SAVE']);
  expect((await owner.query('SELECT count(*)::int n FROM app.user_behavior_events WHERE user_id=$1 AND client_session IS NULL', [id])).rows[0].n).toBe(0);
  expect((await owner.query("SELECT count(*)::int n FROM app.idempotency_keys WHERE user_id=$1 AND route IN ('POST /v1/capture','POST /v1/mutes')", [id])).rows[0].n).toBe(2);
  clean(p);
});

/* Screenshot comparison against the prototype (D03-15, ADR 0013 §1), through the phone app's web build: the draft card
   and the floating tab bar, in light and dark, with the same measure as the web app. */
for (const scheme of ['light', 'dark'] as const) {
  test(`phone matches the prototype in ${scheme} mode: draft card and tab bar`, async ({ browser }) => {
    const size = { viewport: { width: 390, height: 820 }, colorScheme: scheme };
    const proto = await prototype(browser, size);
    const app = await open(browser, size); await signUp(app); await obsess(app); // seven plays of one song, like the prototype's first draft
    await app.getByTestId('top-card').waitFor();
    await hideText(app);
    for (const pg of [proto, app]) await pg.mouse.move(0, 0);
    const pairs: [string, string, string][] = [['draft card', '.deck .top-card', '[data-testid=top-card]'], ['tab bar', '.nav', '[data-testid=tabbar]']];
    const scores: Record<string, number> = {};
    for (const [name, ps, as] of pairs) {
      const [x, y] = [await proto.locator(ps).screenshot({ animations: 'disabled' }), await app.locator(as).screenshot({ animations: 'disabled' })];
      scores[name] = +(await pixelDiff(browser, x, y)).toFixed(4);
    }
    await proto.emulateMedia({ colorScheme: scheme === 'light' ? 'dark' : 'light' });
    const control = await pixelDiff(browser, await proto.locator('.nav').screenshot(), await app.locator('[data-testid=tabbar]').screenshot());
    appendReport('fidelity', { app: 'phone', scheme, scores, control: +control.toFixed(4), tolerance: { 'draft card': CARD_TOLERANCE, 'tab bar': TOLERANCE } });
    expect(control).toBeGreaterThan(TOLERANCE * 5);
    for (const [name, v] of Object.entries(scores)) expect(v, `${name} differs from the prototype in ${scheme}`).toBeLessThanOrEqual(name === 'draft card' ? CARD_TOLERANCE : TOLERANCE);
  });
}

/* Every prototype screen and sheet the phone app has (D03-15, Wave 5A), through its web build, in light and dark.
   Not compared: the share-card sheet, the You page's calendar, Taste Twin and sources (not built), and switches,
   which on a phone are the platform's own control (Apple HIG, Material), not the prototype's drawing of one. */
const PHONE_NOT_BUILT = ['share-card sheet', 'You: calendar', 'You: Taste Twin', 'You: sources', 'switches: the platform control'] as const;
for (const scheme of ['light', 'dark'] as const) {
  test(`phone: every screen and sheet matches the prototype in ${scheme} mode`, async ({ browser }) => {
    test.setTimeout(240_000);
    const size = { viewport: { width: 390, height: 844 }, colorScheme: scheme, reducedMotion: 'reduce' as const };
    const proto = await prototype(browser, size);
    await proto.addStyleTag({ content: '#toast{display:none}' }); // its toasts would cover what is compared
    const act = (sel: string) => proto.evaluate((x) => (document.querySelector(x) as HTMLElement).click(), sel);
    const scores: Record<string, number> = {}, contrast: Record<string, number> = {}, compare = comparer(browser, proto, scores, contrast);
    const id = (t: string) => `[data-testid=${t}]`, hide = hideText;
    const capture = async (p: Page, url: string, title: string, times = 1) => { for (let i = 0; i < times; i++) await call(p, 'POST', '/v1/capture', { url, title }); };
    // Tonight with three drafts in the prototype's three colors, then the compose sheet.
    const a = await open(browser, size); await signUp(a);
    for (const u of ['https://open.spotify.com/track/', 'https://www.netflix.com/title/', 'https://www.goodreads.com/book/show/']) {
      for (let i = 0; i < 6; i++) await capture(a, `${u}w${i}`, `W ${i}`);
      await capture(a, `${u}x`, 'X', 7);
    }
    await a.reload(); await a.getByTestId('top-card').waitFor(); await hide(a);
    await compare('Tonight: draft deck', '.deck', a, id('deck'));
    await compare('Tonight: Delete and Post', '.main .choices', a, id('tonight-actions'));
    await act('#b-post'); await a.getByTestId('b-post').click(); await a.getByTestId('compose-card').waitFor();
    await compare('Compose: preview card', '#preview .card', a, id('compose-card'));
    await compare('Compose: theme choice', '.sheet .seg', a, id('themes'));
    await compare('Compose: take field', '#take', a, id('take'), true);
    await compare('Compose: Back and Post', '.sheet .choices', a, id('compose-actions'));
    await act('[data-act=close]');
    // Before 9 PM: an account in London, where the server's 15:30 UTC is mid-afternoon.
    const early = await open(browser, size);
    await early.getByLabel('Handle').fill(`m_${++n}`); await early.getByLabel('Country code').fill('GB');
    await early.getByTestId('adult').click(); await early.getByTestId('terms').click(); await early.getByTestId('create').click(); await early.getByTestId('c-all').click();
    await expect(early.getByText('Drafts open at 9 PM')).toBeVisible(); await hide(early);
    await act('[data-act=time][data-v=before]');
    await compare('Tonight before 9 PM: action', '.main > .btn', early, id('state-action'));
    await act('[data-act=reset]');
    // Ghost Mode on: the header control pressed, and the Tonight page's one action.
    await call(early, 'PUT', '/v1/privacy', { ghost: true }); await early.reload(); await early.getByText('Ghost Mode is on').waitFor(); await hide(early);
    await act('#ghostbtn');
    await compare('Ghost Mode: header control', '#ghostbtn', early, id('ghost-control'));
    await compare('Ghost Mode: Tonight action', '.main > .btn', early, id('state-action'));
    await act('#ghostbtn');
    // Friends: a friend's card (eleven runs of a game, like the prototype's) and a collision, then its thread.
    const b = await open(browser, size), c = await open(browser, size), d = await open(browser, size);
    const [hb, hc, hd] = [await signUp(b), await signUp(c), await signUp(d)];
    for (const [x, y] of [[b, hc], [c, hb], [b, hd], [d, hb]] as const) await call(x, 'POST', '/v1/circle', { handle: y });
    await obsess(b); await obsess(c);
    for (let i = 0; i < 6; i++) await capture(d, `https://store.steampowered.com/app/w${i}`, `G ${i}`);
    await capture(d, 'https://store.steampowered.com/app/x', 'Game', 11); await d.reload();
    for (const x of [b, c, d]) { await x.getByTestId('b-post').click(); await x.getByTestId('publish').click(); await x.getByRole('heading', { name: 'Friends' }).waitFor(); }
    const entity = await b.evaluate(async () => (await (await fetch('/v1/feed', { headers: { authorization: `Bearer ${localStorage.getItem('echo-token')}` } })).json()).items.find((i: { kind: string }) => i.kind === 'COLLISION_STACK').entityId);
    await call(c, 'POST', `/v1/threads/${entity}`, { body: 'Who hurt you, Kabir' }); // the prototype's first message, so the bubbles are the same width
    await b.reload(); await b.getByTestId('n-friends').click(); await b.getByTestId('collision').waitFor(); await hide(b);
    await act('#n-friends');
    await compare('Friends: a friend\'s card', '.post > .card', b, id('feed-card'));
    await compare('Friends: collision', '.collide .card', b, id('collision'));
    await act('.collide'); await b.getByRole('button', { name: /^Thread about/ }).first().click(); await b.getByTestId('bubble').first().waitFor();
    await compare('Thread: message', '.msg p', b, id('bubble'));
    await compare('Thread: message field and Send', '#say', b, id('say'), true);
    await act('[data-act=close]'); await b.getByTestId('sheet-close').click();
    // Log: the prototype's five lines (music, a show, a book, music, a show).
    const e = await open(browser, size); await signUp(e);
    for (const [u, t] of [['https://open.spotify.com/track/a', 'A'], ['https://www.netflix.com/title/b', 'B'], ['https://www.goodreads.com/book/show/c', 'C'], ['https://open.spotify.com/track/d', 'D'], ['https://www.netflix.com/title/e', 'E']].reverse()) await capture(e, u!, t!);
    await act('#n-log'); await e.getByTestId('n-log').click(); await e.getByTestId('log-list').waitFor(); await hide(e);
    await compare('Log: list', '.main .panel', e, id('log-list'));
    // Every card is held to CARD_TOLERANCE, not only the Wave 2C draft card (review of Wave 5A slices 1 to 3, M1).
    expect(CARD_PARTS.every((c) => c in scores)).toBe(true);
    appendReport('fidelity', { app: 'phone', scheme, scope: 'screens', scores, contrast, tolerance: Object.fromEntries(Object.keys(scores).map((k) => [k, limit(k)])), notBuilt: PHONE_NOT_BUILT });
    for (const [name, v] of Object.entries(scores)) expect.soft(v, `${name} differs from the prototype in ${scheme}`).toBeLessThanOrEqual(limit(name));
    for (const [name, v] of Object.entries(contrast)) expect.soft(v, `${name}: the outline must keep 3:1 (WCAG 1.4.11) in ${scheme}`).toBeGreaterThanOrEqual(3);
    await e.getByTestId('n-you').click(); await e.getByText('Appearance').first().waitFor();
    for (const [sel, what] of [['[data-testid=calendar]', 'You: calendar'], ['[data-testid=sw-twin]', 'You: Taste Twin'], ['[data-testid=sources]', 'You: sources'], ['[data-testid=story]', 'share-card sheet']] as const) {
      expect(PHONE_NOT_BUILT).toContain(what);
      expect(await e.locator(sel).count(), `${what} is built now: compare it with the prototype`).toBe(0);
    }
  });
}

test('phone: the seven doors, door 2: no secret reaches the phone bundle (D11-20)', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'reads files on disk; one engine is enough');
  const r = secretsIn(fileURLToPath(new URL('../apps/mobile/dist-web', import.meta.url)));
  expect(r.files).toBeGreaterThan(1);
  expect(r.found).toEqual([]);
});
