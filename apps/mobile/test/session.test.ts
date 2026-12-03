/* Review finding 1: every way a session ends does the same full wipe (src/session.ts), and an interrupted wipe is
   finished at the next start. The SQL side is proven in offline.test.ts; here, the order and the crash marker. */
const mockStore = new Map<string, string>();
const mockSteps: string[] = [];
jest.mock('../src/api', () => ({
  store: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string | null) => { mockSteps.push(`store ${k}=${v}`); if (v === null) mockStore.delete(k); else mockStore.set(k, v); } },
  api: jest.fn(async (_m: string, p: string) => { mockSteps.push(`api ${p}`); }),
  saveToken: jest.fn(async (t: string | null) => { mockSteps.push(`token=${t}`); }),
  setTelemetry: jest.fn((on: boolean) => { mockSteps.push(`telemetry=${on}`); }),
}));
jest.mock('../src/notifications', () => ({ unregisterPushToken: jest.fn(async () => { mockSteps.push('push unregistered'); }), forgetPushToken: jest.fn(() => { mockSteps.push('push forgotten'); }) }));
jest.mock('../src/offline', () => ({ setOwner: jest.fn((u: number | null) => { mockSteps.push(`owner=${u}`); }), wipeOffline: jest.fn(async () => { mockSteps.push('offline wiped'); }) }));
jest.mock('../src/shareInbox', () => ({ clearSharedFiles: jest.fn(async () => { mockSteps.push('shares cleared'); return 0; }) }));
/* eslint-disable @typescript-eslint/no-require-imports */
const { endSession, finishPendingWipe, WIPE_PENDING } = require('../src/session') as typeof import('../src/session');
const { wipeOffline } = require('../src/offline') as { wipeOffline: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */
beforeEach(() => { mockSteps.length = 0; mockStore.clear(); jest.clearAllMocks(); });

const WIPE = ['owner=null', 'telemetry=false'], AFTER = ['token=null', 'offline wiped', 'shares cleared', `store ${WIPE_PENDING}=null`];
it('an expired or revoked session (401) wipes everything Sign out does, in a crash-safe order', async () => {
  await endSession('EXPIRED');
  expect(mockSteps).toEqual([`store ${WIPE_PENDING}=1`, ...WIPE, 'push forgotten', ...AFTER]);
});
it('Sign out also tells the server, then wipes the same things', async () => {
  await endSession('SIGN_OUT');
  expect(mockSteps).toEqual([`store ${WIPE_PENDING}=1`, ...WIPE, 'push unregistered', 'api /v1/auth/logout', ...AFTER]);
});
it('a wipe that fails leaves its marker, and the next start finishes it before anything else', async () => {
  wipeOffline.mockRejectedValueOnce(new Error('disk full'));
  await expect(endSession('EXPIRED')).rejects.toThrow('disk full');
  expect(mockStore.get(WIPE_PENDING)).toBe('1');
  mockSteps.length = 0;
  await expect(finishPendingWipe()).resolves.toBe(true);
  expect(mockSteps).toContain('offline wiped'); expect(mockSteps).toContain('shares cleared'); expect(mockStore.has(WIPE_PENDING)).toBe(false);
  await expect(finishPendingWipe()).resolves.toBe(false);
});
it('two endings at once share one wipe', async () => {
  await Promise.all([endSession('EXPIRED'), endSession('EXPIRED'), endSession('SIGN_OUT')]);
  expect(mockSteps.filter((s) => s === 'offline wiped')).toHaveLength(1);
});
