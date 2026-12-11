/* The label a person sees for each place they are signed in (ID-01, ASVS 5.0 7.5.2): enough to recognise "Firefox on
   Windows" or "Echo app on iPhone", and nothing more. It is built from a fixed vocabulary, so the stored label can
   never carry a version number, a build string, a device model or anything else that narrows down one device: the
   raw User-Agent and the IP address are never stored with a session. Google's and GitHub's session lists show the
   same coarse browser-and-system pair. */

export type SessionKind = 'WEB' | 'EXTENSION' | 'MOBILE';

// Order matters: Edge, Opera and Samsung Internet also say Chrome, and Chrome also says Safari.
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'], [/\bOPR\/|\bOpera\b/, 'Opera'], [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\bFirefox\/|\bFxiOS\//, 'Firefox'], [/\bChrome\/|\bCriOS\/|\bChromium\//, 'Chrome'], [/\bSafari\//, 'Safari'],
];
// iPads that ask for the desktop site say Macintosh; they are still signed in from a Mac-like browser, which is what
// the person sees on screen, so they are labelled macOS.
const SYSTEMS: [RegExp, string][] = [
  [/\biPhone\b/, 'iPhone'], [/\biPad\b/, 'iPad'], [/\bAndroid\b/, 'Android'], [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'], [/\bMac OS X\b|\bMacintosh\b/, 'macOS'], [/\bLinux\b/, 'Linux'],
];
// Native HTTP stacks: the Echo app's requests come from React Native's networking, which names the platform's.
const NATIVE: [RegExp, string][] = [[/\bCFNetwork\/|\bDarwin\//, 'iPhone'], [/\bokhttp\//i, 'Android']];

const first = (ua: string, table: [RegExp, string][]): string | null => table.find(([re]) => re.test(ua))?.[1] ?? null;

/** The coarse label for a new session of `kind`, from the request's User-Agent header (absent or not a string: none). */
export function deviceLabel(kind: SessionKind, userAgent: unknown): string {
  const ua = typeof userAgent === 'string' ? userAgent.slice(0, 512) : '';
  const system = first(ua, SYSTEMS) ?? first(ua, NATIVE), browser = first(ua, BROWSERS);
  if (kind === 'MOBILE') return system ? `Echo app on ${system}` : 'Echo app';
  if (kind === 'EXTENSION') return browser ? `Echo extension in ${browser}` : 'Echo extension';
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? (system ? `Browser on ${system}` : 'Web browser');
}
