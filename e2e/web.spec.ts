import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type pg from 'pg';
import { startPg } from '../db/test/pg.ts';
import { appendReport, writeReport } from '../scripts/report.ts';
import { buildServer } from '../apps/api/src/infrastructure/http/server.ts';
import { demoClock } from '../apps/api/src/domain/demo.ts';
import { demoSeed } from '../db/demo.ts';
import { CARD_PARTS, comparer, hideText, limit, NO_TEXT, pixelDiff, prototype, TOLERANCE, useFont } from './fidelity.ts';
import { secretsIn } from './secrets.ts';
import { tlsHost } from './tls.ts';

const BIG: [number, number] = [100_000, 60];
// WebKit reaches the server over TLS (it refuses Secure cookies on plain http://localhost); the others use plain HTTP.
let ORIGIN = 'http://localhost:4173', tls: Awaited<ReturnType<typeof tlsHost>> | null = null;
let db: ReturnType<typeof startPg>, pool: pg.Pool, owner: pg.Pool, app: ReturnType<typeof buildServer>, n = 0;
test.beforeAll(async ({ browserName }) => {
  if (browserName === 'webkit') { tls = await tlsHost(4443, 4173); ORIGIN = tls.origin; }
  db = startPg(); await db.migrate(); pool = db.pool('echo_api'); owner = db.pool('owner');
  app = buildServer({ pool, origin: ORIGIN, devAuth: true, now: () => new Date('2026-12-02T15:30:00Z'), webRoot: fileURLToPath(new URL('../apps/web/dist', import.meta.url)), limits: { auth: BIG, read: BIG, write: BIG, capture: BIG, events: BIG, account: BIG } });
  await app.listen({ port: 4173, host: 'localhost' });
});
test.afterAll(async () => { await tls?.close(); await app?.close(); await pool?.end(); await owner?.end(); db?.stop(); });

