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

/* Beyond English (finding E-7, D10-10, D05-04). JavaScript's \b only knows ASCII letters, so these lists use their
   own boundary: no letter, combining mark or digit just before the word. Indic words take case endings, so only
   the start is bounded there; Latin-script words are bounded on both sides. Native digits (०-९, ౦-౯, ௦-௯, ೦-೯,
   Arabic-Indic and others) are read as digits for codes and card numbers. */
const START = '(?<![\\p{L}\\p{M}\\p{N}])', END = '(?![\\p{L}\\p{M}\\p{N}])';
const words = (indic: string[], latin: string[]) => new RegExp(`${START}(?:${indic.join('|')})|${START}(?:${latin.join('|')})${END}`, 'iu');
/* "PIN" is also India's postal code (review of the fixes, finding 8). These are read as addresses, not credentials:
   "pin code", "pincode", "pin-code", "pin_code" and "pin.code" when a six-digit postal code or no number follows;
   "postal pin", "area pin" and "zip pin"; "pin no." or "pin number" before a six-digit postal code; and a six-digit
   postal code written 3 + 3 ("500 001"), which a secret PIN never is. "PIN 4821", "PIN: 482913" and "pin-code 4821"
   stay credentials (fail safe). Final review of Wave 2B, finding 3: the exemptions let real PINs through, so none of
   them holds in a title that also names a bank, a card, UPI, an ATM or a wallet (BANKING_PIN below): UPI PINs are 4
   or 6 digits. The trade-off left (owner decision recorded in D05-04): "pin no. 482913" with no banking word reads
   as a postal code. */
const POSTAL_CODE = '[1-9]\\p{Nd}{2}(?:\\p{Nd}{3}|\\s\\p{Nd}{3})(?!\\p{Nd})';
// After "code": a postal code, or no number at all.
const POSTAL_AFTER = `(?:[^\\p{Nd}]{0,24}${POSTAL_CODE}|(?![^\\p{Nd}]{0,24}\\p{Nd}))`;
// The code forms ("pincode 4821") are credentials unless a postal code or nothing numeric follows.
const PIN_CODE = `pin[\\s_.-]?code(?!${POSTAL_AFTER})`;
const INDIC_CODE = `[\\s-]?(?:कोड|কোড|కోడ్|ಕೋಡ್)${POSTAL_AFTER}`;
const PIN = `(?<!(?:postal|area|zip)[\\s-]+)pin(?![\\s_.-]?code|\\s*(?:no\\.?|number)\\s*[:#-]?\\s*${POSTAL_CODE}|\\s*[:#-]?\\s*[1-9]\\p{Nd}{2}\\s\\p{Nd}{3}(?!\\p{Nd}))`;
// Password, one-time code, verification code and PIN in Hindi and Marathi, Bengali, Telugu, Tamil, Kannada, Malayalam, Spanish, Portuguese, French and German.
const SECRET_WORD = words(
  ['पासवर्ड', 'ओटीपी', 'ओ\\.टी\\.पी', 'सत्यापन कोड', `पिन(?!${INDIC_CODE})`, 'गुप्त कोड', 'पासकोड', 'পাসওয়ার্ড', 'ওটিপি', 'যাচাইকরণ কোড', `পিন(?!${INDIC_CODE})`,
    'పాస్వర్డ్', 'ఓటీపీ', 'ఓటిపి', 'ధృవీకరణ కోడ్', `పిన్(?!${INDIC_CODE})`, 'கடவுச்சொல்', 'ஓடிபி', 'ஓ\\.டி\\.பி', 'சரிபார்ப்பு குறியீடு', 'பின் எண்',
    'ಪಾಸ್ವರ್ಡ್', 'ಒಟಿಪಿ', 'ಓಟಿಪಿ', 'ಪರಿಶೀಲನಾ ಕೋಡ್', `ಪಿನ್(?!${INDIC_CODE})`, 'പാസ്‌വേഡ്', 'പാസ്വേഡ്', 'ഒടിപി'],
  ['otp', PIN, PIN_CODE, 'password', 'passcode', 'cvv', 'contraseña', 'clave', 'código de verificación', 'senha', 'código de verificação', 'mot de passe',
    'code de vérification', 'passwort', 'kennwort', 'bestätigungscode']);
