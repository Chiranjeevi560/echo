/* The web shell (Wave 2C, ADR 0013 §8): the privacy guard was split into its own file, so it must be cached with the
   shell for offline use. The web app's JavaScript has no size cap (ADR 0014); the stylesheet and the extension's
   content script keep theirs, and the build enforces them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(new URL(`../../apps/web/${p}`, import.meta.url), 'utf8');

describe('web shell', () => {
  it('the service worker caches every built page script, the guard included', () => {
    const files = /FILES = \[([^\]]*)\]/.exec(src('src/sw.ts'))?.[1] ?? '';
    for (const f of ['/app.js', '/guard.js', '/app.css']) expect(files).toContain(`'${f}'`);
  });
  it('reports every file; caps only the stylesheet and the extension script, and the build fails over a cap', () => {
    const b = src('build.ts');
    expect(/const size = \{([^}]*)\}/.exec(b)?.[1]).toBe(" 'app.js': js, 'guard.js': guard, 'app.css': css, 'content.js': ext ");
    expect(/const BUDGET_KB = \{([^}]*)\}/.exec(b)?.[1]).toBe(" 'app.css': 8, 'content.js': 5 ");
    expect(b).toContain('size[k as keyof typeof size] > max);\nif (over.length) throw');
  });
});
