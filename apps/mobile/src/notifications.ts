/* Notifications (D02-15). Two separate things:
   - The 9 PM reminder is a local, daily notification scheduled on the phone at 21:00 in its own time zone; it needs
     no server and no account. It is set only when the person turns it on, which is also the only time Echo asks
     for notification permission. Nothing else is scheduled, so nothing arrives at night.
   - Push tokens go to the server (POST /v1/push/tokens) so it can tell people about collisions later. An Expo push
     token needs an EAS project id (external: an Expo account); without one, registration says so and does nothing. */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

export const REMINDER_ID = 'echo-drafts-9pm', REMINDER_AT = { hour: 21, minute: 0 }, CHANNEL = 'drafts';

async function permitted(ask: boolean): Promise<boolean> {
  if ((await Notifications.getPermissionsAsync()).granted) return true;
  return ask ? (await Notifications.requestPermissionsAsync()).granted : false;
}

/** Turns the 9 PM reminder on or off. Asking for permission happens here and nowhere else. */
export async function setReminder(on: boolean): Promise<'ON' | 'OFF' | 'DENIED'> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => undefined);
  if (!on) return 'OFF';
  if (!(await permitted(true))) return 'DENIED';
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Tonight\'s drafts', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: 'Your drafts are open', body: 'See what stood out today. Only you can see them.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...REMINDER_AT, channelId: CHANNEL },
  });
  return 'ON';
}
export async function reminderIsOn(): Promise<boolean> {
  return (await Notifications.getAllScheduledNotificationsAsync()).some((n) => n.identifier === REMINDER_ID);
}

let registered: string | null = null;
/** Sends this phone's push token to the server if permission was already given. Never prompts. */
export async function registerPushToken(): Promise<'REGISTERED' | 'NOT_A_DEVICE' | 'NO_PROJECT' | 'NO_PERMISSION'> {
  if (!Device.isDevice) return 'NOT_A_DEVICE';
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return 'NO_PROJECT';
  if (!(await permitted(false))) return 'NO_PERMISSION';
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api('POST', '/v1/push/tokens', { token: data, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  registered = data;
  return 'REGISTERED';
}
/** When a session ended without the phone being able to say so (a 401), the server has already stopped: tokens are
    tied to the session that registered them. Here the phone only forgets it registered one. */
export function forgetPushToken(): void { registered = null; }
/** On sign-out the server forgets this phone, so no push reaches the next person to use it. */
export async function unregisterPushToken(): Promise<void> {
  if (!registered) return;
  const token = registered; registered = null;
  await api('DELETE', '/v1/push/tokens', { token }).catch(() => undefined);
}
