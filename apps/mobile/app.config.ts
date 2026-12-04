/* The phone app's configuration (replaces app.json). Values that need an external account come from the
   environment and are documented in apps/mobile/.env.example; without them the app still builds and runs, and the
   features that need them (push tokens, the production API) say so instead of failing.
   Native folders are generated from this file by `expo prebuild`; scripts/native-check.ts checks the result in CI. */
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { RESTRICTED_ANDROID_PERMISSIONS } from './plugins/permissions.ts';
import { APP_GROUP, withShare } from './plugins/withShare.ts';

const BUNDLE = 'app.echo.mobile';

export default ({ config }: ConfigContext): ExpoConfig => withShare({
  ...config,
  name: 'Echo',
  slug: 'echo',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  scheme: 'echo',
  runtimeVersion: { policy: 'appVersion' },
  ios: {
    supportsTablet: false,
    bundleIdentifier: BUNDLE,
    buildNumber: '1',
    // The share extension writes into this App Group; the app reads it back (src/shareInbox.ts).
    entitlements: { 'com.apple.security.application-groups': [APP_GROUP] },
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
      ],
    },
  },
  android: {
    package: BUNDLE,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#14232B',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Predictive Back (D02-21): every sheet closes on system back (Sheet's onRequestClose), so the preview is honest.
    predictiveBackGestureEnabled: true,
    // Stripped at prebuild even if a library asks for them; the CI native check fails if one survives.
    blockedPermissions: [...RESTRICTED_ANDROID_PERMISSIONS],
    allowBackup: false, // the offline store's key stays in the Keystore, so a restored backup could not open it anyway
  },
  web: { favicon: './assets/favicon.png' },
  plugins: [
    'expo-secure-store',
    // SQLCipher: the offline store is encrypted with a key kept in the Keychain or Keystore (D02-08).
    ['expo-sqlite', { useSQLCipher: true }],
    ['expo-local-authentication', { faceIDPermission: 'Echo uses Face ID to confirm it is you before exporting or deleting your data.' }],
    ['expo-notifications', { color: '#14232B', defaultChannel: 'drafts' }],
  ],
  // An EAS project id (external: an Expo account) is needed only for Expo push tokens and EAS builds.
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
});
