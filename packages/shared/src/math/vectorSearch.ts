/* Nearest neighbours over unit vectors stored in one Float32Array (row-major, n x d). Used where pgvector is absent
   (D04-09): an exact search, and a seeded random-hyperplane LSH index that checks only colliding candidates and
   re-ranks them exactly. Zero I/O; deterministic for a given seed. */

export interface Hit { index: number; score: number }

/** Exact top-k by dot product (cosine for unit vectors). O(n d + n log k). */
export function exactTopK(data: Float32Array, dim: number, query: Float32Array, k: number, skip = -1): Hit[] {
  const n = data.length / dim, heap: Hit[] = [];
  for (let i = 0; i < n; i++) {
    if (i === skip) continue;
    let s = 0;
    for (let j = 0, o = i * dim; j < dim; j++) s += data[o + j]! * query[j]!;
    if (heap.length < k) { heap.push({ index: i, score: s }); if (heap.length === k) heap.sort((a, b) => a.score - b.score); }
    else if (s > heap[0]!.score) { heap[0] = { index: i, score: s }; heap.sort((a, b) => a.score - b.score); }
  }
  return heap.sort((a, b) => b.score - a.score || a.index - b.index);
}

/** mulberry32: a small, fast, seeded generator, so an index is the same on every machine. */
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());

export class LshIndex {
  private readonly planes: Float32Array; private readonly tables: Map<number, number[]>[];
  private readonly data: Float32Array; private readonly dim: number; private readonly tablesCount: number; private readonly bits: number;
  constructor(data: Float32Array, dim: number, tablesCount = 12, bits = 10, seed = 42) {
    if (bits > 30) throw new Error('at most 30 bits per table');
    this.data = data; this.dim = dim; this.tablesCount = tablesCount; this.bits = bits;
    const r = rng(seed);
    this.planes = Float32Array.from({ length: tablesCount * bits * dim }, () => gauss(r));
    this.tables = Array.from({ length: tablesCount }, () => new Map());
    const n = data.length / dim;
    for (let i = 0; i < n; i++) for (let t = 0; t < tablesCount; t++) {
      const h = this.hash(t, data, i * dim), b = this.tables[t]!.get(h);
      if (b) b.push(i); else this.tables[t]!.set(h, [i]);
    }
  }
  private hash(t: number, v: Float32Array, off: number): number {
    let h = 0;
    for (let b = 0; b < this.bits; b++) {
      let s = 0;
      for (let j = 0, p = (t * this.bits + b) * this.dim; j < this.dim; j++) s += this.planes[p + j]! * v[off + j]!;
      if (s >= 0) h |= 1 << b;
    }
    return h;
  }
  /** Approximate top-k: candidates from each table's bucket and its one-bit neighbours, re-ranked exactly. */
  query(q: Float32Array, k: number, skip = -1): Hit[] {
    const seen = new Set<number>();
    for (let t = 0; t < this.tablesCount; t++) {
      const h = this.hash(t, q, 0);
      for (const key of [h, ...Array.from({ length: this.bits }, (_, b) => h ^ (1 << b))]) for (const i of this.tables[t]!.get(key) ?? []) if (i !== skip) seen.add(i);
    }
    const hits: Hit[] = [];
    for (const i of seen) { let s = 0; for (let j = 0, o = i * this.dim; j < this.dim; j++) s += this.data[o + j]! * q[j]!; hits.push({ index: i, score: s }); }
    return hits.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, k);
  }
}
