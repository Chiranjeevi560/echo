/* The native configuration, checked without building: app.config.ts and the share plugins. The CI native check
   (scripts/native-check.ts) then runs the real `expo prebuild` and inspects the generated projects. */
import type { ExpoConfig } from 'expo/config';
import appConfig from '../app.config';
import { ALLOWED_ANDROID_PERMISSIONS, RESTRICTED_ANDROID_PERMISSIONS } from '../plugins/permissions';
import { addShareActivity, APP_GROUP, shareEntitlements, shareInfoPlist } from '../plugins/withShare';
import { APP_GROUP as APP_GROUP_IN_APP } from '../src/shareInbox';

const cfg = appConfig({ config: {}, projectRoot: __dirname, staticConfigPath: null, packageJsonPath: null } as never) as ExpoConfig;
const plugin = (name: string) => cfg.plugins?.find((p) => (Array.isArray(p) ? p[0] : p) === name);

describe('app.config.ts', () => {
  it('blocks every restricted Android permission and allows none of them', () => {
    expect(cfg.android?.blockedPermissions).toEqual(expect.arrayContaining([...RESTRICTED_ANDROID_PERMISSIONS]));
    expect(RESTRICTED_ANDROID_PERMISSIONS.filter((p) => ALLOWED_ANDROID_PERMISSIONS.includes(p))).toEqual([]);
  });
  it('encrypts the offline store (SQLCipher) and turns off Android backups', () => {
    expect(plugin('expo-sqlite')).toEqual(['expo-sqlite', { useSQLCipher: true }]);
    expect(cfg.android?.allowBackup).toBe(false);
  });
  it('explains Face ID, and gives the app the App Group the share extension writes to', () => {
    expect((plugin('expo-local-authentication') as [string, { faceIDPermission: string }])[1].faceIDPermission).toMatch(/Face ID/);
    expect(cfg.ios?.entitlements?.['com.apple.security.application-groups']).toEqual([APP_GROUP]);
    expect(APP_GROUP_IN_APP).toBe(APP_GROUP);
  });
  it('declares no tracking in the iOS privacy manifest', () => {
    expect(cfg.ios?.privacyManifests?.NSPrivacyTracking).toBe(false);
    expect(cfg.ios?.privacyManifests?.NSPrivacyTrackingDomains).toEqual([]);
  });
  it('needs no external account to load: without EAS_PROJECT_ID there is simply no project id', () => {
    expect(process.env.EAS_PROJECT_ID).toBeUndefined();
    expect(cfg.extra).toEqual({});
  });
});

describe('share plugins', () => {
  it('Android: registers the Kotlin receiver for text shares once, however often prebuild runs', () => {
    const m = { manifest: { $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' }, application: [{ $: { 'android:name': '.MainApplication' }, activity: [{ $: { 'android:name': '.MainActivity' } }] }] } };
    const once = addShareActivity(structuredClone(m) as never), twice = addShareActivity(addShareActivity(structuredClone(m) as never));
    const acts = (x: typeof once) => x.manifest.application![0]!.activity!;
    expect(acts(twice)).toHaveLength(2); expect(acts(twice)).toEqual(acts(once));
    const share = acts(once).find((a) => a.$['android:name'].endsWith('ShareReceiverActivity'))!;
    expect(share.$).toMatchObject({ 'android:exported': 'true', 'android:noHistory': 'true' });
    expect(share['intent-filter']).toEqual([{ action: [{ $: { 'android:name': 'android.intent.action.SEND' } }], category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }], data: [{ $: { 'android:mimeType': 'text/plain' } }] }]);
  });
  it('iOS: the extension is a share service for one web link or text, and joins the App Group', () => {
    const plist = shareInfoPlist('1.2.3', '7');
    expect(plist).toContain('<string>com.apple.share-services</string>');
    expect(plist).toContain('NSExtensionActivationSupportsWebURLWithMaxCount</key><integer>1</integer>');
    expect(plist).toContain('<string>1.2.3</string>'); expect(plist).toContain('<string>7</string>');
    expect(shareEntitlements()).toContain(`<string>${APP_GROUP}</string>`);
  });
});