const problems = new WeakMap<Page, string[]>();
// Every window a test opens is closed after it, so no open connection can hold up the server's shutdown.
const contexts: BrowserContext[] = [];
const track = async (c: Promise<BrowserContext>): Promise<BrowserContext> => { const x = await c; contexts.push(x); return x; };
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });
async function open(browser: Browser, opts: object = {}): Promise<Page> {
  const page = await (await track(browser.newContext(opts))).newPage(), bad: string[] = [];
  problems.set(page, bad);
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409|422)/.test(m.text())) bad.push(m.text()); });
  return page;
}
const clean = (p: Page) => expect(problems.get(p)).toEqual([]);
const call = (p: Page, method: string, path: string, body?: object) => p.evaluate(async ([m, u, b]) => (await fetch(u as string, { method: m as string, ...(b ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}) })).status, [method, path, body ?? null] as const);
async function dev(browser: Browser, opts: object = {}, privacy: object | null = { taste: true }): Promise<{ page: Page; handle: string }> {
  const page = await open(browser, opts), handle = `w_${++n}`;
  await page.goto(ORIGIN);
  expect(await call(page, 'POST', '/v1/dev/session', { handle, country: 'IN', adult: true, terms: 1 })).toBe(200);
  if (privacy) expect(await call(page, 'PUT', '/v1/privacy', privacy)).toBe(200);
  await page.reload();
  await expect(page.getByRole('navigation')).toBeVisible();
  return { page, handle };
}
async function obsess(p: Page): Promise<void> {
  for (let i = 0; i < 6; i++) await call(p, 'POST', '/v1/capture', { url: `https://open.spotify.com/track/w${i}`, title: `W ${i}` });
  for (let i = 0; i < 7; i++) await call(p, 'POST', '/v1/capture', { url: 'https://open.spotify.com/track/husn', title: 'Husn' });
  await p.reload();
}
async function axe(p: Page, where: string): Promise<void> {
  // Scan the settled page: a sheet still rising (opacity below 1) would be judged on half-faded colors.
  await p.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
  const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  appendReport('axe', { app: 'web', where, engine: p.context().browser()?.browserType().name(), rules: r.passes.length, violations: r.violations.map((v) => v.id) });
  expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((x) => x.target.join(' ') + ' ' + x.any.map((a) => a.message).join()).join(' | ')}`)).toEqual([]);
}
async function fits(p: Page): Promise<void> {
  expect(await p.evaluate(() => [document.documentElement, document.querySelector('main')!].every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
}
async function dragCard(p: Page, dx: number): Promise<void> {
  const b = (await p.locator('.top-card').boundingBox())!;
  await p.mouse.move(b.x + b.width / 2, b.y + 150); await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + dx, b.y + 150, { steps: 10 }); await p.mouse.up();
}

test('passkey sign-up, sign-out, sign-in and step-up', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs a virtual authenticator');
  const p = await open(browser);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto(ORIGIN);
  await axe(p, 'sign in');
  await p.getByLabel('Handle').fill('passkey_fan'); await p.getByLabel('Country code').fill('IN'); await p.getByLabel('I am 18 or older').check(); await p.getByLabel(/I agree to the community guidelines/).check();
  await p.getByRole('button', { name: 'Create account with a passkey' }).click();
  await p.getByRole('button', { name: 'Essential only' }).click();
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.getByRole('heading', { name: '@passkey_fan' })).toBeVisible();
  await p.getByRole('button', { name: 'Sign out' }).click();
  await p.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(p.getByRole('heading', { name: '@passkey_fan' })).toBeVisible();
  await owner.query("UPDATE app.sessions SET auth_at = now() - interval '1 hour'");
  const dl = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Download my data' }).click();
  expect((await dl).suggestedFilename()).toBe('echo-data.json');
  await p.getByRole('button', { name: 'Delete account' }).click();
  await p.getByRole('button', { name: 'Delete forever' }).click();
  await expect(p.getByRole('button', { name: 'Sign in with a passkey' })).toBeVisible();
  expect((await owner.query("SELECT 1 FROM app.users WHERE handle='passkey_fan'")).rowCount).toBe(0);
  await clean(p);
});
test('consent choices are equal and unselected; closing the sheet means Essential only @all', async ({ browser }) => {
  const { page: p, handle } = await dev(browser, {}, null);
  const ids = ['c-essential', 'c-choose', 'c-all'];
  // Measure the sheet at rest. It rises on a spring, and WebKit advances that animation between one button's read and
  // the next, so a sheet still moving read the middle button 1 px off in 2 of 40 Linux WebKit runs (CI run
  // 47420344536). At rest all three sit at the same y in 40 of 40 (docs/WORK_LOG.md, 2026-12-05).
  await p.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
  const g = await p.evaluate((x) => x.map((i) => { const e = document.getElementById(i)!, r = e.getBoundingClientRect(), s = getComputedStyle(e); return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y), font: s.fontSize + s.fontWeight, color: s.color, bg: s.backgroundColor, border: s.boxShadow }; }), ids);
  expect(g[1]).toEqual(g[0]); expect(g[2]).toEqual(g[0]); expect(g[0]!.h).toBeGreaterThanOrEqual(44);
  await axe(p, 'consent');
  await p.locator('#c-choose').click();
  expect(await p.locator('dialog [aria-checked=true]').count()).toBe(0);
  // Every sheet has a visible Close (D03-16); here it says what it does, and it records Essential only.
  await expect(p.locator('dialog').getByText('Closing this keeps Essential only.', { exact: false })).toBeVisible();
  await expect(p.locator('dialog').getByRole('button', { name: 'Close' })).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('dialog')).toHaveCount(0);
  const u = (await owner.query('SELECT * FROM app.users WHERE handle=$1', [handle])).rows[0];
  expect([u.taste_consent, u.ads_consent, u.partner_consent, u.sensitive_consent]).toEqual([false, false, false, false]);
  await p.reload(); await p.locator('#main').waitFor(); // the choice was recorded, so it is not asked again
  await expect(p.locator('dialog')).toHaveCount(0);
  await p.getByRole('link', { name: 'Friends' }).click();
  await p.waitForTimeout(300);
  expect((await owner.query('SELECT 1 FROM app.user_behavior_events WHERE user_id=$1', [u.user_id])).rowCount).toBe(0);
  await clean(p);
});
test('accept all excludes sensitive items', async ({ browser }) => {
  const { page: p, handle } = await dev(browser, {}, null);
  await p.locator('#c-all').click(); await expect(p.locator('dialog')).toHaveCount(0);
  const u = (await owner.query('SELECT * FROM app.users WHERE handle=$1', [handle])).rows[0];
  expect([u.taste_consent, u.ads_consent, u.partner_consent, u.sensitive_consent]).toEqual([true, true, true, false]);
});
test('GPC is honored and shown', async ({ browser }) => {
  const { page: p, handle } = await dev(browser, { extraHTTPHeaders: { 'sec-gpc': '1' } }, null);
  await expect(p.getByText('Global Privacy Control honored')).toBeVisible();
  await p.locator('#c-all').click(); await expect(p.locator('dialog')).toHaveCount(0);
  expect((await owner.query('SELECT partner_consent c FROM app.users WHERE handle=$1', [handle])).rows[0].c).toBe(false);
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.locator('#sw-partner')).toBeDisabled();
});
test('drag to post, collide and talk', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser);
  await obsess(a.page); await obsess(b.page);
  await call(a.page, 'POST', '/v1/circle', { handle: b.handle }); await call(b.page, 'POST', '/v1/circle', { handle: a.handle });
  for (const { page: p } of [a, b]) {
    await expect(p.locator('.top-card')).toBeVisible();
    await expect(p.locator('.top-card .stat')).toContainText('7');
    await dragCard(p, 25); await expect(p.locator('dialog')).toHaveCount(0);
    await dragCard(p, 180); await expect(p.locator('#publish')).toBeVisible();
    await p.keyboard.press('Escape'); await expect(p.locator('dialog')).toHaveCount(0);
    await p.waitForTimeout(700);
    expect(await p.locator('.top-card').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)).toBeCloseTo(0, 0);
    await p.locator('#b-post').click();
    await p.getByRole('button', { name: 'Stub' }).click();
    await p.getByLabel('Your one-line take').fill('<img src=x onerror=alert(1)>');
    await axe(p, 'compose');
    await p.locator('#publish').click();
    await expect(p.getByRole('heading', { name: 'Friends' })).toBeVisible();
  }
  const p = b.page;
  await expect(p.getByText('collided')).toBeVisible();
  expect(await p.locator('img').count()).toBe(0);
  await axe(p, 'collision'); await fits(p);
  await p.getByRole('button', { name: 'Thread about Husn' }).click();
  await p.getByRole('textbox', { name: 'Message' }).fill('same'); await p.getByRole('button', { name: 'Send' }).click();
  await expect(p.getByRole('log').getByText('same')).toBeVisible();
  await axe(p, 'thread');
  await a.page.reload(); await a.page.getByRole('button', { name: 'Thread about Husn' }).click();
  await expect(a.page.getByRole('log').getByText('same')).toBeVisible();
  await p.keyboard.press('Escape');
  await p.getByRole('link', { name: 'Tonight' }).click();
  await expect(p.getByRole('heading', { name: 'Posted for today' })).toBeVisible();
  await clean(p); await clean(a.page);
});
test('drag to delete, undo, then delete for good', async ({ browser }) => {
  const { page: p, handle } = await dev(browser); await obsess(p);
  await expect(p.locator('.top-card')).toBeVisible();
  await dragCard(p, -180);
  await p.getByRole('button', { name: 'Undo' }).click();
  await expect(p.locator('.top-card')).toBeVisible();
  await p.locator('#b-del').click();
  await expect(p.getByRole('heading', { name: 'Nothing unusual today' })).toBeVisible();
  await expect.poll(async () => (await owner.query('SELECT 1 FROM app.draft_inbox d JOIN app.users u USING (user_id) WHERE handle=$1', [handle])).rowCount, { timeout: 9000 }).toBe(0);
  await clean(p);
});
test('share target, blocklist and Ghost Mode', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'the Web Share Target API exists in Chromium only');
  const { page: p } = await dev(browser);
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload();
  await p.evaluate(() => { const f = document.createElement('form'); f.method = 'post'; f.action = '/share'; for (const [k, v] of [['title', 'Espresso'], ['text', 'listen https://open.spotify.com/track/e1?si=x']]) { const i = document.createElement('input'); i.name = k!; i.value = v!; f.append(i); } document.body.append(f); f.submit(); });
  await expect(p.getByRole('heading', { name: 'Save this share?' })).toBeVisible();
  expect(p.url()).toBe(`${ORIGIN}/#log`);
  await p.locator('#save').click();
  await expect(p.getByRole('listitem').getByText('Espresso')).toBeVisible();
  // The browser checks first, so a blocked page is never sent to the server at all (E-8).
  const sent: string[] = [];
  p.on('request', (r) => { if (r.url().endsWith('/v1/capture')) sent.push(r.postData() ?? ''); });
  await p.getByLabel('Link').fill('https://mybank.com/a'); await p.getByLabel('Title').fill('Statement'); await p.locator('#save').click();
  await expect(p.getByText('Blocked: this looks like a banking or payment page')).toBeVisible();
  expect(sent).toEqual([]);
  await p.locator('#ghost').click(); await expect(p.locator('#ghost')).toHaveText('Ghost on');
  await p.getByLabel('Link').fill('https://youtu.be/abcdef1'); await p.getByLabel('Title').fill('V'); await p.locator('#save').click();
  await expect(p.getByText('Ghost Mode is on, so nothing was saved.')).toBeVisible();
  await clean(p);
});
test('telemetry records the feed with consent, and stops in Ghost Mode', async ({ browser }) => {
  const { page: p, handle } = await dev(browser, {}, { taste: true, ads: true });
  await obsess(p); await p.locator('#b-post').click(); await p.locator('#publish').click();
  await expect(p.getByRole('article')).toBeVisible();
  await p.waitForTimeout(600); await p.getByRole('link', { name: 'You' }).click();
  const types = async () => (await owner.query('SELECT type, dwell_ms, ads_eligible FROM app.user_behavior_events e JOIN app.users u USING (user_id) WHERE handle=$1', [handle])).rows;
  await expect.poll(async () => (await types()).map((x) => x.type), { timeout: 15_000 }).toEqual(expect.arrayContaining(['SESSION_START', 'TAP', 'DRAFT_OPEN', 'PUBLISH', 'IMPRESSION', 'DWELL']));
  expect((await types()).find((x) => x.type === 'DWELL').dwell_ms).toBeGreaterThan(300);
  await p.locator('#ghost').click(); await expect(p.locator('#ghost')).toHaveText('Ghost on');
  await p.waitForTimeout(300);
  const before = (await types()).length;
  for (const l of ['Friends', 'Log', 'You']) await p.getByRole('link', { name: l }).click();
  await p.waitForTimeout(11_000);
  expect((await types()).length).toBe(before);
});
for (const colorScheme of ['light', 'dark'] as const) test(`every tab is accessible and fits, ${colorScheme} @all`, async ({ browser }) => {
  const { page: p } = await dev(browser, { colorScheme, viewport: { width: 320, height: 640 } }); await obsess(p);
  for (const l of ['Tonight', 'Friends', 'Log', 'You']) {
    await p.getByRole('link', { name: l }).click();
    await expect(p.getByRole('link', { name: l })).toHaveAttribute('aria-current', 'page');
    await axe(p, `${l} ${colorScheme}`); await fits(p);
  }
  await clean(p);
});
test('page is quick and stable', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'the largest-contentful-paint and layout-shift observers exist in Chromium only');
  const { page: p } = await dev(browser); await p.reload(); await expect(p.getByRole('navigation')).toBeVisible();
  const m = await p.evaluate(() => new Promise<{ lcp: number; cls: number }>((res) => {
    const out = { lcp: 0, cls: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) out.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number })[]) out.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    setTimeout(() => res(out), 600);
  }));
  console.log('local LCP ms', Math.round(m.lcp), 'CLS', m.cls.toFixed(3));
  expect(m.lcp).toBeLessThan(1800); expect(m.cls).toBeLessThan(0.05);
});
test('screenshots', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium' || Boolean(process.env.CI), 'pictures for people on a developer machine, not a check; nothing is asserted');
  const { page: p } = await dev(browser); await obsess(p); await expect(p.locator('.top-card')).toBeVisible();
  await p.screenshot({ path: 'test-results/shots/tonight.png' });
  await p.getByRole('link', { name: 'You' }).click(); await expect(p.locator('#sw-taste')).toBeVisible(); await p.screenshot({ path: 'test-results/shots/you.png' });
  const q = await dev(browser, {}, null); await q.page.screenshot({ path: 'test-results/shots/consent.png' });
});

