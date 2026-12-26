/* Telemetry belongs to the session it was queued in (Claude Security candidate 47): a batch that fails after someone
   else has signed in is dropped, never sent as theirs. The real src/api, with the network and the keychain replaced. */
const mockKeys = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockKeys.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockKeys.set(k, v); }, deleteItemAsync: async (k: string) => { mockKeys.delete(k); } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));
import { flush, saveToken, setTelemetry, track } from '../src/api';

const sent: { auth: string; n: number }[] = [];
let answer: () => Promise<Response>;
const ok = async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response;
beforeEach(() => {
  sent.length = 0; answer = ok;
  globalThis.fetch = (async (_u: string, o: { headers: Record<string, string>; body: string }) => { sent.push({ auth: o.headers.authorization!, n: (JSON.parse(o.body) as { events: unknown[] }).events.length }); return answer(); }) as never;
});
const signIn = async (t: string) => { await saveToken(t); setTelemetry(true); };
it('a batch that fails is sent again in the same session', async () => {
  await signIn('a'); track({ type: 'TAP', surface: 'log' });
  answer = async () => { throw new Error('offline'); }; await flush();
  answer = ok; await flush();
  expect(sent).toEqual([{ auth: 'Bearer a', n: 1 }, { auth: 'Bearer a', n: 1 }]);
  setTelemetry(false);
});
it('what waits is sent within ten seconds, and again while it fails; with nothing waiting no timer runs (S7-L9)', async () => {
  jest.useFakeTimers();
  try {
    await signIn('a'); expect(jest.getTimerCount()).toBe(0);
    answer = async () => { throw new Error('offline'); };
    track({ type: 'TAP', surface: 'log' }); expect(jest.getTimerCount()).toBe(1);
    await jest.advanceTimersByTimeAsync(10_000); expect([sent.length, jest.getTimerCount()]).toEqual([1, 1]);
    answer = ok;
    await jest.advanceTimersByTimeAsync(10_000); expect([sent.length, jest.getTimerCount()]).toEqual([2, 0]);
    await jest.advanceTimersByTimeAsync(60_000); expect(sent.length).toBe(2);
    track({ type: 'TAP', surface: 'log' }); setTelemetry(false); expect(jest.getTimerCount()).toBe(0);
  } finally { jest.useRealTimers(); }
});
it('a backlog bigger than one batch goes out batch after batch, with nothing new to set it off', async () => {
  jest.useFakeTimers();
  try {
    await signIn('a'); answer = async () => { throw new Error('offline'); };
    for (let i = 0; i < 60; i++) { track({ type: 'TAP', surface: 'log' }); await jest.advanceTimersByTimeAsync(0); }
    sent.length = 0; answer = ok;
    await jest.advanceTimersByTimeAsync(10_000); expect(sent.map((s) => s.n)).toEqual([50]);
    await jest.advanceTimersByTimeAsync(10_000); expect(sent.map((s) => s.n)).toEqual([50, 10]);
    expect(jest.getTimerCount()).toBe(0);
  } finally { setTelemetry(false); jest.useRealTimers(); }
});
it('a batch that fails after the timer found nothing waiting is tried again all the same', async () => {
  jest.useFakeTimers();
  try {
    await signIn('a'); track({ type: 'TAP', surface: 'log' });
    let fail: (e: Error) => void = () => undefined;
    answer = () => new Promise((_, no) => { fail = no; });
    const stuck = flush();
    await jest.advanceTimersByTimeAsync(10_000); expect(jest.getTimerCount()).toBe(0); // the batch is on its way, so the queue is empty
    fail(new Error('offline')); await stuck;
    answer = ok; await jest.advanceTimersByTimeAsync(10_000); expect(sent.length).toBe(2);
  } finally { setTelemetry(false); jest.useRealTimers(); }
});
it('a batch that fails after the next person signed in is dropped', async () => {
  await signIn('a'); track({ type: 'TAP', surface: 'log' });
  let fail: (e: Error) => void = () => undefined;
  answer = () => new Promise((_, no) => { fail = no; });
  const stuck = flush(); await new Promise((r) => setTimeout(r, 0));
  setTelemetry(false); await saveToken(null); await signIn('b');
  fail(new Error('offline')); await stuck;
  answer = ok; await flush();
  expect(sent).toEqual([{ auth: 'Bearer a', n: 1 }]);
  setTelemetry(false);
});
it('a batch taken before telemetry went off is not sent at all, whoever is signed in by then', async () => {
  await signIn('a'); track({ type: 'TAP', surface: 'log' });
  const going = flush(); // it reads the device id first
  setTelemetry(false); await saveToken('b'); setTelemetry(true);
  await going;
  expect(sent).toEqual([]); // telemetry went off before the request: nothing goes out, under either token
  setTelemetry(false);
});
