/* Review finding 1: every way a session ends goes through src/session.ts, and an interrupted wipe is finished at the
   next start. Review of the fixes: an expiry keeps the person's captures for them (finding 4, owner decision), and a
   wipe step that keeps failing never signs out whoever signs in next (finding 9). The SQL side is proven in
   offline.test.ts; here, the order, what each ending keeps, and the two-stage crash marker. */
const mockStore = new Map<string, string>();
const mockSteps: string[] = [];
let mockOwner: string | null = null;
let mockFail: (() => Error) | null = null;
class MockApiError extends Error { status: number; constructor(status: number, code: string) { super(code); this.status = status; } }
jest.mock('../src/api', () => ({
  TOKEN: 'echo-token', get ApiError() { return MockApiError; },
  store: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string | null) => { mockSteps.push(`store ${k}=${v}`); if (v === null) mockStore.delete(k); else mockStore.set(k, v); } },
  api: jest.fn(async (_m: string, p: string, _b?: unknown, h?: Record<string, string>) => { mockSteps.push(`api ${p}${h ? ` ${h.authorization}` : ''}`); if (mockFail) throw mockFail(); }),
  saveToken: jest.fn(async (t: string | null) => { mockSteps.push(`token=${t}`); if (t === null) mockStore.delete('echo-token'); else mockStore.set('echo-token', t); }),
  setTelemetry: jest.fn((on: boolean) => { mockSteps.push(`telemetry=${on}`); }),
}));
jest.mock('../src/notifications', () => ({ unregisterPushToken: jest.fn(async () => { mockSteps.push('push unregistered'); }), forgetPushToken: jest.fn(() => { mockSteps.push('push forgotten'); }) }));
jest.mock('../src/offline', () => ({
  owner: () => mockOwner,
  setOwner: jest.fn((u: number | null) => { mockSteps.push(`owner=${u}`); mockOwner = u === null ? null : String(u); }),
  wipeOffline: jest.fn(async (scope: { owner: string | null; keepCaptures: boolean }) => { mockSteps.push(`offline wiped ${JSON.stringify(scope)}`); }),
}));
jest.mock('../src/shareInbox', () => ({ clearSharedFiles: jest.fn(async () => { mockSteps.push('shares cleared'); return 0; }) }));
/* eslint-disable @typescript-eslint/no-require-imports */
const { endingFor, endSession, finishPendingWipe, OWNER, rememberOwner, sendLogouts, SHARES_OF, UNSENT, WIPE_PENDING } = require('../src/session') as typeof import('../src/session');
const { wipeOffline } = require('../src/offline') as { wipeOffline: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */
beforeEach(() => { mockSteps.length = 0; mockStore.clear(); mockOwner = null; mockFail = null; jest.clearAllMocks(); });

const marker = (how: string, who: string | null, stage: string) => `store ${WIPE_PENDING}=${JSON.stringify({ how, who, stage })}`;
const signedIn = async (id: number) => { mockOwner = String(id); await rememberOwner(id); mockSteps.length = 0; };

it('an expired or revoked session (401) wipes as Sign out does, but keeps the person\'s own captures for them', async () => {
  await signedIn(7);
  await endSession('EXPIRED');
  expect(mockSteps).toEqual([marker('EXPIRED', '7', 'TOKEN'), 'owner=null', 'telemetry=false', 'push forgotten', 'token=null', `store ${OWNER}=null`, `store ${SHARES_OF}=null`,
    marker('EXPIRED', '7', 'DATA'), 'offline wiped {"owner":"7","keepCaptures":true}', 'shares cleared', `store ${WIPE_PENDING}=null`]);
});
it('a 401 that says the account was deleted removes everything of the person, kept captures included, and calls no server (finding 8)', async () => {
  await signedIn(7);
  await endSession('DELETED');
  expect(mockSteps).toEqual([marker('DELETED', '7', 'TOKEN'), 'owner=null', 'telemetry=false', 'push forgotten', 'token=null', `store ${OWNER}=null`, `store ${SHARES_OF}=null`,
    marker('DELETED', '7', 'DATA'), 'offline wiped {"owner":"7","keepCaptures":false}', 'shares cleared', `store ${WIPE_PENDING}=null`]);
});
it('a 401 means DELETED only when the server says ACCOUNT_DELETED; anything else is an expiry', () => {
  expect([endingFor('ACCOUNT_DELETED'), endingFor(undefined), endingFor('OTHER')]).toEqual(['DELETED', 'EXPIRED', 'EXPIRED']);
});
it('a DELETED wipe interrupted by a crash is finished as DELETED at the next start', async () => {
  mockStore.set(WIPE_PENDING, JSON.stringify({ how: 'DELETED', who: '7', stage: 'DATA' }));
  await finishPendingWipe();
  expect(wipeOffline).toHaveBeenCalledWith({ owner: '7', keepCaptures: false });
});
it('a 401 at start, before /v1/me has named anyone, keeps the captures of the person who was signed in', async () => {
  await signedIn(7); mockOwner = null; // a fresh start: nothing in memory, the stored owner only
  await endSession('EXPIRED');
  expect(wipeOffline).toHaveBeenCalledWith({ owner: '7', keepCaptures: true });
});
it('Sign out (and account deletion, which signs out) tells the server and removes everything of the person', async () => {
  await signedIn(7); mockStore.set('echo-token', 'tok-7');
  await endSession('SIGN_OUT');
  expect(mockSteps).toEqual([marker('SIGN_OUT', '7', 'TOKEN'), 'owner=null', 'telemetry=false', `store ${UNSENT}=["tok-7"]`, 'push unregistered', 'api /v1/auth/logout Bearer tok-7', `store ${UNSENT}=null`, 'token=null', `store ${OWNER}=null`, `store ${SHARES_OF}=null`,
    marker('SIGN_OUT', '7', 'DATA'), 'offline wiped {"owner":"7","keepCaptures":false}', 'shares cleared', `store ${WIPE_PENDING}=null`]);
});
it('a wipe step that fails leaves a DATA marker; the next start retries it without touching the token (finding 9)', async () => {
  await signedIn(7);
  wipeOffline.mockRejectedValueOnce(new Error('disk full'));
  await expect(endSession('EXPIRED')).rejects.toThrow('disk full');
  expect(JSON.parse(mockStore.get(WIPE_PENDING)!)).toEqual({ how: 'EXPIRED', who: '7', stage: 'DATA' });
  // Someone signs in during the same run; the step fails at every later start, and they stay signed in.
  wipeOffline.mockRejectedValue(new Error('disk full'));
  for (let start = 0; start < 3; start++) {
    mockSteps.length = 0;
    await expect(finishPendingWipe()).resolves.toBe(true);
    expect(mockSteps.filter((s) => s.startsWith('token=') || s.startsWith('owner='))).toEqual([]);
  }
  wipeOffline.mockImplementation(async (scope: unknown) => { mockSteps.push(`offline wiped ${JSON.stringify(scope)}`); }); mockSteps.length = 0;
  await expect(finishPendingWipe()).resolves.toBe(true);
  expect(mockSteps).toEqual(['offline wiped {"owner":"7","keepCaptures":true}', 'shares cleared', `store ${WIPE_PENDING}=null`]);
  await expect(finishPendingWipe()).resolves.toBe(false);
});
it('a crash before the token was cleared finishes the whole ending at the next start, and a failure there is not hidden', async () => {
  mockStore.set(WIPE_PENDING, JSON.stringify({ how: 'SIGN_OUT', who: '7', stage: 'TOKEN' }));
  await expect(finishPendingWipe()).resolves.toBe(true);
  expect(mockSteps).toContain('token=null'); expect(wipeOffline).toHaveBeenCalledWith({ owner: '7', keepCaptures: false }); expect(mockStore.has(WIPE_PENDING)).toBe(false);
  mockStore.set(WIPE_PENDING, JSON.stringify({ how: 'EXPIRED', who: '7', stage: 'TOKEN' })); wipeOffline.mockRejectedValueOnce(new Error('disk full'));
  await expect(finishPendingWipe()).rejects.toThrow('disk full'); // the start stays signed out
});
it('a marker from the earlier version (\'1\') is finished as the full wipe it was written for', async () => {
  mockStore.set(WIPE_PENDING, '1');
  await expect(finishPendingWipe()).resolves.toBe(true);
  expect(wipeOffline).toHaveBeenCalledWith({ owner: null, keepCaptures: false }); expect(mockStore.has(WIPE_PENDING)).toBe(false);
});
it('two endings at once share one wipe', async () => {
  await signedIn(7);
  await Promise.all([endSession('EXPIRED'), endSession('EXPIRED'), endSession('SIGN_OUT')]);
  expect(wipeOffline).toHaveBeenCalledTimes(1);
});
describe('a sign-out the server has not heard of (Claude Security candidate 40)', () => {
  const down = () => new MockApiError(0, 'OFFLINE'), told = () => mockSteps.filter((x) => x.startsWith('api '));
  it('keeps the token for telling it, and nothing else, until the server answers', async () => {
    await signedIn(7); mockStore.set('echo-token', 'tok-7'); mockFail = down;
    await endSession('SIGN_OUT');
    expect([mockStore.has('echo-token'), mockStore.get(UNSENT), mockStore.has(WIPE_PENDING)]).toEqual([false, '["tok-7"]', false]); // signed out here all the same
    mockSteps.length = 0; mockFail = () => new MockApiError(503, 'INTERNAL');
    await sendLogouts();
    expect(mockStore.get(UNSENT)).toBe('["tok-7"]');
    mockFail = null; await Promise.all([sendLogouts(), sendLogouts()]);
    expect([told(), mockStore.has(UNSENT)]).toEqual([['api /v1/auth/logout Bearer tok-7', 'api /v1/auth/logout Bearer tok-7'], false]); // once while down, once more; the second call had nothing left
  });
  it('a session that is already gone (401) needs no more telling; one that failed does not hold back the next', async () => {
    mockStore.set(UNSENT, '["a","b"]'); mockFail = () => new MockApiError(401, 'SIGN_IN');
    await sendLogouts();
    expect([told().length, mockStore.has(UNSENT)]).toEqual([2, false]);
  });
  it('an app stopped during sign-out tells the server at its next start', async () => {
    mockStore.set('echo-token', 'tok-7'); mockStore.set(WIPE_PENDING, JSON.stringify({ how: 'SIGN_OUT', who: '7', stage: 'TOKEN' }));
    await finishPendingWipe();
    expect([told(), mockStore.has('echo-token'), mockStore.has(UNSENT)]).toEqual([['api /v1/auth/logout Bearer tok-7'], false, false]);
  });
  it('a damaged list is no list', async () => { mockStore.set(UNSENT, '{'); await sendLogouts(); expect(told()).toEqual([]); });
});
