// Design tokens shared by the web and phone apps. Colors are OKLCH (perceptual lightness, chroma, hue);
// React Native cannot read OKLCH, so `hex()` converts them. No other file should invent a color.
export type Oklch = readonly [l: number, c: number, h: number];

export const CARD: Readonly<Record<string, Oklch>> = {
  MUSIC: [0.76, 0.14, 28], VIDEO: [0.76, 0.11, 272], FILM_TV: [0.76, 0.11, 272], BOOKS: [0.84, 0.15, 85],
  GAMES: [0.78, 0.13, 160], FITNESS: [0.78, 0.13, 160], PODCASTS: [0.8, 0.1, 210], SHOPPING: [0.8, 0.1, 210], LIFESTYLE: [0.8, 0.1, 210],
};
/** Ring colors for up to four people in a collision. */
export const COLLIDE: readonly Oklch[] = [CARD.MUSIC!, CARD.BOOKS!, CARD.VIDEO!, CARD.GAMES!];
/** Text on cards. Dark ink reads on every card color in both themes. */
export const INK = '#14171c';

const neutral = (bg: Oklch, surface: Oklch, fg: Oklch, muted: Oklch, line: Oklch, action: Oklch, on: Oklch, focus: Oklch, danger: Oklch, alert: Oklch) =>
  ({ bg, surface, fg, muted, line, action, on, focus, danger, alert });
export const LIGHT = neutral([0.96, 0.006, 210], [1, 0, 0], [0.25, 0.03, 230], [0.45, 0.025, 230], [0.85, 0.012, 220], [0.25, 0.03, 230], [1, 0, 0], [0.45, 0.2, 265], [0.45, 0.17, 20], [0.45, 0.17, 20]);
export const DARK = neutral([0.21, 0.02, 230], [0.27, 0.025, 230], [0.95, 0.008, 210], [0.76, 0.02, 220], [0.4, 0.03, 230], [0.95, 0.008, 210], [0.25, 0.03, 230], [0.78, 0.12, 270], [0.5, 0.18, 20], [0.78, 0.13, 20]);
export type Palette = { [K in keyof typeof LIGHT]: string };

/** OKLCH to sRGB hex (Björn Ottosson's OKLab matrices), clipped to the sRGB gamut. */
export function hex([l, c, h]: Oklch): string {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return '#' + lin.map((v) => {
    const x = Math.min(1, Math.max(0, v));
    const g = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(g * 255).toString(16).padStart(2, '0');
  }).join('');
}
export const palette = (p: typeof LIGHT): Palette => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, hex(v)])) as Palette;
export const css = ([l, c, h]: Oklch): string => `oklch(${+(l * 100).toFixed(2)}% ${c} ${h})`;

/* Source cards (owner's designs, 2026-12-11, docs/design/source-cards.md): a ring card from a known app takes that
   app's colours. These are the brands' own colours, so they are sRGB hex as the brands publish them, not OKLCH
   picks of ours, and the prototype's APPS table holds the same values (shared.test.ts compares them). `bg` is a CSS
   background: one colour or a linear gradient; `solid` is the colour a platform without gradients falls back to.
   `ink` is the card's text, `ring` the rings' stroke, `mark` and `markInk` the placeholder mark (the app's initial;
   no brand logo is used). Contrast is not WCAG for every app: the owner kept his colours for the prototype. */
export interface SourceLook { name: string; bg: string; solid: string; ink: string; ring: string; mark: string; markInk: string }
const look = (name: string, bg: string, ink: string, ring: string, mark: string, markInk: string): SourceLook =>
  ({ name, bg, solid: /#[0-9a-f]{6}/i.exec(bg)![0], ink, ring, mark, markInk });
export const SOURCES: Readonly<Record<string, SourceLook>> = {
  netflix: look('Netflix', '#000000', '#ffffff', '#e50914', '#e50914', '#ffffff'),
  prime: look('Prime Video', 'linear-gradient(160deg,#2a9bff,#0a63ec)', '#ffffff', '#003c9e', '#0a4fbf', '#ffffff'),
  jiohotstar: look('JioHotstar', 'linear-gradient(135deg,#1347e8 0%,#5b2fe3 45%,#b222d6 80%,#e02bc0 100%)', '#ffffff', '#14005a', '#1d1f8a', '#ffffff'),
  youtube: look('YouTube', '#f20000', '#ffffff', '#7a0000', '#ffffff', '#f20000'),
  zomato: look('Zomato', '#e23744', '#ffffff', '#7d0a16', '#c41d2c', '#ffffff'),
  swiggy: look('Swiggy', 'linear-gradient(160deg,#ff8f1f,#f4661b)', '#ffffff', '#a53a00', '#ffffff', '#f4661b'),
  reddit: look('Reddit', 'linear-gradient(160deg,#ff5214,#f0260c)', '#ffffff', '#8e1200', '#ffffff', '#f0260c'),
  instagram: look('Instagram', 'linear-gradient(30deg,#ffc433 0%,#fa5a26 22%,#ee1d6d 48%,#b12bd0 74%,#5a3fe0 100%)', '#ffffff', '#4a0040', '#ffffff', '#d4246f'),
  district: look('District', 'linear-gradient(135deg,#7a34e6,#3c2ee0 55%,#1f3fe0)', '#ffffff', '#14005e', '#2a2bb8', '#ffffff'),
  amazon: look('Amazon', 'linear-gradient(160deg,#ffffff,#e9edf0)', '#14171c', '#5e6a75', '#ffffff', '#14171c'),
  spotify: look('Spotify', '#1ed760', '#14171c', '#0b5a2a', '#14171c', '#1ed760'),
  applemusic: look('Apple Music', 'linear-gradient(160deg,#ff3b63,#f01b48)', '#ffffff', '#8a0020', '#ffffff', '#f01b48'),
  ytmusic: look('YouTube Music', '#f2000f', '#ffffff', '#7a0008', '#ffffff', '#f2000f'),
  flipkart: look('Flipkart', '#ffe500', '#1f52c4', '#8a7a00', '#2874f0', '#ffe500'),
  bookmyshow: look('BookMyShow', '#e51937', '#ffffff', '#7d0012', '#c50f2b', '#ffffff'),
};
/** The hosts of each source, most specific first (YouTube Music before YouTube). */
const SOURCE_HOSTS: readonly (readonly [string, string])[] = [
  ['music.youtube.com', 'ytmusic'], ['music.apple.com', 'applemusic'], ['open.spotify.com', 'spotify'], ['netflix.com', 'netflix'],
  ['primevideo.com', 'prime'], ['jiohotstar.com', 'jiohotstar'], ['hotstar.com', 'jiohotstar'], ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['zomato.com', 'zomato'], ['swiggy.com', 'swiggy'], ['reddit.com', 'reddit'], ['instagram.com', 'instagram'], ['district.in', 'district'],
  ['amazon.in', 'amazon'], ['amazon.com', 'amazon'], ['flipkart.com', 'flipkart'], ['bookmyshow.com', 'bookmyshow'],
];
/** The source app of a cultural entity, from its canonical URL; null for any other site. */
export function sourceOf(url: string | null | undefined): string | null {
  let host: string;
  try { host = new URL(url ?? '').hostname.toLowerCase().replace(/^(www|m)\./, ''); } catch { return null; }
  return SOURCE_HOSTS.find(([h]) => host === h || host.endsWith(`.${h}`))?.[1] ?? null;
}
