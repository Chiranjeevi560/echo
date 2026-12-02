import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Builds the real app bundle the way a store build does, then reads it. Development sign-in must be absent.
// The same check on a development bundle must find it, or this test would pass by accident.
const bundleText = (dev: boolean): string => {
  const out = mkdtempSync(join(tmpdir(), 'echo-bundle-'));
  try {
    execFileSync('npx', ['expo', 'export', '--platform', 'android', '--output-dir', out, ...(dev ? ['--dev'] : [])], { cwd: join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CI: '1' } });
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|hbc)$/.test(f)) files.push(p); });
    walk(out);
    return files.map((f) => readFileSync(f, 'latin1')).join('\n');
  } finally { rmSync(out, { recursive: true, force: true }); }
};
describe('store builds have no development sign-in', () => {
  it('production bundle: absent', () => {
    const js = bundleText(false);
    expect(js.length).toBeGreaterThan(100_000);
    expect(js).not.toContain('/v1/dev/session');
  }, 240_000);
  it('development bundle: present (proves the check can fail)', () => {
    expect(bundleText(true)).toContain('/v1/dev/session');
  }, 240_000);
});