test('report and block from the web feed', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser);
  await obsess(a.page); await call(a.page, 'POST', '/v1/circle', { handle: b.handle }); await call(b.page, 'POST', '/v1/circle', { handle: a.handle });
  await a.page.locator('#b-post').click(); await a.page.locator('#publish').click();
  const p = b.page; await p.getByRole('link', { name: 'Friends' }).click();
  await p.getByRole('button', { name: `Report ${a.handle}'s card` }).click();
  await p.getByLabel('Harassment or bullying').check(); await p.locator('#send-report').click();
  await expect(p.getByText('Thanks. Our team will review it.')).toBeVisible();
  await p.getByRole('button', { name: `Block ${a.handle}` }).click();
  await expect(p.getByText(`Blocked @${a.handle}`, { exact: false })).toBeVisible();
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.getByRole('button', { name: `Unblock ${a.handle}` })).toBeVisible();
  await axe(p, 'you with blocked');
  await clean(p);
});

test('recovery codes restore access after every passkey is lost', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs a virtual authenticator');
  const p = await open(browser);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto(ORIGIN);
  await p.getByRole('button', { name: 'Create account with a passkey' }).click(); // the browser blocks it: terms not accepted
  await expect(p.getByRole('heading', { name: 'New here?' })).toBeVisible();
  await p.getByLabel('Handle').fill('lost_keys'); await p.getByLabel('I am 18 or older').check(); await p.getByLabel(/I agree to the community guidelines/).check();
  await p.getByRole('button', { name: 'Create account with a passkey' }).click();
  await p.getByRole('button', { name: 'Essential only' }).click();
  await p.getByRole('link', { name: 'You' }).click();
  await p.getByRole('button', { name: 'Recovery codes' }).click();
  await expect(p.locator('#codes li')).toHaveCount(10);
  const codes = await p.locator('#codes li').allInnerTexts();
  await axe(p, 'recovery codes');
  await p.getByRole('button', { name: 'I saved them' }).click();
  await p.getByRole('button', { name: 'Sign out' }).click();
  await cdp.send('WebAuthn.clearCredentials', { authenticatorId }); // the phone is lost
  await p.getByRole('button', { name: 'Lost your passkey? Use a recovery code' }).click();
  const dlg = p.getByRole('dialog');
  await dlg.getByLabel('Handle').fill('lost_keys'); await dlg.getByLabel('Recovery code').fill(codes[3]!.toLowerCase());
  await axe(p, 'recover');
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(p.locator('#codes li')).toHaveCount(10); // ID-02: using a code replaces the whole set
  const fresh = await p.locator('#codes li').allInnerTexts();
  expect(fresh).not.toContain(codes[3]);
  await p.getByRole('button', { name: 'I saved them' }).click();
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.getByRole('heading', { name: '@lost_keys' })).toBeVisible();
  await expect(p.locator('#signins li')).toHaveCount(1); // ID-01: only this browser is still signed in
  await p.getByRole('button', { name: 'Add a passkey' }).click();
  await expect(p.getByText('Passkey added')).toBeVisible();
  await p.getByRole('button', { name: 'Sign out' }).click();
  await p.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(p.getByRole('heading', { name: '@lost_keys' })).toBeVisible();
  await clean(p);
});
test('updated terms are asked for again before anything else', async ({ browser }) => {
  const { page: p, handle } = await dev(browser);
  await owner.query('UPDATE app.users SET terms_version = 0 WHERE handle = $1', [handle]);
  await p.reload();
  await expect(p.getByRole('heading', { name: 'Updated guidelines and terms' })).toBeVisible();
  await axe(p, 'terms');
  await p.getByRole('button', { name: 'Continue' }).click();
  await expect(p.getByRole('heading', { name: 'Updated guidelines and terms' })).toBeVisible(); // not ticked yet
  await p.getByLabel(/I agree to the community guidelines/).check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await expect(p.getByRole('heading', { name: 'Updated guidelines and terms' })).toHaveCount(0);
  expect((await owner.query('SELECT terms_version FROM app.users WHERE handle = $1', [handle])).rows[0].terms_version).toBe(1);
  await clean(p);
});
test('a moderator removes a reported card', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser), m = await dev(browser);
  for (const [x, y] of [[a, b], [b, a]] as const) expect(await call(x.page, 'POST', '/v1/circle', { handle: y.handle })).toBe(200);
  await obsess(a.page);
  const d = await a.page.evaluate(async () => (await (await fetch('/v1/drafts')).json()).drafts[0].id);
  expect(await call(a.page, 'POST', `/v1/drafts/${d}/publish`, { theme: 'rings', take: 'awful take' })).toBe(200);
  const card = await b.page.evaluate(async () => (await (await fetch('/v1/feed')).json()).items[0].cards[0].cardId);
  expect(await call(b.page, 'POST', '/v1/reports', { kind: 'CARD', id: card, reason: 'HATE', note: 'cruel' })).toBe(200);
  await owner.query('INSERT INTO app.moderators SELECT user_id FROM app.users WHERE handle = $1', [m.handle]);
  await m.page.reload(); await m.page.getByRole('link', { name: 'You' }).click();
  // Other tests in this run file reports too, so look for this one rather than a count.
  await expect(m.page.getByRole('heading', { name: /^Reports to review/ })).toBeVisible();
  const item = m.page.getByRole('listitem').filter({ hasText: '“Husn / awful take”' });
  await expect(item).toBeVisible();
  await axe(m.page, 'moderation');
  await item.getByRole('button', { name: /^Remove reported card/ }).click();
  await expect(m.page.getByText('“Husn / awful take”')).toHaveCount(0);
  expect((await owner.query('SELECT 1 FROM app.published_cards WHERE card_id = $1', [card])).rowCount).toBe(0);
  await b.page.reload(); await b.page.getByRole('link', { name: 'You' }).click();
  await expect(b.page.getByRole('heading', { name: /Reports to review/ })).toHaveCount(0);
  for (const x of [a, b, m]) await clean(x.page);
});
test('guidelines, terms and the account deletion page are public and accessible @all', async ({ browser }) => {
  const p = await open(browser);
  for (const [path, title] of [['/guidelines', 'Community guidelines'], ['/terms', 'Terms'], ['/delete-account', 'Delete your account']] as const) {
    await p.goto(ORIGIN + path);
    await expect(p.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await axe(p, path);
  }
  await clean(p);
});

test('sign-up says what is wrong under the field while you type', async ({ browser }) => {
  const p = await open(browser);
  await p.goto(ORIGIN);
  const handle = p.getByLabel('Handle');
  await expect(p.locator('#handle-note')).toHaveText('3 to 20 characters: lowercase letters, numbers and underscores.');
  await handle.pressSequentially('Chiru_18');
  await expect(handle).toHaveValue('Chiru_18'); // never rewritten behind the person's back (owner, Wave 2C)
  await expect(p.locator('#handle-note')).toHaveText('Use lowercase letters: chiru_18');
  await expect(handle).toHaveAttribute('aria-invalid', 'true');
  await handle.fill('chiru-18');
  await expect(handle).toHaveAttribute('aria-invalid', 'true');
  await expect(p.locator('#handle-note')).toHaveText('\u201c-\u201d cannot be used. Use letters, numbers or underscores.');
  await handle.fill('ch'); await p.getByLabel('Country code').focus();
  await expect(p.locator('#handle-note')).toHaveText('Use at least 3 characters. You have 2.');
  await p.getByLabel('I am 18 or older').check(); await p.getByLabel(/I agree to the community guidelines/).check();
  await p.getByRole('button', { name: /^Create account/ }).click(); // nothing is sent; focus returns to the field to fix
  await expect(handle).toBeFocused();
  await handle.fill('chiru_18');
  await expect(handle).not.toHaveAttribute('aria-invalid');
  await axe(p, 'sign-up with an error shown');
  await p.context().close();
});

test('saves, mutes and profile visits are sent with a session id, and changes carry idempotency keys', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser);
  await call(a.page, 'POST', '/v1/circle', { handle: b.handle }); await call(b.page, 'POST', '/v1/circle', { handle: a.handle });
  const p = a.page;
  await p.getByRole('link', { name: 'Log' }).click();
  await p.getByLabel('Link').fill('https://youtu.be/abcdef9'); await p.getByLabel('Title').fill('A video'); await p.locator('#save').click();
  await expect(p.getByText('Saved to your log')).toBeVisible();
  await p.getByRole('link', { name: 'You' }).click();
  const who = p.getByRole('button', { name: `@${b.handle}` });
  await expect(who).toHaveAttribute('aria-expanded', 'false');
  await who.click();
  await expect(who).toHaveAttribute('aria-expanded', 'true');
  await p.getByRole('button', { name: `Mute ${b.handle}` }).click();
  await expect(p.getByText(`Muted @${b.handle}`)).toBeVisible();
  await axe(p, 'person opened');
  // Events are sent when the page is hidden; hide it now instead of waiting for the 10-second timer.
  await p.evaluate(async () => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const id = Number((await owner.query('SELECT user_id FROM app.users WHERE handle=$1', [a.handle])).rows[0].user_id);
  await expect.poll(async () => (await owner.query("SELECT array_agg(DISTINCT type ORDER BY type) t FROM app.user_behavior_events WHERE user_id=$1 AND type IN ('SAVE','MUTE','PROFILE_VISIT')", [id])).rows[0].t, { timeout: 15_000 })
    .toEqual(['MUTE', 'PROFILE_VISIT', 'SAVE']);
  expect((await owner.query('SELECT count(*)::int n FROM app.user_behavior_events WHERE user_id=$1 AND client_session IS NULL', [id])).rows[0].n).toBe(0);
  expect((await owner.query("SELECT array_agg(route ORDER BY route) r FROM app.idempotency_keys WHERE user_id=$1 AND route IN ('POST /v1/capture','POST /v1/mutes')", [id])).rows[0].r).toEqual(['POST /v1/capture', 'POST /v1/mutes']);
  await clean(p);
});

