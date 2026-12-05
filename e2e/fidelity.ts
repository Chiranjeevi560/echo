/* Screenshot comparison against prototype/echo.html (D03-15), shared by the web and phone tests. Both pages render in
   the same engine at the prototype's phone width, with web fonts blocked (the prototype's Google Fonts) and all text
   made invisible, so the comparison is of shape, color, spacing and art. Text still sizes some parts (a label's width,
   a row's height), so both pages get one font, loaded from a file in this folder (e2e/fonts, Inter, OFL 1.1) with no
   fallback, the way Chromium's own screen tests ship their fonts: system fonts differ by machine (on CI's Linux the
   prototype's system-ui and react-native-web's "System" became different fonts, run 47475638368), and the comparison
   is of the design, not of whatever fonts a machine has. hideText() fails if that font did not load. The diff runs in a blank page on a canvas:
   the share of pixels whose color differs by more than 40 in any channel. A size difference over 2 px fails outright. */
import { readFileSync } from 'node:fs';
import type { Browser, Locator, Page } from '@playwright/test';

export const TOLERANCE = 0.06;
/** The phone's cards use the prototype's own colors (not the shared OKLCH tokens the web keeps), so they are held closer. */
export const CARD_TOLERANCE = 0.01;
const FONT = readFileSync(new URL('./fonts/Inter-Regular.ttf', import.meta.url)).toString('base64');
export const NO_TEXT = `@font-face{font-family:EchoFidelity;src:url(data:font/ttf;base64,${FONT}) format('truetype')}*,*::before,*::after{font-family:EchoFidelity!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important;text-shadow:none!important;transition:none!important;animation:none!important}.hint{display:none!important}`;
/** Hides text and sets the one test font, then waits for that font and fails if the page is not using it. */
export async function hideText(p: Page): Promise<void> {
  await p.addStyleTag({ content: NO_TEXT });
  const ok = await p.evaluate(async () => { await document.fonts.load('16px EchoFidelity'); await document.fonts.ready; return document.fonts.check('16px EchoFidelity'); });
  if (!ok) throw new Error('the fidelity test font (e2e/fonts/Inter-Regular.ttf) did not load');
}
const PROTOTYPE = readFileSync(new URL('../prototype/echo.html', import.meta.url), 'utf8');

/** The prototype in a page of its own, fonts blocked. Its 8 px body margin contradicts its own "full-bleed on
    mobile" and is removed; nothing else is changed. */
export async function prototype(browser: Browser, opts: { viewport: { width: number; height: number }; colorScheme: 'light' | 'dark' }): Promise<Page> {
  const p = await (await browser.newContext(opts)).newPage();
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.setContent(PROTOTYPE);
  await p.addStyleTag({ content: 'body{margin:0}' });
  await hideText(p);
  return p;
}
export async function pixelDiff(browser: Browser, a: Buffer, b: Buffer): Promise<number> {
  const ctx = await browser.newContext(), c = await ctx.newPage();
  try {
    return await c.evaluate(async ([x, y]) => {
      const load = async (s: string) => createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
      const [i, j] = await Promise.all([load(x!), load(y!)]);
      if (Math.abs(i.width - j.width) > 2 || Math.abs(i.height - j.height) > 2) return 1;
      const w = Math.min(i.width, j.width), h = Math.min(i.height, j.height);
      const px = (im: ImageBitmap) => { const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d')!; g.drawImage(im, 0, 0); return g.getImageData(0, 0, w, h).data; };
      const d1 = px(i), d2 = px(j); let bad = 0;
      for (let k = 0; k < d1.length; k += 4) if (Math.max(Math.abs(d1[k]! - d2[k]!), Math.abs(d1[k + 1]! - d2[k + 1]!), Math.abs(d1[k + 2]! - d2[k + 2]!)) > 40) bad++;
      return bad / (w * h);
    }, [a.toString('base64'), b.toString('base64')]);
  } finally { await ctx.close(); }
}
/** WCAG contrast between an element's top border color and its background color, as the browser computes them
 *  (each painted on a canvas, so any color syntax works). Used where the app keeps a field outline of at least 3:1
 *  (WCAG 1.4.11) and the prototype's is fainter. */
export async function edgeContrast(el: Locator): Promise<number> {
  return el.evaluate((e) => {
    const cs = getComputedStyle(e), g = new OffscreenCanvas(1, 1).getContext('2d')!;
    const rgb = (c: string) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3)); };
    const lum = (v3: number[]) => { const [r, gg, b] = v3.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!; };
    const a = lum(rgb(cs.borderTopColor)), b = lum(rgb(cs.backgroundColor));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

/** Compares one part of the prototype with one part of an app page, both scrolled to the middle of the screen (clear
 *  of floating bars) and settled. `outline`: the element is or holds a text field; its inside is compared, 2 px in from
 *  the edge, and its outline is not, because the apps keep an outline of at least 3:1 against the field (WCAG 1.4.11)
 *  where the prototype's is fainter; that ratio is recorded in `contrast` for the caller to assert. */
export function comparer(browser: Browser, proto: Page, scores: Record<string, number>, contrast: Record<string, number>) {
  return async (name: string, ps: string, app: Page, as: string, outline = false) => {
    const shot = async (pg: Page, sel: string) => {
      const l = pg.locator(sel).first();
      await l.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await pg.mouse.move(0, 0); await pg.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
      if (!outline) return l.screenshot({ animations: 'disabled' });
      const r = (await l.boundingBox())!;
      if (pg === app) contrast[name] = +(await edgeContrast(pg.locator(`${sel} :is(.field, input), ${sel}:is(.field, input)`).first())).toFixed(2);
      return pg.screenshot({ animations: 'disabled', clip: { x: r.x + 2, y: r.y + 2, width: r.width - 4, height: r.height - 4 } });
    };
    const [x, y] = [await shot(proto, ps), await shot(app, as)];
    scores[name] = +(await pixelDiff(browser, x, y)).toFixed(4);
    if (process.env.FIDELITY_DEBUG) {
      const { writeFileSync } = await import('node:fs'), f = `${process.env.FIDELITY_DEBUG}/${name.replace(/\W+/g, '_')}`;
      console.log(name, JSON.stringify(await proto.locator(ps).first().boundingBox()), JSON.stringify(await app.locator(as).first().boundingBox()));
      writeFileSync(`${f}-p.png`, x); writeFileSync(`${f}-a.png`, y);
    }
  };
}
