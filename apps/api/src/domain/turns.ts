/** Runs at most `n` pieces of work at a time; the rest wait in the order they came. */
export function turns(n: number): <T>(work: () => Promise<T>) => Promise<T> {
  let free = n;
  const queue: (() => void)[] = [];
  return async (work) => {
    if (free > 0) free--; else await new Promise<void>((go) => { queue.push(go); });
    try { return await work(); } finally { const next = queue.shift(); if (next) next(); else free++; }
  };
}
