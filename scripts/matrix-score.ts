/* Scores docs/DOMAIN_MASTERY_MATRIX.md from its rows, so the summary can never be edited by hand.
   node scripts/matrix-score.ts          print scores
   node scripts/matrix-score.ts --write  rewrite the summary block
   node scripts/matrix-score.ts --check  fail if the rows are malformed or the summary is stale (runs in npm run check) */
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../docs/DOMAIN_MASTERY_MATRIX.md', import.meta.url);
const WEIGHT = { VERIFIED_100: 1, PARTIAL: 0.4, NOT_STARTED: 0, EXTERNAL_BLOCKED: 0 } as const;
type Status = keyof typeof WEIGHT;
const ROW = /^\| (D(\d{2})-(\d{2})) \| ([^|]+) \| ([^|]+) \| (NOT_STARTED|PARTIAL|VERIFIED_100|EXTERNAL_BLOCKED) \| (P[1-4]) \| ([^|]*) \|$/;
const START = '<!-- scores:start -->', END = '<!-- scores:end -->';

const text = readFileSync(FILE, 'utf8');
const errors: string[] = [];
const domains = new Map<string, { name: string; rows: Status[] }>();
let current = '';
for (const [i, line] of text.split('\n').entries()) {
  const h = /^## (D\d{2}) — (.+)$/.exec(line);
  if (h) { current = h[1]!; if (domains.has(current)) errors.push(`line ${i + 1}: ${current} heading repeated`); domains.set(current, { name: h[2]!, rows: [] }); continue; }
  if (!/^\| D\d{2}-/.test(line)) continue;
  const m = ROW.exec(line);
  if (!m) { errors.push(`line ${i + 1}: malformed control row`); continue; }
  const d = domains.get(`D${m[2]}`);
  if (!d || `D${m[2]}` !== current) { errors.push(`line ${i + 1}: ${m[1]} is outside its domain section`); continue; }
  if (Number(m[3]) !== d.rows.length + 1) errors.push(`line ${i + 1}: ${m[1]} out of sequence`);
  d.rows.push(m[6] as Status);
}
// A domain holds 10 to 40 controls. The upper bound was 22 until the owner's monetization decisions and the standards
// register (ADR 0017, docs/standards/BIG_THREE_PARITY.md) added controls; line-by-line detail lives in docs/standards/.
for (const [id, d] of domains) if (d.rows.length < 10 || d.rows.length > 40) errors.push(`${id}: ${d.rows.length} controls, expected 10 to 40`);
if (domains.size !== 15) errors.push(`expected 15 domains, found ${domains.size}`);

const score = (rows: Status[]) => Math.round((100 * rows.reduce((s, r) => s + WEIGHT[r], 0)) / rows.length);
const count = (rows: Status[], s: Status) => rows.filter((r) => r === s).length;
const all = [...domains.values()].flatMap((d) => d.rows);
const lines = [
  START,
  '| Domain | Controls | Verified | Partial | Not started | External | Score |',
  '|---|---|---|---|---|---|---|',
  ...[...domains].map(([id, d]) => `| ${id} ${d.name} | ${d.rows.length} | ${count(d.rows, 'VERIFIED_100')} | ${count(d.rows, 'PARTIAL')} | ${count(d.rows, 'NOT_STARTED')} | ${count(d.rows, 'EXTERNAL_BLOCKED')} | ${score(d.rows)} |`),
  `| **All** | ${all.length} | ${count(all, 'VERIFIED_100')} | ${count(all, 'PARTIAL')} | ${count(all, 'NOT_STARTED')} | ${count(all, 'EXTERNAL_BLOCKED')} | **${Math.round([...domains.values()].reduce((s, d) => s + score(d.rows), 0) / domains.size)}** |`,
  END,
].join('\n');

const a = text.indexOf(START), b = text.indexOf(END);
if (a < 0 || b < a) errors.push('summary markers missing');
const mode = process.argv[2];
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const next = text.slice(0, a) + lines + text.slice(b + END.length);
if (mode === '--write') writeFileSync(FILE, next);
else if (mode === '--check' && next !== text) { console.error('Matrix summary is stale: run node scripts/matrix-score.ts --write'); process.exit(1); }
console.log(lines.split('\n').slice(1, -1).join('\n'));
