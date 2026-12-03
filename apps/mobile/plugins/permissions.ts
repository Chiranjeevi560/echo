/* Android permissions Echo must never ship (ADR 0006, conflict 2; D02-20). Google Play restricts these to apps whose
   core feature needs them, reviews them by hand, or treats them as high risk; libraries and the Expo template add
   some of them by default. `blockedPermissions` strips them at prebuild, and the CI prebuild check
   (scripts/native-check.ts) fails if any survives in the merged manifest. */
import lists from './native.json' with { type: 'json' };

export const RESTRICTED_ANDROID_PERMISSIONS: readonly string[] = lists.restricted;
/** What the app is allowed to ask for; anything else in the merged manifest fails the native check. Reasons:
    network, haptics, the 9 PM reminder (and re-arming it after a restart), biometric step-up, push delivery. */
export const ALLOWED_ANDROID_PERMISSIONS: readonly string[] = lists.allowed;
