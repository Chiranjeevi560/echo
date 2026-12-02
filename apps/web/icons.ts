import { deflateSync } from 'node:zlib';

/* App icons drawn in code and encoded as PNG (D03-06): concentric rings, Echo's card art, on the brand ink. The
   "maskable" icon keeps the rings inside the central 80% safe zone that Android may crop to a circle. Supersampling
   4 x 4 per pixel gives smooth edges. Deterministic: the same bytes on every build. */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
export function png(size: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array {
  const raw = new Uint8Array(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) raw.set(pixel(x, y), y * (size * 3 + 1) + 1 + x * 3);
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, size); v.setUint32(4, size); head.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const INK: [number, number, number] = [20, 35, 43], RING: [number, number, number] = [238, 243, 244], ACCENT: [number, number, number] = [244, 140, 110];
export function icon(size: number, maskable: boolean): Uint8Array {
  const scale = maskable ? 0.8 : 1, S = 4;
  return png(size, (px, py) => {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const x = ((px + (sx + 0.5) / S) / size - 0.5) * 2 / scale, y = ((py + (sy + 0.5) / S) / size - 0.5) * 2 / scale, d = Math.hypot(x, y);
      // Three rings growing out from a dot: an echo. Widths shrink outward.
      const c = d < 0.14 ? ACCENT : [[0.36, 0.045], [0.58, 0.038], [0.8, 0.032]].some(([rad, w]) => Math.abs(d - rad!) < w!) ? RING : INK;
      r += c[0]; g += c[1]; b += c[2];
    }
    return [Math.round(r / (S * S)), Math.round(g / (S * S)), Math.round(b / (S * S))];
  });
}