const NUMBER = '\\p{Nd}{3,}';
// A PIN beside a bank, card, UPI, ATM or wallet word is a credential whatever postal wording it uses (finding 3).
const BANK_WORD = words(['बैंक', 'एटीएम', 'यूपीआई', 'कार्ड', 'ব্যাংক', 'এটিএম', 'ইউপিআই', 'কার্ড', 'బ్యాంక్', 'ఏటీఎం', 'యూపీఐ', 'కార్డ్', 'வங்கி', 'ஏடிஎம்', 'யுபிஐ', 'கார்டு',
  'ಬ್ಯಾಂಕ್', 'ಎಟಿಎಂ', 'ಯುಪಿಐ', 'ಕಾರ್ಡ್'], ['upi', 'atm', 'cards?', 'debit', 'credit', 'bank(?:ing)?', 'net\\s?banking', 'wallet', 'paytm', 'phonepe', 'gpay', 'bhim']);
const ANY_PIN = new RegExp(`${START}(?:pin|पिन|পিন|పిన్|ಪಿನ್|பின்)`, 'iu');
const BANKING_PIN = (t: string): boolean => BANK_WORD.test(t) && ANY_PIN.test(t) && new RegExp(NUMBER, 'u').test(t);
const SECRET_NEAR = new RegExp(`(?:${SECRET_WORD.source})[^\\p{Nd}]{0,24}${NUMBER}|${NUMBER}[^\\p{Nd}]{0,24}(?:${SECRET_WORD.source})`, 'iu');
// Special categories (health, sexuality, dating, politics, religion) in the same languages.
const SPECIAL_WORD = words(
  ['कैंसर', 'एचआईवी', 'गर्भपात', 'गर्भावस्था', 'अवसाद', 'डिप्रेशन', 'आत्महत्या', 'थेरेपी', 'डेटिंग', 'अश्लील', 'चुनाव', 'मस्जिद', 'मंदिर', 'गिरजाघर',
    'ক্যান্সার', 'গর্ভপাত', 'আত্মহত্যা', 'বিষণ্ণতা', 'নির্বাচন', 'মসজিদ', 'মন্দির',
    'క్యాన్సర్', 'గర్భస్రావం', 'ఆత్మహత్య', 'డిప్రెషన్', 'డేటింగ్', 'ఎన్నిక', 'దేవాలయ', 'మసీదు', 'చర్చి',
    'புற்றுநோய்', 'கருக்கலைப்பு', 'தற்கொலை', 'மனச்சோர்வு', 'டேட்டிங்', 'தேர்தல்', 'கோயில்', 'மசூதி', 'தேவாலய',
    'ಕ್ಯಾನ್ಸರ್', 'ಗರ್ಭಪಾತ', 'ಆತ್ಮಹತ್ಯೆ', 'ಖಿನ್ನತೆ', 'ಡೇಟಿಂಗ್', 'ಚುನಾವಣೆ', 'ದೇವಸ್ಥಾನ', 'ಮಸೀದಿ',
    'കാൻസർ', 'ആത്മഹത്യ', 'ഗർഭഛിദ്രം', 'തിരഞ്ഞെടുപ്പ്'],
  ['cáncer', 'câncer', 'aborto', 'avortement', 'abtreibung', 'embarazo', 'gravidez', 'grossesse', 'schwangerschaft', 'depresión', 'depressão', 'dépression',
    'suicidio', 'suicídio', 'selbstmord', 'suizid', 'terapia', 'thérapie', 'therapie', 'elecciones', 'eleição', 'eleições', 'élection', 'élections',
    'iglesia', 'igreja', 'église', 'kirche', 'mezquita', 'mesquita', 'mosquée', 'moschee']);

/** Reads every decimal digit, in any script, as its ASCII digit. */
export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (c) => {
    let cp = c.codePointAt(0)!, v = 0;
    while (v < 9 && /\p{Nd}/u.test(String.fromCodePoint(cp - 1))) { cp--; v++; } // digit blocks run 0 to 9 in order
    return String(v);
  });
}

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
export const isSecretText = (s: string): boolean => { const t = cleanText(s); return SECRET_TEXT.test(t) || SECRET_NEAR.test(t) || BANKING_PIN(t) || luhn(asciiDigits(t)); };
export const isSpecialCategory = (s: string): boolean => { const t = cleanText(s); return SPECIAL.test(t) || SPECIAL_WORD.test(t); };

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
