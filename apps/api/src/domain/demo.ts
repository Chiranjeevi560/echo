/* Local demo mode (owner decision 2026-12-05, Wave 5A): sample data on the local development server only, so every
   screen can be seen on a phone. It rides on development sign-in, which itself works only with NODE_ENV=development
   on localhost (devAuth.ts), so asking for it anywhere else is an error and the server refuses to start. */
import { AsyncLocalStorage } from 'node:async_hooks';

export type DemoAt = 'before' | 'at';
/** The sample people live in India, so the demo's day is India's day. */
export const DEMO_ZONE = 'Asia/Kolkata';

export function demoDecision(env: Record<string, string | undefined>, devAuth: boolean): boolean {
  if (env.ECHO_DEMO !== '1') return false;
  if (env.NODE_ENV === 'production' || !devAuth) throw new Error('ECHO_DEMO needs development sign-in on localhost (NODE_ENV=development, ECHO_DEV_AUTH=1)');
  return true;
}

const parts = (zone: string, d: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d).map((p) => [p.type, Number(p.value)]));
/** The instant that is hh:mm local time in `zone`, `day` days after the local day that holds `ref`. */
export function atLocal(zone: string, ref: Date, hh: number, mm: number, day = 0): Date {
  const p = parts(zone, ref);
  const guess = Date.UTC(p.year!, p.month! - 1, p.day! + day, hh, mm);
  const q = parts(zone, new Date(guess));
  const offset = Date.UTC(q.year!, q.month! - 1, q.day!, q.hour!, q.minute!, q.second!) - guess;
  return new Date(guess - offset);
}

/** The demo's clock. It starts at 20:30 ("Before 9 PM") or 21:05 ("At 9 PM") on today's local date and then runs at
 *  real speed, so rate windows and expiries still move. `during` holds it at another local time while the seed writes
 *  the sample past, for the seed's own work only: the held time lives in that call's async context, so the seed's
 *  in-process requests see it and every other request at the same moment sees the live clock (review of Wave 5A
 *  slices 1-3, L6). */
export function demoClock(real: () => Date = () => new Date()) {
  let at: DemoAt = 'at', from = real();
  const held = new AsyncLocalStorage<{ base: Date; since: Date }>();
  const start = () => atLocal(DEMO_ZONE, from, at === 'at' ? 21 : 20, at === 'at' ? 5 : 30);
  const live = () => new Date(start().getTime() + (real().getTime() - from.getTime()));
  return {
    now: (): Date => {
      const h = held.getStore();
      return h ? new Date(h.base.getTime() + (real().getTime() - h.since.getTime())) : live();
    },
    get at(): DemoAt { return at; },
    set(v: DemoAt): void { at = v; from = real(); },
    during<T>(day: number, hh: number, mm: number, fn: () => Promise<T>): Promise<T> {
      // The demo's own day, not the real one: they part when midnight passes while it runs.
      return held.run({ base: atLocal(DEMO_ZONE, live(), hh, mm, day), since: real() }, fn);
    },
  };
}
export type DemoClock = ReturnType<typeof demoClock>;
