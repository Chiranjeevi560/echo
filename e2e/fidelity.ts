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
/** Cards are held closer than whole screens in both apps (review of Wave 5A slices 1-3, M1): their art is drawn on the
    whole-pixel grid and in the prototype's own colors, so anything over 1% is a real difference, such as a missing
    card in the stack or a ring off by half a pixel. Every card scores 0.04% or less on macOS and in CI's Ubuntu image
    (docs/WORK_LOG.md, Wave 5A slice 1), so 0.5% leaves twelve times that and still fails a ring half a pixel off
    (0.56%). Tightened from 1% in that slice; never widened. */
export const CARD_TOLERANCE = 0.005;
export const CARD_PARTS = ['Tonight: draft deck', 'Compose: preview card', "Friends: a friend's card", 'Friends: collision'] as const;
/** The tolerance a compared part is held to. */
export const limit = (name: string): number => [...CARD_PARTS, 'draft card'].includes(name) ? CARD_TOLERANCE : TOLERANCE;
const FONT = readFileSync(new URL('./fonts/Inter-Regular.ttf', import.meta.url)).toString('base64');
/** SVG text (the initial at the centre of a source card's rings) is painted with `fill`, which -webkit-text-fill-color
    may not reach, so it is made transparent too: text is hidden wherever it is drawn. */
export const NO_TEXT = `@font-face{font-family:EchoFidelity;src:url(data:font/ttf;base64,${FONT}) format('truetype')}*,*::before,*::after{font-family:EchoFidelity!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important;text-shadow:none!important;transition:none!important;animation:none!important}svg text{fill:transparent!important}.hint{display:none!important}`;
/** Applies `css`, then fails unless the page really measures text in the test font. `document.fonts.check()` cannot
 *  prove that: it answers true for a family no rule declares (review of Wave 5A slices 1 to 3, M3). So the font must
 *  load, and a line set in it must measure differently from the same line in a family that does not exist, which
 *  falls back to the browser default, as Chromium's web tests refuse to run without their bundled fonts. */
export async function useFont(p: Page, css: string): Promise<void> {
  await p.addStyleTag({ content: css });
  const why = await p.evaluate(async () => {
    try { await document.fonts.load('16px EchoFidelity'); } catch { return 'the font file did not load'; }
    await document.fonts.ready;
    const g = document.createElement('canvas').getContext('2d')!;
    const width = (font: string) => { g.font = font; return g.measureText('Echo fidelity 0123456789 Wg').width; };
    if (width('16px EchoFidelity') === width('16px EchoFidelityAbsent')) return 'text measures the same as the fallback font';
    return '';
  });
  if (why) throw new Error(`the fidelity test font (e2e/fonts/Inter-Regular.ttf) is not in use: ${why}`);
}
/** Hides text and sets the one test font; fails if the page is not using it. */
export const hideText = (p: Page): Promise<void> => useFont(p, NO_TEXT);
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
