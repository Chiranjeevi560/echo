/* Phone-only features with their native parts replaced by mocks: the share inbox, biometric step-up and
   notifications. What the mocks cannot show (the real Face ID sheet, a notification at 9 PM) is in the Maestro flows. */
import { Platform } from 'react-native';

const mockFiles: Record<string, { text: string; deleted: boolean }> = {};
jest.mock('expo-file-system', () => {
  class File { name: string; constructor(n: string) { this.name = n; } textSync() { return mockFiles[this.name]!.text; } delete() { mockFiles[this.name]!.deleted = true; } }
  class Directory { exists = true; list() { return Object.keys(mockFiles).filter((n) => !mockFiles[n]!.deleted).map((n) => new File(n)); } }
  return { File, Directory, Paths: { appleSharedContainers: { 'group.app.echo.mobile': {} } } };
});
jest.mock('expo-local-authentication', () => ({ SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_STRONG: 3 }, getEnrolledLevelAsync: jest.fn(), authenticateAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DAILY: 'daily' }, AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: jest.fn().mockResolvedValue('id'), setNotificationChannelAsync: jest.fn(), getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
  getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: 'ExponentPushToken[abcdefghijkl]' }),
}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock('../src/api', () => ({ api: jest.fn().mockResolvedValue({}) }));
/* eslint-disable @typescript-eslint/no-require-imports */
const LA = require('expo-local-authentication') as Record<string, jest.Mock>;
const N = require('expo-notifications') as Record<string, jest.Mock>;
const Constants = require('expo-constants').default as { expoConfig: { extra: { eas?: { projectId: string } } } };
const { api } = require('../src/api') as { api: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */
import { confirmIdentity } from '../src/biometric';
import { registerPushToken, REMINDER_ID, setReminder, unregisterPushToken } from '../src/notifications';
import { drainSharedFiles, shareFromLink } from '../src/shareInbox';

beforeEach(() => { jest.clearAllMocks(); for (const k of Object.keys(mockFiles)) delete mockFiles[k]; Platform.OS = 'ios'; });

describe('share inbox', () => {
  it('Android: reads the echo://share link the Kotlin receiver makes', () => {
    expect(shareFromLink('echo://share?text=Husn%20https%3A%2F%2Fopen.spotify.com%2Ftrack%2Fa&title=Husn')).toEqual({ text: 'Husn https://open.spotify.com/track/a', title: 'Husn' });
    expect(shareFromLink('echo://share?title=only')).toBeNull();
    expect(shareFromLink('https://evil.example/share?text=x')).toBeNull();
    expect(shareFromLink(`echo://share?text=${'a'.repeat(5000)}`)!.text).toHaveLength(4000);
  });
  it('iOS: queues each shared file, then deletes it; a file that fails to queue stays for next time', async () => {
    mockFiles['a.json'] = { text: JSON.stringify({ url: 'https://a.co/1', title: 'One' }), deleted: false };
    mockFiles['b.json'] = { text: JSON.stringify({ text: 'Two https://a.co/2' }), deleted: false };
    mockFiles['c.json'] = { text: 'not json', deleted: false };
    mockFiles['d.txt'] = { text: 'ignored', deleted: false };
    const save = jest.fn().mockResolvedValueOnce('SAVED').mockRejectedValueOnce(new Error('disk'));
    await expect(drainSharedFiles(save)).resolves.toBe(1);
    expect(save).toHaveBeenNthCalledWith(1, { url: 'https://a.co/1', text: null, title: 'One' });
    expect([mockFiles['a.json']!.deleted, mockFiles['b.json']!.deleted, mockFiles['c.json']!.deleted, mockFiles['d.txt']!.deleted]).toEqual([true, false, true, false]);
  });
  it('two drains at once read each file once', async () => {
    mockFiles['a.json'] = { text: JSON.stringify({ url: 'https://a.co/1', title: 'One' }), deleted: false };
    const save = jest.fn().mockResolvedValue('SAVED');
    await Promise.all([drainSharedFiles(save), drainSharedFiles(save)]);
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('does nothing on Android, where shares arrive as links', async () => {
    Platform.OS = 'android'; mockFiles['a.json'] = { text: '{}', deleted: false };
    await expect(drainSharedFiles(jest.fn())).resolves.toBe(0);
  });
});

describe('biometric step-up', () => {
  it('asks for Face ID or fingerprint, with the passcode as fallback, and refuses on failure or cancel', async () => {
    LA.getEnrolledLevelAsync!.mockResolvedValue(3); LA.authenticateAsync!.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    await expect(confirmIdentity('Delete')).resolves.toBe(true);
    await expect(confirmIdentity('Delete')).resolves.toBe(false);
    expect(LA.authenticateAsync).toHaveBeenCalledWith(expect.objectContaining({ promptMessage: 'Delete', disableDeviceFallback: false }));
  });
  it('a phone with no lock at all has nothing to check (the server step-up still applies)', async () => {
    LA.getEnrolledLevelAsync!.mockResolvedValue(0);
    await expect(confirmIdentity('Delete')).resolves.toBe(true);
    expect(LA.authenticateAsync).not.toHaveBeenCalled();
  });
});

describe('notifications', () => {
  it('the reminder is a daily local notification at 21:00, and asking for permission happens only when it is turned on', async () => {
    N.getPermissionsAsync!.mockResolvedValue({ granted: false }); N.requestPermissionsAsync!.mockResolvedValue({ granted: true });
    await expect(setReminder(true)).resolves.toBe('ON');
    expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(N.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({ identifier: REMINDER_ID, trigger: expect.objectContaining({ type: 'daily', hour: 21, minute: 0 }) }));
    expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(REMINDER_ID); // never two reminders
  });
  it('turning it off cancels it without asking anything; a refusal schedules nothing', async () => {
    await expect(setReminder(false)).resolves.toBe('OFF');
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled(); expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
    N.getPermissionsAsync!.mockResolvedValue({ granted: false }); N.requestPermissionsAsync!.mockResolvedValue({ granted: false });
    await expect(setReminder(true)).resolves.toBe('DENIED');
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
  it('push registration never prompts, needs an EAS project, and sends the token to the server', async () => {
    N.getPermissionsAsync!.mockResolvedValue({ granted: true });
    await expect(registerPushToken()).resolves.toBe('NO_PROJECT');
    Constants.expoConfig.extra.eas = { projectId: 'p1' };
    N.getPermissionsAsync!.mockResolvedValueOnce({ granted: false });
    await expect(registerPushToken()).resolves.toBe('NO_PERMISSION');
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
    await expect(registerPushToken()).resolves.toBe('REGISTERED');
    expect(api).toHaveBeenCalledWith('POST', '/v1/push/tokens', { token: 'ExponentPushToken[abcdefghijkl]', platform: 'ios' });
    await unregisterPushToken();
    expect(api).toHaveBeenLastCalledWith('DELETE', '/v1/push/tokens', { token: 'ExponentPushToken[abcdefghijkl]' });
    delete Constants.expoConfig.extra.eas;
  });
});
