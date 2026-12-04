/* Screenshot comparison against prototype/echo.html (D03-15), shared by the web and phone tests. Both pages render in
   the same engine at the prototype's phone width, with web fonts blocked (the prototype's Google Fonts) and all text
   made invisible, so the comparison is of shape, color, spacing and art. The diff runs in a blank page on a canvas:
   the share of pixels whose color differs by more than 40 in any channel. A size difference over 2 px fails outright. */
import { readFileSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';

export const TOLERANCE = 0.06;
/** The phone's cards use the prototype's own colors (not the shared OKLCH tokens the web keeps), so they are held closer. */
export const CARD_TOLERANCE = 0.01;
export const NO_TEXT = '*,*::before,*::after{-webkit-text-fill-color:transparent!important;caret-color:transparent!important;text-shadow:none!important;transition:none!important;animation:none!important}.hint{display:none!important}';
const PROTOTYPE = readFileSync(new URL('../prototype/echo.html', import.meta.url), 'utf8');

/** The prototype in a page of its own, fonts blocked. Its 8 px body margin contradicts its own "full-bleed on
    mobile" and is removed; nothing else is changed. */
export async function prototype(browser: Browser, opts: { viewport: { width: number; height: number }; colorScheme: 'light' | 'dark' }): Promise<Page> {
  const p = await (await browser.newContext(opts)).newPage();
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.setContent(PROTOTYPE);
  await p.addStyleTag({ content: `body{margin:0}${NO_TEXT}` });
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
