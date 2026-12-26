/* When notifications the push service refuses are worth waking someone (review of slice 7, S7-L3; Google SRE, "Monitoring
   Distributed Systems": page on what people notice, once an outage). */

/** Messages the push service answered, and those it refused for what they are. */
export interface Tally { answered: number; refused: number }
/** An outage: at least this many were refused, and they are half or more of those answered. */
export const REFUSED_PAGE_MIN = 5;
export const mostlyRefused = (t: Tally): boolean => t.refused >= REFUSED_PAGE_MIN && t.refused * 2 >= t.answered;
/** At most one page in this long, and passes are added up over as long: five refusals a minute apart are an outage too. */
export const REFUSED_WINDOW_MS = 15 * 60_000;
export interface Outage extends Tally { from: Date }
/** Adds up the worker's passes. `at` is a clock that never goes back, in milliseconds. */
export function refusedPushes() {
  let sum: Outage & { at: number } | null = null, owed: Outage | null = null, pagedAt = -Infinity;
  return {
    /** Adds one pass and gives the outage to page now, if there is one. It is given again until `paged`. */
    add(pass: Tally, from: Date, at: number): Outage | null {
      if (!sum || at - sum.at >= REFUSED_WINDOW_MS) sum = { answered: 0, refused: 0, from, at };
      sum.answered += pass.answered; sum.refused += pass.refused;
      const found = mostlyRefused(pass) ? { ...pass, from } : mostlyRefused(sum) ? { answered: sum.answered, refused: sum.refused, from: sum.from } : owed;
      owed = at - pagedAt >= REFUSED_WINDOW_MS ? found : null;
      return owed;
    },
    paged(at: number): void { pagedAt = at; owed = null; sum = null; },
  };
}