/** Moves focus with Tab only until the focused element's name matches, as a keyboard user would. */
async function tabTo(p: Page, name: string | RegExp, max = 120): Promise<void> {
  for (let i = 0; i < max; i++) {
    await p.keyboard.press('Tab');
    const label = await p.evaluate(() => { const e = document.activeElement as HTMLInputElement | null; return (e?.getAttribute('aria-label') ?? e?.labels?.[0]?.textContent ?? e?.textContent ?? '').trim(); });
    if (typeof name === 'string' ? label === name : name.test(label)) return;
  }
  throw new Error(`Tab never reached ${String(name)}`);
}

test('installable: the manifest lists real PNG icons of the stated sizes, one maskable @all', async ({ browser }) => {
  const p = await open(browser);
  await p.goto(ORIGIN);
  const m = await p.evaluate(async () => (await fetch('/manifest.webmanifest')).json()) as { icons: { src: string; sizes: string; type: string; purpose: string }[] };
  const pngs = m.icons.filter((i) => i.type === 'image/png');
  expect(pngs.map((i) => [i.sizes, i.purpose])).toEqual([['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
  for (const i of pngs) {
    const head = await p.evaluate(async (src) => [...new Uint8Array(await (await fetch(src)).arrayBuffer()).slice(0, 24)], i.src);
    expect(head.slice(0, 8)).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const size = (o: number) => (head[o]! << 24) | (head[o + 1]! << 16) | (head[o + 2]! << 8) | head[o + 3]!;
    expect(`${size(16)}x${size(20)}`).toBe(i.sizes);
  }
  await clean(p);
});

test('every page response carries a fresh script nonce, and a script injected without it never runs @all', async ({ browser }) => {
  // Service workers off: request routing cannot see requests a service worker makes, and this test rewrites the page.
  const p = await open(browser, { serviceWorkers: 'block' });
  const res = await p.goto(ORIGIN);
  const csp = res!.headers()['content-security-policy']!, nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).not.toContain("'strict-dynamic'"); expect(csp).toContain("object-src 'none'"); expect(csp).not.toContain('unsafe-inline');
  expect(await p.locator('script').evaluateAll((s, n) => s.every((x) => (x as HTMLScriptElement).nonce === n), nonce)).toBe(true);
  const again = (await p.request.get(ORIGIN)).headers()['content-security-policy']!;
  expect(again).not.toBe(csp);
  // A stored attack arrives inside the page itself: serve the real page with a script tag that has no nonce.
  const violations: string[] = [];
  await p.exposeFunction('reportViolation', (d: string) => { violations.push(d); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => void (window as unknown as { reportViolation(d: string): void }).reportViolation(e.violatedDirective)));
  // Three inline scripts: one with this response's nonce, one with a wrong nonce, one with none. Only the first may
  // run. The old policy (script-src 'self') would block the first too, so this tells the nonce policy apart from it
  // (review finding 15).
  await p.route(`${ORIGIN}/`, async (route) => {
    const r = await route.fetch(), n = /'nonce-([A-Za-z0-9+/=]+)'/.exec(r.headers()['content-security-policy']!)![1];
    await route.fulfill({ response: r, body: (await r.text()).replace('</body>',
      `<script nonce="${n}">window.withNonce = 1</script><script nonce="AAAAAAAAAAAAAAAAAAAAAAAA">window.wrongNonce = 1</script><script>window.injected = 1</script></body>`) });
  });
  await p.reload();
  await expect(p.getByRole('heading')).not.toHaveCount(0); // our nonce'd app still runs
  expect(await p.evaluate(() => { const w = window as unknown as Record<string, number | undefined>; return [w.withNonce, w.wrongNonce, w.injected]; })).toEqual([1, undefined, undefined]);
  expect(violations.filter((v) => v.startsWith('script-src')).length).toBeGreaterThanOrEqual(2);
});

test('the app shell opens with the network off once it has been loaded', async ({ browser }) => {
  const p = await open(browser);
  await p.goto(ORIGIN);
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); // now controlled by the service worker
  await expect.poll(() => p.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await p.context().setOffline(true);
  await p.reload();
  await expect(p.locator('h1.logo')).toHaveText('echo');
  await expect(p.getByText('Cannot reach Echo. Check your connection.')).toBeVisible();
  // Each public page opens from its own saved copy; a page never saved gets an offline page, not the app (finding 16).
  await p.goto(`${ORIGIN}/terms`);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Terms');
  await p.goto(`${ORIGIN}/never-saved`);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('You are offline');
  await p.context().setOffline(false);
});

test('Core Web Vitals on a throttled phone profile (Fast 3G, 4x slower CPU)', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'throttling uses the Chrome DevTools protocol');
  const { page: p } = await dev(browser);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.addInitScript(() => {
    const w = window as unknown as { lcp: number; cls: number; inp: number };
    w.lcp = 0; w.cls = 0; w.inp = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    // INP counts interactions only (entries with an interactionId: clicks, taps, key presses), as web-vitals does; hovers are not interactions.
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { interactionId: number })[]) if (e.interactionId) w.inp = Math.max(w.inp, e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  await p.reload();
  await expect(p.getByRole('navigation')).toBeVisible();
  // Each tap comes after the previous page has appeared, as a person would tap.
  await p.getByRole('link', { name: 'You' }).click(); await expect(p.getByRole('heading', { name: 'Privacy choices' })).toBeVisible();
  await p.getByRole('link', { name: 'Log' }).click(); await expect(p.getByRole('heading', { name: 'Your log' })).toBeVisible();
  await expect(p.locator('main[aria-busy]')).toHaveCount(0); // the dimmed loading state ends with the new page
  await p.waitForTimeout(500);
  const v = await p.evaluate(() => { const w = window as unknown as { lcp: number; cls: number; inp: number }; return { lcp: w.lcp, cls: w.cls, inp: w.inp }; });
  writeReport('vitals', { profile: 'Fast 3G, 4x slower CPU', ...v, budget: { lcp: 1800, inp: 100, cls: 0.05 } });
  expect(v.lcp).toBeGreaterThan(0);
  expect(v.lcp).toBeLessThan(1800); expect(v.cls).toBeLessThan(0.05); expect(v.inp).toBeLessThan(100);
});

test('keyboard only: consent, publish a draft, delete one, reply in a collision thread, block someone', async ({ browser }) => {
  const a = await dev(browser, {}, null), b = await dev(browser);
  const p = a.page;
  await tabTo(p, 'Accept all'); await p.keyboard.press('Enter');
  await expect(p.getByRole('navigation')).toBeVisible();
  for (const pg of [a.page, b.page]) { await obsess(pg); for (let i = 0; i < 14; i++) await call(pg, 'POST', '/v1/capture', { url: 'https://open.spotify.com/track/second', title: 'Second' }); }
  expect(await p.evaluate(async () => (await (await fetch('/v1/drafts')).json()).drafts.map((d: { title: string }) => d.title))).toEqual(['Husn', 'Second']);
  await call(a.page, 'POST', '/v1/circle', { handle: b.handle }); await call(b.page, 'POST', '/v1/circle', { handle: a.handle });
  await p.reload();
  await expect(p.locator('.top-card')).toBeVisible();
  await tabTo(p, 'Delete'); await p.keyboard.press('Enter');
  await expect(p.getByText('Deleted “Husn”')).toBeVisible();
  await expect(p.locator('.top-card')).toContainText('Second'); // the deck moved on before focus continues
  await tabTo(p, 'Post this one'); await p.keyboard.press('Enter');
  await tabTo(p, 'Post to friends'); await p.keyboard.press('Enter');
  await expect(p.getByRole('heading', { name: 'Friends' })).toBeVisible();
  await call(b.page, 'POST', `/v1/drafts/${(await b.page.evaluate(async () => (await (await fetch('/v1/drafts')).json()).drafts.find((d: { title: string }) => d.title === 'Husn').id))}/publish`, { theme: 'rings' });
  await p.reload();
  await tabTo(p, 'Thread about Husn'); await p.keyboard.press('Enter');
  await tabTo(p, 'Message'); await p.keyboard.type('by keyboard');
  await tabTo(p, 'Send'); await p.keyboard.press('Enter');
  await expect(p.getByRole('log').getByText('by keyboard')).toBeVisible();
  await p.keyboard.press('Escape');
  await tabTo(p, 'You'); await p.keyboard.press('Enter');
  // Wait for the page, as a person would: the Friends page has a Block button with the same name.
  await expect(p.getByRole('heading', { name: 'Privacy choices' })).toBeVisible();
  await tabTo(p, `Block ${b.handle}`); await p.keyboard.press('Enter');
  await expect(p.getByText(`Blocked @${b.handle}`)).toBeVisible();
  await clean(p);
});

/* Wave 2C: design fidelity, appearance, motion, glass, close buttons and designed states (D03-15, D03-16). */
test('updated terms: closing the sheet signs out instead of leaving the app half open', async ({ browser }) => {
  const { page: p, handle } = await dev(browser);
  await owner.query('UPDATE app.users SET terms_version = 0 WHERE handle = $1', [handle]);
  await p.reload();
  await p.locator('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(p.getByText('Signed out. Accept the updated terms to keep using Echo.')).toBeVisible();
  await expect(p.getByRole('navigation')).toHaveCount(0);
  expect(await call(p, 'GET', '/v1/me')).toBe(401);
  expect((await owner.query('SELECT terms_version FROM app.users WHERE handle = $1', [handle])).rows[0].terms_version).toBe(0);
  await clean(p);
});

test('every sheet has a visible Close that works the same as Escape', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser), p = a.page;
  await obsess(p); await call(p, 'POST', '/v1/circle', { handle: b.handle }); await call(b.page, 'POST', '/v1/circle', { handle: a.handle });
  await obsess(b.page); await b.page.locator('#b-post').click(); await b.page.locator('#publish').click();
  const closes = async (name: string, openIt: () => Promise<unknown>) => {
    await openIt();
    const d = p.locator('dialog');
    await expect(d, name).toBeVisible();
    const x = d.locator('#x'), box = (await x.boundingBox())!, dlg = (await d.boundingBox())!;
    expect([name, box.width >= 44 && box.height >= 44, box.x + box.width > dlg.x + dlg.width - 60, box.y < dlg.y + 60]).toEqual([name, true, true, true]); // top right, full-size target
    await x.click(); await expect(d, name).toHaveCount(0);
  };
  await closes('compose', () => p.locator('#b-post').click());
  await p.waitForTimeout(600);
  expect(await p.locator('.top-card').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)).toBeCloseTo(0, 0); // the card came home
  await p.getByRole('link', { name: 'Friends' }).click();
  await closes('thread', () => p.getByRole('button', { name: /^Thread about/ }).first().click());
  await closes('report', () => p.getByRole('button', { name: /^Report .*card/ }).first().click());
  await p.getByRole('link', { name: 'You' }).click();
  await closes('delete account', () => p.getByRole('button', { name: 'Delete account' }).click());
  expect(await call(p, 'GET', '/v1/me')).toBe(200);
  await clean(p);
});

