import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { extensionManifest, extensionOrigin } from '../extension/origin.ts';
import { icon } from './icons.ts';
import { writeReport } from '../../scripts/report.ts';

const at = (p: string) => new URL(p, import.meta.url).pathname;
rmSync(at('dist'), { recursive: true, force: true });
mkdirSync(at('dist'));
// The service worker's cache is named after a hash of the web sources, so every release gets fresh offline copies.
const BUILD = (() => { const h = createHash('sha256'); for (const f of readdirSync(at('src')).sort()) h.update(f).update(readFileSync(at(`src/${f}`))); return h.digest('hex').slice(0, 12); })();
await build({ entryPoints: [at('src/app.ts'), at('src/sw.ts'), at('src/guard.ts')], outdir: at('dist'), bundle: true, minify: true, format: 'esm', target: 'es2022', define: { __BUILD__: JSON.stringify(BUILD) } });
for (const f of ['index.html', 'terms.html', 'guidelines.html', 'delete-account.html', 'app.css', 'manifest.webmanifest', 'icon.svg']) cpSync(at(`src/${f}`), at(`dist/${f}`));
for (const [name, size, mask] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true]] as const) writeFileSync(at(`dist/${name}`), icon(size, mask));
const server = extensionOrigin(process.env);
rmSync(at('../extension/dist'), { recursive: true, force: true });
await build({ entryPoints: ['content', 'worker', 'options'].map((f) => at(`../extension/src/${f}.ts`)), outdir: at('../extension/dist'), bundle: true, minify: true, format: 'iife', target: 'es2022', define: { __SERVER__: JSON.stringify(server.origin) } });
cpSync(at('../extension/src/options.html'), at('../extension/dist/options.html'));
writeFileSync(at('../extension/dist/manifest.json'), extensionManifest(readFileSync(at('../extension/src/manifest.json'), 'utf8'), server));

const kb = (f: string) => gzipSync(readFileSync(at(f))).length / 1024;
const js = kb('dist/app.js'), guard = kb('dist/guard.js'), css = kb('dist/app.css'), ext = kb('../extension/dist/content.js');
console.log(`app.js ${js.toFixed(1)} KB, guard.js ${guard.toFixed(1)} KB, app.css ${css.toFixed(1)} KB, content.js ${ext.toFixed(1)} KB (gzip)`);
// The web app's JavaScript has no size cap (owner, ADR 0014): its limit is speed, the throttled Core Web Vitals gates
// in e2e/web.spec.ts. Its gzip size is still reported. The stylesheet and the extension's content script, which runs
// inside other people's pages, keep their budgets.
const BUDGET_KB = { 'app.css': 8, 'content.js': 5 };
const size = { 'app.js': js, 'guard.js': guard, 'app.css': css, 'content.js': ext };
writeReport('bundle', { gzipKB: Object.fromEntries(Object.entries(size).map(([k, v]) => [k, +v.toFixed(2)])), budgetKB: BUDGET_KB });
const over = Object.entries(BUDGET_KB).filter(([k, max]) => size[k as keyof typeof size] > max);
if (over.length) throw new Error(`bundle budget exceeded: ${over.map(([k, max]) => `${k} over ${max} KB`).join(', ')}`);
