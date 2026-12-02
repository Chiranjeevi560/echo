import { guardCapture } from '../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
/** A play counts after half the length or four minutes, whichever is less. */
export const counts = (played: number, duration: number): boolean => Number.isFinite(duration) && duration >= 30 && played >= Math.min(duration / 2, 240);
/** Runs on the device: blocked and sensitive items never leave the browser. */
export function prepare(url: string, title: string): { url: string; title: string } | null {
  const g = guardCapture({ url, title: title.replace(/^\(\d+\)\s*/, '').replace(/\s[-|•]\s(YouTube( Music)?|Spotify|Netflix)$/i, '') });
  return g.allowed && !g.sensitive ? { url: g.canonicalUrl, title: g.title } : null;
}
/** Adds up time really played, ignoring seeks. A restart of the same item is a new play. */
export class PlayTracker {
  private key = ''; private last = 0; private played = 0; private sent = false;
  /** Seconds really played of the current item, when it has counted as a play; otherwise 0. */
  playedOnPause(key: string): number { return key === this.key && this.sent ? Math.round(this.played) : 0; }
  tick(key: string, time: number, duration: number): boolean {
    if (key !== this.key || time < Math.min(5, this.last - 10)) { this.key = key; this.played = 0; this.sent = false; this.last = time; return false; }
    const step = time - this.last;
    this.last = time;
    if (step > 0 && step < 5) this.played += step;
    if (this.sent || !counts(this.played, duration)) return false;
    this.sent = true;
    return true;
  }
}
