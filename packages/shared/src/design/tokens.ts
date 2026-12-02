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
