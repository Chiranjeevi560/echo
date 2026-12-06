/* Door 2's scanner (e2e/secrets.ts) must still recognise each kind of secret it promises to find. The samples are
   assembled at run time, so this file holds no secret for a scanner to report. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SECRET_PATTERNS, secretsIn } from '../../e2e/secrets.ts';

const j = (...p: string[]) => p.join('');
const SAMPLES: Record<string, string> = {
  'private key': j('-----BEGIN ', 'RSA PRIVATE KEY-----'), 'AWS access key': j('AKIA', 'Q3EXAMPLE7KEYX2Y'), 'Google API key': j('AIza', 'Sy', 'A'.repeat(33)),
  'GitHub token': j('ghp_', 'a1'.repeat(18)), 'Slack token': j('xoxb-', '12345-67890-abc'), 'Stripe key': j('sk_', 'live_', 'abcdef123456'),
  'database URL with a password': j('postgresql://', 'echo:hunter2', '@db.internal/echo'), 'Echo server variable with a value': j('OAUTH_CLIENT', '_SECRET="', 'abc123xyz"'),
};
describe('door 2: the bundle secret scanner', () => {
  it('finds each kind of secret, in a nested file, and nothing in ordinary code', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(SECRET_PATTERNS.map(([n]) => n).sort());
    for (const [name, sample] of Object.entries(SAMPLES)) {
      const dir = mkdtempSync(join(tmpdir(), 'bundle-')); mkdirSync(join(dir, 'static', 'js'), { recursive: true });
      writeFileSync(join(dir, 'static', 'js', 'app.js'), `const x = ${JSON.stringify(sample)};`);
      expect([name, secretsIn(dir).found]).toEqual([name, [`${join(dir, 'static', 'js', 'app.js')}: ${name}`]]);
    }
    const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    writeFileSync(join(dir, 'app.js'), "fetch('/v1/me'); const DATABASE_URL = process.env.X; const u = 'postgresql://localhost/echo'; // AKIA in prose");
    expect(secretsIn(dir)).toEqual({ files: 1, found: [] });
  });
});
