/* The CI prebuild check (D02-02 config side, D02-12, D02-13, D02-20): generates the native projects from
   apps/mobile/app.config.ts with `expo prebuild` and checks what came out, without compiling.
   - Android: no restricted permission survives (the app manifest marks each one tools:node="remove", including
     those any library manifest asks for), nothing outside the allowed list is requested, and the Kotlin share
     receiver is registered for ACTION_SEND text.
   - iOS: the Swift share extension target exists, is embedded in the app, compiles its Swift source, and both the
     app and the extension carry the App Group; Face ID has a usage string.
   node scripts/native-check.ts [--no-prebuild]   (--no-prebuild checks folders generated earlier) */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeReport } from './report.ts';

const APP = 'apps/mobile';
// The same lists app.config.ts uses (apps/mobile/plugins/native.json), read as data so this script stays out of the phone's build.
const NATIVE = JSON.parse(readFileSync(join(APP, 'plugins/native.json'), 'utf8')) as { restricted: string[]; allowed: string[]; appGroup: string; shareTarget: string };
const RESTRICTED_ANDROID_PERMISSIONS = NATIVE.restricted, ALLOWED_ANDROID_PERMISSIONS = NATIVE.allowed, APP_GROUP = NATIVE.appGroup, SHARE_TARGET = NATIVE.shareTarget;
const prebuilt = !process.argv.includes('--no-prebuild');
if (prebuilt) {
  const r = spawnSync('npx', ['expo', 'prebuild', '--no-install', '--clean'], { cwd: APP, stdio: 'inherit', env: { ...process.env, CI: '1' } });
  if (r.status !== 0) throw new Error('expo prebuild failed');
}
const problems: string[] = [], checks: string[] = [];
const ok = (cond: boolean, what: string) => { (cond ? checks : problems).push(what); };
const read = (p: string) => readFileSync(join(APP, p), 'utf8');

// Android
const manifest = read('android/app/src/main/AndroidManifest.xml');
const perms = [...manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"([^>]*)\/?>/g)].map((m) => ({ name: m[1]!, removed: /tools:node="remove"/.test(m[2]!) }));
const requested = perms.filter((p) => !p.removed).map((p) => p.name), removed = new Set(perms.filter((p) => p.removed).map((p) => p.name));
ok(requested.every((p) => ALLOWED_ANDROID_PERMISSIONS.includes(p)), `Android app manifest asks only for allowed permissions (${requested.join(', ')})`);
ok(!requested.some((p) => RESTRICTED_ANDROID_PERMISSIONS.includes(p)), 'Android app manifest asks for no restricted permission');
ok(/<application[^>]*android:enableOnBackInvokedCallback="true"/.test(manifest), 'Android Predictive Back is on (enableOnBackInvokedCallback), D02-21');
// Library manifests are merged at build time; any restricted permission one asks for must be marked for removal.
const libs: string[] = [];
const scan = (dir: string) => { for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
  if (!e.isDirectory()) continue;
  if (e.name.startsWith('@')) { scan(join(dir, e.name)); continue; }
  const f = join(dir, e.name, 'android/src/main/AndroidManifest.xml');
  if (existsSync(f)) for (const m of readFileSync(f, 'utf8').matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)) libs.push(`${e.name}:${m[1]}`);
} };
scan('node_modules'); scan(join(APP, 'node_modules'));
const libRestricted = libs.filter((l) => RESTRICTED_ANDROID_PERMISSIONS.includes(l.split(':')[1]!));
ok(libRestricted.every((l) => removed.has(l.split(':')[1]!)), `every restricted permission a library asks for is removed (${libRestricted.length ? libRestricted.join(', ') : 'none asked'})`);
const libOther = [...new Set(libs.map((l) => l.split(':')[1]!))].filter((p) => !removed.has(p) && !ALLOWED_ANDROID_PERMISSIONS.includes(p) && !p.endsWith('.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'));
ok(libOther.length === 0, `no library adds a permission outside the allowed list${libOther.length ? ` (${libOther.join(', ')})` : ''}`);
ok(/ShareReceiverActivity"[^>]*android:exported="true"[\s\S]*?android\.intent\.action\.SEND[\s\S]*?android:mimeType="text\/plain"/.test(manifest), 'Android share receiver registered for ACTION_SEND text/plain');
ok(existsSync(join(APP, 'android/app/src/main/java/app/echo/mobile/share/ShareReceiverActivity.kt')), 'Kotlin share receiver copied into the app');
ok(/android:allowBackup="false"/.test(manifest), 'Android backups off (the offline store key cannot be restored)');
ok(/expo\.sqlite\.useSQLCipher=true/.test(read('android/gradle.properties')), 'Android SQLite built with SQLCipher');

// iOS
const pbx = read('ios/Echo.xcodeproj/project.pbxproj');
ok(pbx.includes('productType = "com.apple.product-type.app-extension"') && new RegExp(`name = "?${SHARE_TARGET}"?;`).test(pbx), 'iOS share extension target exists');
ok(/EchoShare\.appex in Copy Files/.test(pbx) && /dstSubfolderSpec = 13;/.test(pbx), 'iOS share extension embedded in the app (PlugIns)');
ok(/ShareViewController\.swift in Sources/.test(pbx), 'iOS share extension compiles ShareViewController.swift');
const extPlist = read(`ios/${SHARE_TARGET}/Info.plist`);
ok(extPlist.includes('com.apple.share-services') && extPlist.includes('ShareViewController'), 'iOS share extension Info.plist declares a share service');
ok(read(`ios/${SHARE_TARGET}/${SHARE_TARGET}.entitlements`).includes(APP_GROUP) && read('ios/Echo/Echo.entitlements').includes(APP_GROUP), `App Group ${APP_GROUP} on both the app and the extension`);
const appPlist = read('ios/Echo/Info.plist');
ok(appPlist.includes('NSFaceIDUsageDescription'), 'Face ID usage string present');
ok(/expo\.sqlite\.useSQLCipher[\s\S]{0,40}true/.test(read('ios/Podfile.properties.json')), 'iOS SQLite built with SQLCipher');
// Swift syntax, where a Swift compiler exists (macOS; full type checks need the iOS SDK, which EAS or Xcode has).
const swiftc = spawnSync('swiftc', ['--version'], { stdio: 'ignore' }).status === 0;
if (swiftc) ok(spawnSync('swiftc', ['-parse', join(APP, `ios/${SHARE_TARGET}/ShareViewController.swift`)], { stdio: 'inherit' }).status === 0, 'Swift share extension parses');

const version = (() => { try { return execFileSync('npx', ['expo', '--version'], { cwd: APP, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
// prebuild: false means the folders may come from older config (they are git-ignored, so outside the fingerprint);
// the scorecard does not count such a run (review finding 12).
writeReport('native', { expoCli: version, prebuild: prebuilt, checks, problems, requestedAndroidPermissions: requested, swiftParsed: swiftc });
for (const c of checks) console.log(`✓ ${c}`);
for (const p of problems) console.error(`✗ ${p}`);
if (problems.length) process.exit(1);
