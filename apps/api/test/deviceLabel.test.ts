import { describe, expect, it } from 'vitest';
import { deviceLabel } from '../src/domain/deviceLabel.ts';

// ID-01: the label a person sees for each sign-in. A fixed vocabulary, so nothing that narrows down one device (a
// version, a build, a model) is ever stored with a session.
describe('device labels for the sign-in list', () => {
  const UA = {
    chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
    operaLinux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0',
    samsungAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    rnIos: 'Echo/1 CFNetwork/1568.200.51 Darwin/24.1.0', rnAndroid: 'okhttp/4.12.0',
  };
  it.each([
    ['WEB', UA.chromeMac, 'Chrome on macOS'], ['WEB', UA.safariMac, 'Safari on macOS'], ['WEB', UA.safariIphone, 'Safari on iPhone'], ['WEB', UA.chromeIphone, 'Chrome on iPhone'],
    ['WEB', UA.firefoxWin, 'Firefox on Windows'], ['WEB', UA.edgeWin, 'Edge on Windows'], ['WEB', UA.operaLinux, 'Opera on Linux'],
    ['WEB', UA.samsungAndroid, 'Samsung Internet on Android'], ['WEB', UA.chromebook, 'Chrome on ChromeOS'], ['WEB', UA.ipad, 'Safari on iPad'],
    ['WEB', 'curl/8.5.0', 'Web browser'], ['WEB', undefined, 'Web browser'], ['WEB', ['x'], 'Web browser'], ['WEB', 'Something (Windows NT 10.0)', 'Browser on Windows'],
    ['MOBILE', UA.rnIos, 'Echo app on iPhone'], ['MOBILE', UA.rnAndroid, 'Echo app on Android'], ['MOBILE', UA.safariIphone, 'Echo app on iPhone'], ['MOBILE', undefined, 'Echo app'],
    ['EXTENSION', UA.chromeMac, 'Echo extension in Chrome'], ['EXTENSION', UA.edgeWin, 'Echo extension in Edge'], ['EXTENSION', '', 'Echo extension'],
  ] as const)('%s %s is "%s"', (kind, ua, want) => expect(deviceLabel(kind, ua)).toBe(want));
  it('never carries anything from the header beyond the fixed words', () => {
    const odd = `Mozilla/5.0 (Windows NT 10.0) Firefox/133.0 <script>${'x'.repeat(5000)} 203.0.113.9`;
    expect(deviceLabel('WEB', odd)).toBe('Firefox on Windows');
    expect(deviceLabel('WEB', odd).length).toBeLessThanOrEqual(60);
  });
});