test('appearance: System follows the device, Light and Dark override it, and the choice survives a reload @all', async ({ browser }) => {
  const { page: p } = await dev(browser, { colorScheme: 'dark' });
  const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const darkBg = await bg();
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.locator('#look-system')).toHaveAttribute('aria-pressed', 'true');
  await p.locator('#look-light').click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await bg()).not.toBe(darkBg);
  await p.reload(); await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(p.locator('#look-light')).toHaveAttribute('aria-pressed', 'true');
  await p.locator('#look-dark').click(); expect(await bg()).toBe(darkBg);
  await p.locator('#look-system').click();
  await expect(p.locator('html')).not.toHaveAttribute('data-theme', /./);
  expect(await bg()).toBe(darkBg);
  await p.emulateMedia({ colorScheme: 'light' }); expect(await bg()).not.toBe(darkBg); // System follows the device live
  await p.locator('#look-dark').click(); // Dark overrides a light device
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await bg()).toBe(darkBg);
  await clean(p);
});

// The You page's axe scans, in light and dark. Blocking in Chromium and WebKit. In Firefox this test is quarantined
// (ADR 0016, e2e/quarantine.json): Firefox 159's page process crashes while axe walks the page, so it runs in CI's
// non-blocking quarantine job, which counts the crashes and fails on any other error (docs/WORK_LOG.md,
// "Firefox axe crash"). Every assertion of the test above still blocks in Firefox.
test('appearance: the You page passes axe with Light chosen on a dark device and Dark on a light device @all @quarantine-firefox-axe', async ({ browser }) => {
  test.info().annotations.push({ type: 'browser-version', description: browser.version() });
  const { page: p } = await dev(browser, { colorScheme: 'dark' });
  await p.getByRole('link', { name: 'You' }).click();
  await expect(p.locator('#look-system')).toHaveAttribute('aria-pressed', 'true');
  await p.locator('#look-light').click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  await axe(p, 'You, Light chosen on a dark device');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.locator('#look-dark').click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
  await axe(p, 'You, Dark chosen on a light device');
  await clean(p);
});

