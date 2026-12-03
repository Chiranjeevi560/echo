/* Keeps docs/BRIEF_CROSSWALK.md honest: every row names at least one matrix control or ADR, and every control and ADR
   it names exists. Status is not checked here because it lives only in the matrix. Runs in npm run check. */
import { readdirSync, readFileSync } from 'node:fs';

const ROW = /^\| ([A-Z][0-9A-Za-z.]*) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/;
const WAVES = new Set(['1', '2A', '2B', '2C', '5A', '6', 'L', '3', '4', '5B', 'Later', 'Ext', 'All']);

export function crosswalkErrors(crosswalk: string, controls: Set<string>, adrs: Set<string>): string[] {
  const errors: string[] = [], seen = new Set<string>();
  let rows = 0;
  for (const [i, line] of crosswalk.split('\n').entries()) {
    if (!/^\| [A-Z][0-9A-Za-z.]* \|/.test(line) || line.startsWith('| Ref ')) continue;
    const m = ROW.exec(line);
    if (!m) { errors.push(`line ${i + 1}: malformed row`); continue; }
    rows++;
    const [, ref, , refs, wave] = m;
    if (seen.has(ref!)) errors.push(`line ${i + 1}: ${ref} repeated`);
    seen.add(ref!);
    const ids = refs!.match(/D\d{2}-\d{2}/g) ?? [], adr = refs!.match(/ADR \d{4}/g) ?? [];
    if (!ids.length && !adr.length) errors.push(`line ${i + 1}: ${ref} names no control and no ADR`);
    for (const id of ids) if (!controls.has(id)) errors.push(`line ${i + 1}: ${ref} names ${id}, which is not in the matrix`);
    for (const a of adr) if (!adrs.has(a.slice(4))) errors.push(`line ${i + 1}: ${ref} names ${a}, which does not exist`);
    for (const w of wave!.split(',').map((s) => s.trim())) if (!WAVES.has(w)) errors.push(`line ${i + 1}: ${ref} has unknown wave "${w}"`);
  }
  if (!rows) errors.push('no crosswalk rows found');
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = new URL('../', import.meta.url);
  const matrix = readFileSync(new URL('docs/DOMAIN_MASTERY_MATRIX.md', root), 'utf8');
  const controls = new Set([...matrix.matchAll(/^\| (D\d{2}-\d{2}) \|/gm)].map((m) => m[1]!));
  const adrs = new Set(readdirSync(new URL('docs/adr/', root)).map((f) => /^(\d{4})-/.exec(f)?.[1]).filter((x): x is string => !!x));
  const errors = crosswalkErrors(readFileSync(new URL('docs/BRIEF_CROSSWALK.md', root), 'utf8'), controls, adrs);
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('crosswalk ok');
}
