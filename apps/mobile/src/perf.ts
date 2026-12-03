/* Performance marks (D02-19): milliseconds from the moment the JavaScript bundle starts to the first frame and to
   the first screen with data. Native start-up before JavaScript is not included; on a device the full cold start is
   measured by the Maestro launch flow. Development builds show the numbers in You. */
import { useEffect } from 'react';

const now = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
const start = now();
const marks = new Map<string, number>();

/** Records the first time something happened; later calls with the same name are ignored. */
export function mark(name: string): void { if (!marks.has(name)) marks.set(name, Math.round(now() - start)); }
export const perfMarks = (): Record<string, number> => Object.fromEntries(marks);
/** Marks the frame after a component first appears. */
export function useMarkFirstFrame(name: string, when = true): void {
  useEffect(() => {
    if (!when) return;
    const id = requestAnimationFrame(() => mark(name));
    return () => cancelAnimationFrame(id);
  }, [name, when]);
}