test('glass only on the tab bar and Ghost Mode, solid with more contrast; spring sheets and the ring pulse respect reduced motion', async ({ browser }) => {
  const a = await dev(browser), b = await dev(browser), p = b.page;
  await obsess(a.page); await obsess(p);
  await call(a.page, 'POST', '/v1/circle', { handle: b.handle }); await call(p, 'POST', '/v1/circle', { handle: a.handle });
  const blur = (sel: string) => p.locator(sel).evaluate((e) => { const s = getComputedStyle(e) as CSSStyleDeclaration & { webkitBackdropFilter?: string }; return s.backdropFilter || s.webkitBackdropFilter || 'none'; });
  expect(await blur('nav')).toContain('blur'); expect(await blur('#ghost')).toContain('blur');
  const glassy = await p.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /blur/.test(getComputedStyle(e).backdropFilter || '')).map((e) => e.id || e.tagName));
  expect(glassy.sort()).toEqual(['NAV', 'ghost']);
  await p.emulateMedia({ contrast: 'more' });
  expect(await blur('nav')).toBe('none'); expect(await blur('#ghost')).toBe('none');
  await p.emulateMedia({ contrast: 'no-preference' });
  // Every tab has its icon; the sheet rises on the spring.
  expect(await p.locator('nav a svg.i').count()).toBe(4);
  await p.locator('#b-post').click();
  expect(await p.locator('dialog').evaluate((e) => [getComputedStyle(e).animationName, getComputedStyle(e).animationTimingFunction.startsWith('linear(')])).toEqual(['rise', true]);
  await p.keyboard.press('Escape');
  // Posting into a collision pulses its rings once.
  await a.page.locator('#b-post').click(); await a.page.locator('#publish').click();
  await p.locator('#b-post').click(); await p.locator('#publish').click();
  await expect(p.locator('.card.collide.pulse')).toHaveCount(1);
  expect(await p.locator('.card.collide.pulse .art').evaluate((e) => getComputedStyle(e).animationName)).toBe('pulse');
  await p.getByRole('link', { name: 'Tonight' }).click(); await p.getByRole('link', { name: 'Friends' }).click();
  await expect(p.locator('.card.collide')).toHaveCount(1); await expect(p.locator('.pulse')).toHaveCount(0); // once only
  // Reduced motion: sheets fade, nothing pulses.
  const q = (await dev(browser, { reducedMotion: 'reduce' })).page;
  await obsess(q); await q.locator('#b-post').click();
  expect(await q.locator('dialog').evaluate((e) => getComputedStyle(e).animationName)).toBe('fade');
  await clean(p); await clean(q);
});

test('designed states: loading, offline and error pages say what happened and offer Try again', async ({ browser }) => {
  const { page: p } = await dev(browser);
  let mode: 'slow' | 'offline' | 'error' | 'ok' = 'slow', release = () => undefined as void;
  await p.route('**/v1/feed', async (r) => {
    if (mode === 'slow') { await new Promise<void>((res) => { release = res; }); return r.continue(); }
    if (mode === 'offline') return r.abort('internetdisconnected');
    if (mode === 'error') return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'UNAVAILABLE', message: 'x' }) });
    return r.continue();
  });
  await p.goto(`${ORIGIN}/#friends`); await p.reload(); // a first load, not a tab change
  await expect(p.getByRole('status').filter({ hasText: 'Loading…' })).toBeVisible();
  await expect(p.getByRole('navigation')).toBeVisible(); // the shell is there while the page loads
  release();
  await expect(p.getByRole('heading', { name: 'Friends' })).toBeVisible();
  mode = 'offline'; await p.getByRole('link', { name: 'Tonight' }).click(); await p.getByRole('link', { name: 'Friends' }).click();
  await expect(p.getByRole('heading', { name: 'You are offline' })).toBeVisible();
  await axe(p, 'offline state');
  mode = 'error'; await p.getByRole('button', { name: 'Try again' }).click();
  await expect(p.getByRole('heading', { name: 'Friends did not load' })).toBeVisible();
  await expect(p.getByRole('alert')).toContainText('Try again');
  mode = 'ok'; await p.getByRole('button', { name: 'Try again' }).click();
  await expect(p.getByRole('heading', { name: 'Friends' })).toBeVisible();
  // The only errors are the two this test caused on purpose.
  expect(problems.get(p)!.filter((m) => !/ERR_INTERNET_DISCONNECTED|status of 503/.test(m))).toEqual([]);
});

