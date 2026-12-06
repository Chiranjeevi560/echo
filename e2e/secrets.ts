/* The seven doors, door 2 (D11-20): no secret reaches a bundle that ships to people. GitHub secret scanning and the
   patterns Google, Meta and Apple publish for their own keys: private keys, cloud and token formats, and connection
   strings or Echo server variables carrying a value. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const SECRET_PATTERNS: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Stripe key', /\b[rs]k_(live|test)_[A-Za-z0-9]{10,}/],
  ['database URL with a password', /\bpostgres(ql)?:\/\/[^\s"'`:/@]+:[^\s"'`@]+@/],
  ['Echo server variable with a value', /\b(DATABASE_URL|READ_DATABASE_URL|OAUTH_CLIENT_SECRET|EXPO_ACCESS_TOKEN)\s*[=:]\s*\\?["'`]?(?!process\.env|import\.meta)[^\s"'`,;\\]{6,}/],
];
const TEXT = /\.(js|mjs|cjs|css|html|json|map|txt|webmanifest|svg)$/;
/** Every text file under a bundle folder, with the first secret pattern each one matches. */
export function secretsIn(dir: string): { files: number; found: string[] } {
  const found: string[] = []; let files = 0;
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (TEXT.test(f)) {
    files++;
    const text = readFileSync(p, 'utf8');
    for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) found.push(`${p}: ${name}`);
  } } };
  walk(dir);
  return { files, found };
}
