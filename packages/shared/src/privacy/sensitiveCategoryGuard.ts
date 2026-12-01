export const DOMAINS = ['MUSIC', 'VIDEO', 'FILM_TV', 'BOOKS', 'GAMES', 'PODCASTS', 'FITNESS', 'SHOPPING', 'LIFESTYLE'] as const;
export type Domain = (typeof DOMAINS)[number];
export type BlockReason = 'BAD_URL' | 'BAD_TITLE' | 'PRIVATE_HOST' | 'FINANCE' | 'MEDICAL_RECORD' | 'CREDENTIAL';
export type GuardResult =
  | { allowed: true; domain: Domain; canonicalUrl: string; slug: string; title: string; sensitive: boolean }
  | { allowed: false; reason: BlockReason };

const HOSTS: readonly (readonly [string, Domain])[] = [
  ['music.youtube.com', 'MUSIC'], ['open.spotify.com', 'MUSIC'], ['music.apple.com', 'MUSIC'],
  ['youtube.com', 'VIDEO'], ['youtu.be', 'VIDEO'], ['netflix.com', 'FILM_TV'], ['letterboxd.com', 'FILM_TV'], ['imdb.com', 'FILM_TV'],
  ['goodreads.com', 'BOOKS'], ['store.steampowered.com', 'GAMES'], ['podcasts.apple.com', 'PODCASTS'],
  ['strava.com', 'FITNESS'], ['amazon.com', 'SHOPPING'], ['amazon.in', 'SHOPPING'], ['flipkart.com', 'SHOPPING'], ['myntra.com', 'SHOPPING'],
];
const FINANCE_HOST = /(^|[.-])\w*bank\w*[.-]|(^|\.)(paypal|paytm|phonepe|razorpay|stripe|chase|hdfc|icici|venmo|wise|revolut|coinbase)\w*\./;
const MEDICAL_HOST = /(^|\.)(mychart|practo|patientportal|healthrecords?|abdm)\w*\.|hospital|clinic|patient/;
const CREDENTIAL_PATH = /(^|\/)(log-?in|sign-?in|oauth2?|sso|authorize|password|passwd|reset-?password|otp|2fa|mfa|checkout|payments?|billing|wallet)(\/|$|\.)/i;
const MEDICAL_PATH = /(^|\/)(lab-?results?|medical-?records?|prescriptions?|test-?results?)(\/|$)/i;
const SECRET_TEXT = /\b(otp|one[- ]time (code|password)|verification code|password|passcode|cvv)\b\W{0,12}(is\W{0,3})?[\w-]*\d{3,}/i;
// Special categories. Stored only with separate consent, and never used for ads.
const SPECIAL =
  /\b(therap(y|ist)|rehab|diagnos(is|ed)|cancer|hiv|abortion|pregnan(t|cy)|depress(ion|ed)|suicid(e|al)|anxiety|tinder|bumble|hinge|grindr|dating|gay|lesbian|bisexual|transgender|queer|porn\w*|nsfw|xxx|erotic\w*|onlyfans|election|political|bjp|congress party|republican|democrat|sermon|quran|bible|church|mosque|temple|trade union)\b/iu;

function luhn(text: string): boolean {
  for (const m of text.matchAll(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g)) {
    const d = m[0].replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
      sum += n;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}
export const cleanText = (s: string): string =>
  s.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[​-‏⁠﻿]/g, '').trim();
export const isSecretText = (s: string): boolean => SECRET_TEXT.test(s) || luhn(s);
export const isSpecialCategory = (s: string): boolean => SPECIAL.test(s);

export function guardCapture(input: { url: string; title: string }): GuardResult {
  const no = (reason: BlockReason): GuardResult => ({ allowed: false, reason });
  let u: URL;
  let path: string;
  try {
    u = new URL(input.url);
    path = u.pathname.replace(/\/+$/, '');
  } catch {
    return no('BAD_URL');
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return no('BAD_URL');
  const host = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^(www|m)\./, '');
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(host) || /\.(local|internal|lan|home|corp|localhost|test|onion|arpa)$/.test(host)) return no('PRIVATE_HOST');
  let words: string;
  try {
    words = decodeURIComponent(path);
  } catch {
    return no('BAD_URL');
  }
  if (FINANCE_HOST.test(host)) return no('FINANCE');
  if (MEDICAL_HOST.test(host) || MEDICAL_PATH.test(words)) return no('MEDICAL_RECORD');
  const title = cleanText(input.title);
  if (CREDENTIAL_PATH.test(words) || isSecretText(title) || isSecretText(words)) return no('CREDENTIAL');
  if (!title || title.length > 200) return no('BAD_TITLE');
  const v = host === 'youtube.com' || host.endsWith('.youtube.com') ? u.searchParams.get('v') : null;
  if (v !== null && !/^[\w-]{6,20}$/.test(v)) return no('BAD_URL');
  const tail = v ? `${path}?v=${v}` : path; // every other query parameter is dropped
  if (tail === '' || tail.length > 120 || host.length > 60) return no('BAD_URL');
  let domain: Domain = HOSTS.find(([h]) => host === h || host.endsWith(`.${h}`))?.[1] ?? 'LIFESTYLE';
  if (host === 'open.spotify.com' && /^\/(episode|show)\//.test(path)) domain = 'PODCASTS';
  const text = `${title} ${host} ${words}`.replace(/[-_/+.]/g, ' ');
  return { allowed: true, domain, canonicalUrl: `https://${host}${tail}`, slug: `${host}${tail}`, title, sensitive: isSpecialCategory(text) };
}