test('local demo mode: every screen it fills says "Demo data", and the switch closes and opens the drafts', async ({ browser }) => {
  // A second server, exactly as db/dev.ts --demo builds it, on its own port.
  const clock = demoClock(), O = 'http://localhost:4176';
  const demo = buildServer({ pool, origin: O, devAuth: true, demo: { clock, seed: demoSeed }, now: clock.now, webRoot: fileURLToPath(new URL('../apps/web/dist', import.meta.url)), limits: { auth: BIG, read: BIG, write: BIG, capture: BIG, events: BIG, account: BIG } });
  await demo.listen({ port: 4176, host: 'localhost' });
  try {
    const p = await open(browser, { viewport: { width: 390, height: 820 } });
    await p.goto(O);
    expect(await call(p, 'POST', '/v1/dev/session', { handle: `demo_${++n}`, country: 'IN', adult: true, terms: 1 })).toBe(200);
    await p.reload();
    for (const tab of ['Tonight', 'Friends', 'Log', 'You']) {
      await p.getByRole('link', { name: tab }).click();
      await expect(p.locator('main')).not.toHaveAttribute('aria-busy', 'true');
      await expect(p.locator('#demo').getByRole('status')).toHaveText('Demo data');
    }
    await p.getByRole('link', { name: 'Friends' }).click();
    await expect(p.getByText('meera', { exact: false }).first()).toBeVisible();
    await p.getByRole('link', { name: 'Tonight' }).click();
    await expect(p.locator('.top-card')).toBeVisible();
    // A sheet's backdrop covers the bar, so the sheet says it too (L7).
    await p.locator('#b-post').click();
    await expect(p.locator('dialog .demo-tag')).toHaveText('Demo data');
    await axe(p, 'demo sheet');
    await p.keyboard.press('Escape');
    await expect(p.locator('dialog')).toHaveCount(0);
    await p.getByRole('button', { name: 'Before 9 PM' }).click();
    await expect(p.getByRole('heading', { name: 'Drafts open at 9 PM' })).toBeVisible();
    await expect(p.getByRole('button', { name: 'Before 9 PM' })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#demo').getByRole('status')).toHaveText('Demo data');
    await axe(p, 'demo bar');
    await p.getByRole('button', { name: 'At 9 PM' }).click();
    await expect(p.locator('.top-card')).toBeVisible();
    await clean(p);
  } finally { await demo.close(); }
});

test('only real data: no prototype sample names or Taste Twin in the shipped apps', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = [...readdirSync('apps/web/dist').filter((f) => /\.(js|html|css)$/.test(f)).map((f) => `apps/web/dist/${f}`),
    ...readdirSync('apps/mobile/src', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).map((f) => `apps/mobile/src/${f}`), 'apps/mobile/App.tsx'];
  // The prototype's made-up people, titles and numbers (prototype/echo.html, DRAFTS, FRIENDS, SHARES, the log and messages).
  const SAMPLE = /\b(Anuv Jain|Kota Factory|Project Hail Mary|Andy Weir|Hades II|Supergiant|Past Lives|Celine Song|Meera|Kabir|Zoya|Ira, from Pune|Sabrina Carpenter|Espresso|How pianos are tuned|Morning playlist|The Office|Taste Twin|taste twin|Who hurt you)\b/;
  const hits = files.flatMap((f) => { const m = SAMPLE.exec(readFileSync(f, 'utf8')); return m ? [`${f}: ${m[0]}`] : []; });
  expect(files.length).toBeGreaterThan(10);
  expect(hits).toEqual([]);
});

/* The fidelity tests measure text-sized parts in one committed font; if that font were missing they would silently
   compare whatever fonts the machine has (review of Wave 5A slices 1 to 3, M3). */
test('the fidelity font check fails when the test font is missing or broken, and passes with it', async ({ browser }) => {
  const cases: [string, string, boolean][] = [
    ['the committed font', NO_TEXT, true],
    ['no @font-face rule', NO_TEXT.replace(/@font-face\{[^}]*\}/, ''), false],
    ['broken font data', NO_TEXT.replace(/base64,[^)]*\)/, 'base64,AAAAAAAA)'), false],
  ];
  expect(cases[1]![1]).not.toContain('@font-face');
  for (const [name, css, ok] of cases) {
    const ctx = await browser.newContext(), p = await ctx.newPage();
    await p.setContent('<p>Echo</p>');
    const r = useFont(p, css);
    if (ok) await expect(r, name).resolves.toBeUndefined();
    else await expect(r, name).rejects.toThrow(/is not in use/);
    await ctx.close();
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`matches the prototype in ${scheme} mode: draft card, tab bar and header`, async ({ browser }) => {
    const size = { viewport: { width: 390, height: 820 }, colorScheme: scheme };
    const proto = await prototype(browser, size);
    const { page: app } = await dev(browser, { ...size, bypassCSP: true }); // only so the test can hide text
    await obsess(app); // seven plays of one song, like the prototype's first draft
    await hideText(app);
    for (const pg of [proto, app]) await pg.mouse.move(0, 0);
    const pairs: [string, string, string][] = [['draft card', '.deck .top-card', '.deck .top-card'], ['tab bar', '.nav', 'nav'], ['header', '.top', 'header']];
    const scores: Record<string, number> = {};
    for (const [name, ps, as] of pairs) {
      const [x, y] = [await proto.locator(ps).screenshot({ animations: 'disabled' }), await app.locator(as).screenshot({ animations: 'disabled' })];
      scores[name] = +(await pixelDiff(browser, x, y)).toFixed(4);
    }
    // The measure must notice a real difference: the app's card against the prototype in the other scheme is not
    // compared (cards keep their color), so the control is the tab bar against the prototype's other scheme.
    await proto.emulateMedia({ colorScheme: scheme === 'light' ? 'dark' : 'light' });
    const control = await pixelDiff(browser, await proto.locator('.nav').screenshot(), await app.locator('nav').screenshot());
    appendReport('fidelity', { scheme, scores, control: +control.toFixed(4), tolerance: Object.fromEntries(Object.keys(scores).map((k) => [k, limit(k)])) });
    expect(control).toBeGreaterThan(TOLERANCE * 5);
    for (const [name, v] of Object.entries(scores)) expect(v, `${name} differs from the prototype in ${scheme}`).toBeLessThanOrEqual(limit(name));
    await clean(app);
  });
}

/* Every prototype screen and sheet the web app has (D03-15, Wave 5A): the parts each screen shares with the prototype,
   compared in light and dark with the measure above. Each pair names what is compared; what the web app does not
   have (the share-card sheet, the You page's calendar, Taste Twin and sources, the capture sheet, which is a form on
   the Log page here) is listed in FIDELITY_NOT_BUILT and checked to stay absent, so the list cannot go stale. */
