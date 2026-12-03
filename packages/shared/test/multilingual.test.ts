/* Finding E-7 (D10-10, D05-04): secrets and special categories are caught beyond English, in Indian languages
   and native digits, without flagging ordinary titles in those languages. */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { asciiDigits, guardCapture, isSecretText, isSpecialCategory } from '../src/privacy/sensitiveCategoryGuard.ts';

const SECRETS = ['आपका OTP 482913 है', '482913 आपका ओटीपी है', 'आपका पिन 4821 है', 'আপনার ওটিপি ৪৮২৯১৩', 'మీ ఓటీపీ ౪౮౨౯౧౩', 'మీ పాస్‌వర్డ్ 99123',
  'உங்கள் கடவுச்சொல் 1234', 'ஓடிபி 552211', 'ನಿಮ್ಮ ಪಿನ್ ೧೨೩೪', 'ಒಟಿಪಿ: 774411', 'Tu código de verificación es 4821', 'Sua senha: 123456', 'mot de passe : 9912',
  'Ihr Bestätigungscode lautet 4821', 'PIN 4821', 'card ४१११ ११११ ११११ ११११',
  // Review of the fixes, finding 8: postal wordings were exempted; a bare PIN with a number still is not.
  'PIN: 482913', 'PIN no. 4821', 'Your PIN 482913 expires today', 'pin 500001', 'PIN-482913', 'postal code 500001, PIN 4821',
  'PIN no. 012345', 'PIN no. 48291']; // no Indian postal code starts with 0 or has five digits
const ORDINARY = ['Lofi set 2024', 'पिनकोड 500001 hyderabad', 'pin code 500001', 'ಪಿನ್ ಕೋಡ್ 560001', 'Top 100 pins', 'spinning class 45 min', 'तुम ही हो (Aashiqui 2)',
  'Naatu Naatu 2022', 'சூப்பர் ஹிட் பாடல்கள் 2023', 'ಕನ್ನಡ ಹಾಡು 1990', 'Despacito 2017', 'Passwortlos glücklich',
  // The reviewer's postal wordings (finding 8), and a few more of the same kind.
  'PIN-code 500001', 'pin-code 560001', 'Pin no. 500001 Hyderabad', 'PIN: 500 001 Hyderabad', 'postal pin 500001',
  'Pin_code 110001 Delhi', 'Area PIN 400001', 'pin number 600001', 'पिन-कोड 500001'];
const SPECIAL = ['कैंसर से लड़ाई', 'कैंसरों पर डॉक्यूमेंट्री', 'క్యాన్సర్ చికిత్స', 'தேர்தல் முடிவுகள்', 'ಚುನಾವಣೆ 2024', 'Cáncer de mama', 'Câncer', 'grossesse semaine 12', 'Abtreibung Debatte', 'মসজিদ', 'ആത്മഹത്യ'];
const PLAIN = ['Husn', 'spinning class', 'ಕನ್ನಡ ಹಾಡು', 'हम्मा हम्मा', 'Ilaiyaraaja hits', 'Kirchenmusik? no', 'canceraction is not a word here'];

describe('secrets in any supported language are never stored', () => {
  it.each(SECRETS)('%s is a secret', (t) => expect(isSecretText(t)).toBe(true));
  it.each(ORDINARY)('%s is not', (t) => expect(isSecretText(t)).toBe(false));
  it('a capture whose title holds a code in Telugu digits is refused', () => {
    expect(guardCapture({ url: 'https://www.youtube.com/watch?v=abcdef12', title: 'మీ ఓటీపీ ౪౮౨౯౧౩' })).toEqual({ allowed: false, reason: 'CREDENTIAL' });
  });
});
describe('special categories in any supported language need separate consent', () => {
  it.each(SPECIAL)('%s is special', (t) => expect(isSpecialCategory(t)).toBe(true));
  it.each(PLAIN)('%s is not', (t) => expect(isSpecialCategory(t)).toBe(false));
  it('a Hindi health title is marked sensitive, not blocked', () => {
    expect(guardCapture({ url: 'https://www.youtube.com/watch?v=abcdef12', title: 'कैंसर से लड़ाई' })).toMatchObject({ allowed: true, sensitive: true });
  });
});
describe('native digits', () => {
  it('every Unicode decimal digit block reads as 0 to 9', () => {
    for (const zero of [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xff10])
      expect(asciiDigits(Array.from({ length: 10 }, (_, i) => String.fromCodePoint(zero + i)).join(''))).toBe('0123456789');
  });
  it('property: a card number with a valid check digit is caught in any script', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 15, maxLength: 15 }), fc.constantFrom(0x30, 0x966, 0xc66, 0xbe6, 0xce6, 0x9e6), (body, zero) => {
      let sum = 0;
      for (let i = 0; i < 15; i++) { let n = body[14 - i]!; if (i % 2 === 0) n = n * 2 > 9 ? n * 2 - 9 : n * 2; sum += n; }
      const digits = [...body, (10 - (sum % 10)) % 10].map((d) => String.fromCodePoint(zero + d)).join('');
      expect(isSecretText(`card ${digits}`)).toBe(true);
    }), { numRuns: 200 });
  });
});
