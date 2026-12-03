/* Config plugins for the Share button on both platforms (D02-12, D02-13). They run at `expo prebuild`; the native
   folders are generated and never edited by hand. scripts/native-check.ts runs prebuild in CI and checks the result.

   iOS: adds a Swift share extension target ("EchoShare") that writes each share into the App Group container.
   Android: registers ShareReceiverActivity (Kotlin) for ACTION_SEND text, which forwards it as an echo://share link. */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AndroidConfig, withAndroidManifest, withDangerousMod, withXcodeProject, type ConfigPlugin } from 'expo/config-plugins';

import lists from './native.json' with { type: 'json' };

export const APP_GROUP = lists.appGroup;
export const SHARE_TARGET = lists.shareTarget;
const SHARE_ACTIVITY = 'app.echo.mobile.share.ShareReceiverActivity';

export function shareInfoPlist(version: string, build: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key><string>Echo</string>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key><string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${build}</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionAttributes</key>
    <dict>
      <key>NSExtensionActivationRule</key>
      <dict>
        <key>NSExtensionActivationSupportsWebURLWithMaxCount</key><integer>1</integer>
        <key>NSExtensionActivationSupportsText</key><true/>
      </dict>
    </dict>
    <key>NSExtensionPointIdentifier</key><string>com.apple.share-services</string>
    <key>NSExtensionPrincipalClass</key><string>$(PRODUCT_MODULE_NAME).ShareViewController</string>
  </dict>
</dict>
</plist>
`;
}
export const shareEntitlements = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array><string>${APP_GROUP}</string></array>
</dict>
</plist>
`;

const withIosShareFiles: ConfigPlugin = (config) => withDangerousMod(config, ['ios', (c) => {
  const dir = join(c.modRequest.platformProjectRoot, SHARE_TARGET);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(c.modRequest.projectRoot, 'plugins/ios/ShareViewController.swift'), join(dir, 'ShareViewController.swift'));
  writeFileSync(join(dir, 'Info.plist'), shareInfoPlist(c.version ?? '1.0.0', String(c.ios?.buildNumber ?? '1')));
  writeFileSync(join(dir, `${SHARE_TARGET}.entitlements`), shareEntitlements());
  return c;
}]);

/* Minimal shape of the `xcode` project object that prebuild hands to the plugin. */
interface Xcode {
  pbxTargetByName(name: string): unknown;
  addTarget(name: string, type: string, subfolder: string, bundleId: string): { uuid: string; pbxNativeTarget: { buildConfigurationList: string } };
  addPbxGroup(files: string[], name: string, path: string): { uuid: string };
  addBuildPhase(files: string[], type: string, name: string, target: string): unknown;
  getFirstProject(): { firstProject: { mainGroup: string } };
  addToPbxGroup(group: string, parent: string): void;
  pbxXCConfigurationList(): Record<string, { buildConfigurations?: { value: string }[] }>;
  pbxXCBuildConfigurationSection(): Record<string, { buildSettings?: Record<string, string> }>;
}

const withIosShareTarget: ConfigPlugin = (config) => withXcodeProject(config, (c) => {
  const p = c.modResults as unknown as Xcode;
  if (p.pbxTargetByName(SHARE_TARGET)) return c; // prebuild without --clean runs plugins again
  const bundleId = `${c.ios?.bundleIdentifier ?? 'app.echo.mobile'}.share`;
  // An app_extension target is embedded in the app ("Copy Files" to PlugIns) and made a dependency of it.
  const target = p.addTarget(SHARE_TARGET, 'app_extension', SHARE_TARGET, bundleId);
  const group = p.addPbxGroup(['ShareViewController.swift', 'Info.plist', `${SHARE_TARGET}.entitlements`], SHARE_TARGET, SHARE_TARGET);
  p.addToPbxGroup(group.uuid, p.getFirstProject().firstProject.mainGroup);
  p.addBuildPhase(['ShareViewController.swift'], 'PBXSourcesBuildPhase', 'Sources', target.uuid);
  p.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
  p.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);
  const configs = p.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList]?.buildConfigurations ?? [];
  const section = p.pbxXCBuildConfigurationSection();
  for (const { value } of configs) {
    const s = section[value]?.buildSettings;
    if (!s) continue;
    Object.assign(s, {
      PRODUCT_NAME: `"${SHARE_TARGET}"`, PRODUCT_BUNDLE_IDENTIFIER: `"${bundleId}"`, INFOPLIST_FILE: `"${SHARE_TARGET}/Info.plist"`,
      CODE_SIGN_ENTITLEMENTS: `"${SHARE_TARGET}/${SHARE_TARGET}.entitlements"`, SWIFT_VERSION: '5.0', IPHONEOS_DEPLOYMENT_TARGET: '16.0',
      TARGETED_DEVICE_FAMILY: '"1"', SKIP_INSTALL: 'YES', CODE_SIGN_STYLE: 'Automatic', GENERATE_INFOPLIST_FILE: 'NO',
      MARKETING_VERSION: c.version ?? '1.0.0', CURRENT_PROJECT_VERSION: String(c.ios?.buildNumber ?? '1'), APPLICATION_EXTENSION_API_ONLY: 'YES',
    });
  }
  return c;
});

/** Registers the Kotlin receiver for text shares; it has no UI and no launcher entry. */
export function addShareActivity(manifest: AndroidConfig.Manifest.AndroidManifest): AndroidConfig.Manifest.AndroidManifest {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.activity = (app.activity ?? []).filter((a) => a.$['android:name'] !== SHARE_ACTIVITY);
  app.activity.push({
    $: { 'android:name': SHARE_ACTIVITY, 'android:exported': 'true', 'android:excludeFromRecents': 'true', 'android:noHistory': 'true',
      'android:theme': '@android:style/Theme.Translucent.NoTitleBar', 'android:label': 'Echo' } as AndroidConfig.Manifest.ManifestActivity['$'],
    'intent-filter': [{ action: [{ $: { 'android:name': 'android.intent.action.SEND' } }], category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'text/plain' } }] }],
  });
  return manifest;
}
const withAndroidShareActivity: ConfigPlugin = (config) => withAndroidManifest(config, (c) => { c.modResults = addShareActivity(c.modResults); return c; });
const withAndroidShareSource: ConfigPlugin = (config) => withDangerousMod(config, ['android', (c) => {
  const dir = join(c.modRequest.platformProjectRoot, 'app/src/main/java/app/echo/mobile/share');
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(c.modRequest.projectRoot, 'plugins/android/ShareReceiverActivity.kt'), join(dir, 'ShareReceiverActivity.kt'));
  return c;
}]);

export const withShare: ConfigPlugin = (config) => withAndroidShareSource(withAndroidShareActivity(withIosShareTarget(withIosShareFiles(config))));
export default withShare;
