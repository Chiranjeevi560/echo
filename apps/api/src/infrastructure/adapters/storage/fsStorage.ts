import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { STORAGE_KEY, type ObjectStoragePort } from '../../../application/ports.ts';

/** Object storage on a local directory. Production swaps in an S3-compatible adapter behind the same port; keys are
 *  validated against STORAGE_KEY and resolved inside the root, so no key can reach outside it. */
export function fsStorage(root: string): ObjectStoragePort {
  const base = resolve(root);
  const path = (key: string) => {
    if (!STORAGE_KEY.test(key)) throw new Error('bad storage key');
    const p = resolve(base, key);
    if (!p.startsWith(base + sep)) throw new Error('bad storage key');
    return p;
  };
  return {
    async put(key, bytes, contentType) {
      const p = path(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(`${p}.type`, contentType); await writeFile(p, bytes);
    },
    async get(key) {
      const p = path(key);
      const [bytes, type] = await Promise.all([readFile(p).catch(() => null), readFile(`${p}.type`, 'utf8').catch(() => null)]);
      return bytes && type ? { bytes: new Uint8Array(bytes), contentType: type } : null;
    },
    async delete(key) { const p = path(key); await rm(p, { force: true }); await rm(`${p}.type`, { force: true }); },
    async list(prefix) {
      const out: string[] = [];
      const walk = async (d: string): Promise<void> => {
        for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
          const p = join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else if (!e.name.endsWith('.type')) { const k = relative(base, p).split(sep).join('/'); if (k.startsWith(prefix)) out.push(k); }
        }
      };
      await walk(base);
      return out.sort();
    },
  };
}