const FIDELITY_NOT_BUILT = ['share-card sheet', 'You: calendar', 'You: Taste Twin', 'You: sources', 'capture sheet'] as const;
for (const scheme of ['light', 'dark'] as const) {
  test(`every screen and sheet matches the prototype in ${scheme} mode`, async ({ browser }) => {
    test.setTimeout(180_000);
    const size = { viewport: { width: 390, height: 820 }, colorScheme: scheme, reducedMotion: 'reduce' as const };
    const proto = await prototype(browser, size);
    await proto.addStyleTag({ content: '#toast{display:none}' }); // its toasts would cover what is compared
    const act = (sel: string) => proto.evaluate((s) => (document.querySelector(s) as HTMLElement).click(), sel);
    const scores: Record<string, number> = {};
    const contrast: Record<string, number> = {}, compare = comparer(browser, proto, scores, contrast);
    const hide = hideText;
    // Tonight with three drafts in the prototype's three colors (music, watch, read).
    const a = await dev(browser, { ...size, bypassCSP: true });
    for (const [u, t] of [['https://open.spotify.com/track/', 'Song'], ['https://www.netflix.com/title/', 'Show'], ['https://www.goodreads.com/book/show/', 'Book']]) {
      for (let i = 0; i < 6; i++) await call(a.page, 'POST', '/v1/capture', { url: `${u}w${i}`, title: `${t} ${i}` });
      for (let i = 0; i < 7; i++) await call(a.page, 'POST', '/v1/capture', { url: `${u}x`, title: t });
    }
    await a.page.reload(); await a.page.locator('.top-card').waitFor(); await hide(a.page);
    await compare('Tonight: draft deck', '.deck', a.page, '.deck');
    await compare('Tonight: Delete and Post', '.main .choices', a.page, 'main .two');
    // Compose sheet.
    await act('#b-post'); await a.page.locator('#b-post').click(); await a.page.locator('dialog .card').waitFor();
    await expect(a.page.locator('dialog .demo-tag')).toHaveCount(0); // only the demo server labels its sheets
    await compare('Compose: preview card', '#preview .card', a.page, 'dialog .card');
    await compare('Compose: theme choice', '.sheet .seg', a.page, 'dialog .seg');
    await compare('Compose: take field', '#take', a.page, '#take', true);
    await compare('Compose: Back and Post', '.sheet .choices', a.page, 'dialog .two');
    await act('[data-act=close]'); await a.page.keyboard.press('Escape');
    // Before 9 PM: an account in London, where the server's 15:30 UTC is mid-afternoon.
    const early = await open(browser, { ...size, bypassCSP: true }); await early.goto(ORIGIN);
    expect(await call(early, 'POST', '/v1/dev/session', { handle: `e_${++n}`, country: 'GB', adult: true, terms: 1 })).toBe(200);
    await call(early, 'PUT', '/v1/privacy', { taste: true }); await early.reload();
    await expect(early.getByRole('heading', { name: 'Drafts open at 9 PM' })).toBeVisible(); await hide(early);
    await act('[data-act=time][data-v=before]');
    await compare('Tonight before 9 PM: action', '.main > .btn', early, 'main > .btn');
    await act('[data-act=reset]');
    // Ghost Mode on: the header control pressed, and the Tonight page's one action.
    const g = await dev(browser, { ...size, bypassCSP: true }, { taste: true, ghost: true }); await hide(g.page);
    await act('#ghostbtn');
    await compare('Ghost Mode: header control', '#ghostbtn', g.page, '#ghost');
    await compare('Ghost Mode: Tonight action', '.main > .btn', g.page, 'main > .btn');
    await act('#ghostbtn');
    // Friends: a single card and a collision, then its thread.
    const b = await dev(browser, { ...size, bypassCSP: true }), c = await dev(browser, { ...size, bypassCSP: true });
    for (const [x, y] of [[b, c], [c, b]] as const) await call(x.page, 'POST', '/v1/circle', { handle: y.handle });
    await obsess(b.page); await obsess(c.page);
    for (const x of [b, c]) { await x.page.locator('#b-post').click(); await x.page.locator('#publish').click(); await x.page.getByRole('heading', { name: 'Friends' }).waitFor(); }
    const d = await dev(browser, { ...size, bypassCSP: true });
    for (const [x, y] of [[b, d], [d, b]] as const) await call(x.page, 'POST', '/v1/circle', { handle: y.handle });
    for (let i = 0; i < 6; i++) await call(d.page, 'POST', '/v1/capture', { url: `https://store.steampowered.com/app/w${i}`, title: `Game ${i}` });
    for (let i = 0; i < 11; i++) await call(d.page, 'POST', '/v1/capture', { url: 'https://store.steampowered.com/app/x', title: 'Game' }); // Dev's eleven runs
    await d.page.reload(); await d.page.locator('#b-post').click(); await d.page.locator('#publish').click();
    await call(c.page, 'POST', `/v1/threads/${(await (await b.page.request.get(`${ORIGIN}/v1/feed`)).json()).items.find((i: { kind: string }) => i.kind === 'COLLISION_STACK').entityId}`, { body: 'Who hurt you, Kabir' }); // the prototype's first message, so the bubbles are the same width
    await b.page.reload(); await b.page.locator('.card.collide').waitFor(); await hide(b.page);
    await act('#n-friends');
    await compare('Friends: a friend\'s card', '.post > .card', b.page, '.post > .card:not(.collide)');
    await compare('Friends: collision', '.collide .card', b.page, '.card.collide');
    await act('.collide'); await b.page.getByRole('button', { name: /^Thread about/ }).first().click(); await b.page.locator('dialog .msg').waitFor();
    await compare('Thread: message', '.msg p', b.page, 'dialog .msg p');
    await compare('Thread: message field and Send', '#say', b.page, 'dialog form.row', true);
    await act('[data-act=close]'); await b.page.keyboard.press('Escape');
    // Log and You.
    // The prototype's log has five lines: music, a show, a book, music and a show.
    const e = await dev(browser, { ...size, bypassCSP: true });
    for (const [u, t] of [['https://open.spotify.com/track/a', 'A'], ['https://www.netflix.com/title/b', 'B'], ['https://www.goodreads.com/book/show/c', 'C'], ['https://open.spotify.com/track/d', 'D'], ['https://www.netflix.com/title/e', 'E']].reverse()) await call(e.page, 'POST', '/v1/capture', { url: u, title: t });
    await act('#n-log'); await e.page.getByRole('link', { name: 'Log' }).click(); await e.page.locator('ul.list').waitFor(); await hide(e.page);
    await compare('Log: list', '.main .panel', e.page, 'ul.list.panel');
    await act('#n-you'); await b.page.getByRole('link', { name: 'You' }).click(); await b.page.locator('#sw-taste').waitFor();
    await compare('You: a switch, on', '#sw-srcSpotify', b.page, '#sw-taste');
    expect(CARD_PARTS.every((c) => c in scores)).toBe(true);
    appendReport('fidelity', { scheme, scope: 'screens', scores, contrast, tolerance: Object.fromEntries(Object.keys(scores).map((k) => [k, limit(k)])), notBuilt: FIDELITY_NOT_BUILT });
    for (const [name, v] of Object.entries(scores)) expect.soft(v, `${name} differs from the prototype in ${scheme}`).toBeLessThanOrEqual(limit(name));
    for (const [name, v] of Object.entries(contrast)) expect.soft(v, `${name}: the outline must keep 3:1 (WCAG 1.4.11) in ${scheme}`).toBeGreaterThanOrEqual(3);
    // The parts the web app does not have stay absent, so this list is kept true.
    for (const [sel, what] of [['.story', 'share-card sheet'], ['.cal', 'You: calendar'], ['#sw-twin', 'You: Taste Twin'], ['[aria-label=Sources]', 'You: sources']] as const) {
      expect(FIDELITY_NOT_BUILT).toContain(what);
      expect(await b.page.locator(sel).count(), `${what} is built now: compare it with the prototype`).toBe(0);
    }
  });
}

test('the seven doors, door 2: no secret reaches the web bundle (D11-20)', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'reads files on disk; one engine is enough');
  const r = secretsIn(fileURLToPath(new URL('../apps/web/dist', import.meta.url)));
  expect(r.files).toBeGreaterThan(5);
  expect(r.found).toEqual([]);
});
