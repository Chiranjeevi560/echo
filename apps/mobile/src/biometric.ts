/* Biometric step-up (D02-11): Face ID, Touch ID or the fingerprint sensor, falling back to the device passcode,
   before exporting data, making new recovery codes or deleting the account. It guards against someone holding an
   unlocked phone; the server's own step-up (a fresh sign-in) still applies on top. A phone with no lock at all has
   nothing to check against, so the server step-up is then the only gate. */
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

export async function confirmIdentity(reason: string): Promise<boolean> {
  if (Platform.OS === 'web') return true; // test build only
  if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel', disableDeviceFallback: false });
  return r.success;
}
