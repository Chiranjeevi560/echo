/* The standards register, imported and enforced (D11-23, D11-24; docs/standards/BIG_THREE_PARITY.md section 1).
   Sources with an official machine-readable list are imported from the publisher's own file, never typed: the raw file
   is kept in docs/standards/sources/ with its SHA-256 and version in docs/standards/IMPORTS.json, and each source gets
   one Markdown file with one row per requirement and an Echo mapping for each row: matrix controls that prove it, or
   a written exception.

   --import <key>  fetches the pinned file, records its hash, and writes the source's file; hand-written mappings of
                   rows that still exist are kept, new rows start unmapped (and fail --check until mapped).
   --check         (npm run check) re-parses every kept raw file and fails when a hash, a row count, a row's id or
                   text, or a mapping does not hold; it also reports how many Tier 1 sources have a file. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mdCell } from './score-rules.ts';

export interface Row { id: string; level: string; text: string }
export interface Source { key: string; register: string; title: string; version: string; url: string; licence: string; raw: string; zipEntry?: string; parse(raw: string): Row[] }
export interface Imported { register: string; version: string; url: string; raw: string; sha256: string; rows: number; imported: string }

export const DIR = 'docs/standards', IMPORTS = `${DIR}/IMPORTS.json`, MATRIX = 'docs/DOMAIN_MASTERY_MATRIX.md', REGISTER = `${DIR}/BIG_THREE_PARITY.md`;
export const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and line breaks. */
export function csv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const one = (s: string) => s.replace(/\s+/g, ' ').trim();
export const SOURCES: Source[] = [
  { key: 'asvs', register: 'S1', title: 'OWASP Application Security Verification Standard', version: '5.0.0', licence: 'CC BY-SA 4.0, OWASP Foundation',
    url: 'https://github.com/OWASP/ASVS/releases/download/v5.0.0_release/OWASP_Application_Security_Verification_Standard_5.0.0_en.flat.json',
    raw: 'asvs-5.0.0.flat.json',
    parse: (raw) => (JSON.parse(raw) as { requirements: { req_id: string; req_description: string; L: string }[] }).requirements
      .map((r) => ({ id: r.req_id, level: `L${r.L}`, text: one(r.req_description) })) },
  { key: 'masvs', register: 'S2', title: 'OWASP Mobile Application Security Verification Standard', version: '2.1.0', licence: 'CC BY-SA 4.0, OWASP Foundation',
    url: 'https://github.com/OWASP/masvs/releases/download/v2.1.0/OWASP_MASVS.cdx.json', raw: 'masvs-2.1.0.cdx.json',
    parse: (raw) => (JSON.parse(raw) as { definitions: { standards: { requirements: { identifier: string; title: string }[] }[] } }).definitions.standards[0]!.requirements
      .filter((r) => /-\d+$/.test(r.identifier)).map((r) => ({ id: r.identifier, level: '', text: one(r.title) })) },
  { key: 'cwe-top25', register: 'S4', title: 'CWE Top 25 Most Dangerous Software Weaknesses (MITRE CWE view 1435)', version: '2025', licence: 'CWE Terms of Use, The MITRE Corporation',
    url: 'https://cwe.mitre.org/data/csv/1435.csv.zip', zipEntry: '1435.csv', raw: 'cwe-top25-2025.csv',
    parse: (raw) => csv(raw).slice(1).filter((r) => r.length > 1).map((r) => ({ id: `CWE-${r[0]}`, level: '', text: one(r[1]!) })) },
  { key: 'scorecard', register: 'G6', title: 'OpenSSF Scorecard checks', version: 'v5.7.0', licence: 'Apache-2.0, OpenSSF Scorecard Authors',
    url: 'https://raw.githubusercontent.com/ossf/scorecard/v5.7.0/docs/checks/internal/checks.yaml', raw: 'scorecard-v5.7.0-checks.yaml',
    // The file's own shape: each check is a two-space key under "checks:", with "risk:" and "short:" four spaces in.
    parse: (raw) => {
      const rows: Row[] = []; let cur: Row | null = null;
      for (const line of raw.split('\n')) {
        const k = /^ {2}([A-Za-z][A-Za-z-]*):\s*$/.exec(line);
        if (k) { cur = { id: k[1]!, level: '', text: '' }; rows.push(cur); continue; }
        const f = /^ {4}(risk|short):\s*(.+)$/.exec(line);
        if (cur && f) { if (f[1] === 'risk') cur.level = f[2]!.trim(); else cur.text = one(f[2]!.replace(/^"|"$/g, '')); }
      }
      return rows;
    } },
  { key: 'wcag', register: 'E1', title: 'Web Content Accessibility Guidelines (success criteria)', version: '2.2', licence: 'W3C Document License',
    url: 'https://www.w3.org/WAI/WCAG22/wcag.json', raw: 'wcag-2.2.json',
    parse: (raw) => (JSON.parse(raw) as { principles: { guidelines: { successcriteria: { num: string; level: string; handle: string }[] }[] }[] }).principles
      .flatMap((p) => p.guidelines.flatMap((g) => g.successcriteria.map((s) => ({ id: s.num, level: s.level || 'removed', text: one(s.handle) })))) },
];

export const fileOf = (s: Source): string => `${DIR}/${s.register}-${s.key}.md`;
const HEAD = '| ID | Level | Requirement | Echo mapping |';

export function render(s: Source, rows: Row[], mapping: Map<string, string>, meta: Imported): string {
  return [`# ${s.register}: ${s.title} ${s.version}`, '',
    `Imported by \`node scripts/standards.ts --import ${s.key}\` on ${meta.imported} from <${s.url}> (kept as \`sources/${s.raw}\`, SHA-256 \`${meta.sha256}\`). ${meta.rows} rows. Licence: ${s.licence}.`, '',
    'Each row is mapped to the matrix controls that prove it, or to `exception: <why>`. Only the mapping column is edited by hand; `npm run check` re-parses the kept file and fails if a row, a count or a hash changes, or a mapping names no control.', '',
    HEAD, '|---|---|---|---|', ...rows.map((r) => `| ${mdCell(r.id)} | ${mdCell(r.level)} | ${mdCell(r.text)} | ${mdCell(mapping.get(r.id) ?? '')} |`), ''].join('\n');
}

/** The table rows of a source file: id, level, text and mapping, with Markdown cell escapes undone. */
export function readTable(md: string): { id: string; level: string; text: string; mapping: string }[] {
  const at = md.indexOf(HEAD);
  if (at < 0) return [];
  const cells = (line: string) => { const out: string[] = []; let cur = '';
    for (let i = 1; i < line.length - 1; i++) { if (line[i] === '\\' && i + 1 < line.length - 1) { cur += line[++i]; continue; } if (line[i] === '|') { out.push(cur.trim()); cur = ''; continue; } cur += line[i]; }
    return [...out, cur.trim()]; };
  return md.slice(at).split('\n').slice(2).filter((l) => l.startsWith('|')).map((l) => { const [id = '', level = '', text = '', mapping = ''] = cells(l); return { id, level, text, mapping }; });
}

const CONTROL = /^D\d{2}-\d{2}$/;
/** A mapping is one or more matrix controls (comma-separated) that exist, or a written exception of at least 20 characters. */
export function mappingError(m: string, controls: ReadonlySet<string>): string | null {
  if (m.startsWith('exception:')) return m.slice('exception:'.length).trim().length >= 20 ? null : 'an exception needs a written reason';
  if (!m) return 'unmapped: name the matrix controls that prove it, or write an exception';
  const ids = m.split(',').map((x) => x.trim());
  const bad = ids.filter((x) => !CONTROL.test(x) || !controls.has(x));
  return bad.length ? `names no matrix control: ${bad.join(', ')}` : null;
}

/** Everything wrong with one imported source, given its kept raw file, its record and its Markdown file. */
export function sourceErrors(s: Source, raw: Buffer | null, meta: Imported | undefined, md: string | null, controls: ReadonlySet<string>): string[] {
  const where = fileOf(s);
  if (!meta) return [`${s.key}: not in ${IMPORTS}; run node scripts/standards.ts --import ${s.key}`];
  if (!raw) return [`${s.key}: the kept file sources/${s.raw} is missing`];
  if (sha(raw) !== meta.sha256) return [`${s.key}: sources/${s.raw} does not match its recorded SHA-256; re-import it, never edit it`];
  if (meta.version !== s.version || meta.url !== s.url) return [`${s.key}: recorded version or URL differs from the pinned source; re-import it`];
  const rows = s.parse(raw.toString('utf8'));
  if (rows.length !== meta.rows) return [`${s.key}: the kept file has ${rows.length} rows, ${meta.rows} recorded at import`];
  if (md === null) return [`${where}: missing`];
  const table = readTable(md), errors: string[] = [];
  if (table.length !== rows.length) errors.push(`${where}: ${table.length} rows, the import has ${rows.length}`);
  rows.forEach((r, i) => {
    const t = table[i];
    if (!t) return;
    if (t.id !== r.id || t.level !== r.level || t.text !== r.text) errors.push(`${where}: row ${i + 1} (${t.id}) is not the imported ${r.id}; requirement text is never edited by hand`);
    const e = mappingError(t.mapping, controls);
    if (e) errors.push(`${where}: ${r.id} ${e}`);
  });
  return errors;
}

export const matrixControls = (matrix: string): Set<string> => new Set([...matrix.matchAll(/^\| (D\d{2}-\d{2}) \|/gm)].map((m) => m[1]!));
/** Tier 1 sources of the register (section 3), by id. */
export const tierOne = (register: string): string[] => [...register.matchAll(/^\| ([A-Z]\d+) \| .+? \| 1 \|/gm)].map((m) => m[1]!);

async function fetchRaw(s: Source): Promise<Buffer> {
  const res = await fetch(s.url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${s.url}: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (!s.zipEntry) return body;
  const tmp = mkdtempSync(join(tmpdir(), 'standards-'));
  try {
    writeFileSync(join(tmp, 'a.zip'), body);
    return execFileSync('unzip', ['-p', join(tmp, 'a.zip'), s.zipEntry], { maxBuffer: 64 * 1024 * 1024 });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const imports: Record<string, Imported> = existsSync(IMPORTS) ? JSON.parse(readFileSync(IMPORTS, 'utf8')) : {};
  if (process.argv[2] === '--import') {
    const s = SOURCES.find((x) => x.key === process.argv[3]);
    if (!s) { console.error(`usage: node scripts/standards.ts --import ${SOURCES.map((x) => x.key).join('|')}`); process.exit(2); }
    const raw = await fetchRaw(s), rows = s.parse(raw.toString('utf8'));
    if (!rows.length || new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error(`${s.key}: no rows, or duplicate ids`);
    writeFileSync(`${DIR}/sources/${s.raw}`, raw);
    const old = existsSync(fileOf(s)) ? readTable(readFileSync(fileOf(s), 'utf8')) : [];
    const mapping = new Map(old.filter((r) => r.mapping).map((r) => [r.id, r.mapping]));
    const meta: Imported = { register: s.register, version: s.version, url: s.url, raw: `sources/${s.raw}`, sha256: sha(raw), rows: rows.length, imported: new Date().toISOString().slice(0, 10) };
    writeFileSync(IMPORTS, `${JSON.stringify({ ...imports, [s.key]: meta }, null, 2)}\n`);
    writeFileSync(fileOf(s), render(s, rows, mapping, meta));
    console.log(`${s.key}: ${rows.length} rows imported, ${rows.filter((r) => !mapping.has(r.id)).length} unmapped`);
  } else if (process.argv[2] === '--check') {
    const controls = matrixControls(readFileSync(MATRIX, 'utf8'));
    const errors = SOURCES.flatMap((s) => sourceErrors(s, existsSync(`${DIR}/sources/${s.raw}`) ? readFileSync(`${DIR}/sources/${s.raw}`) : null, imports[s.key],
      existsSync(fileOf(s)) ? readFileSync(fileOf(s), 'utf8') : null, controls));
    for (const e of errors) console.error(`standards: ${e}`);
    if (errors.length) process.exit(1);
    const tier = tierOne(readFileSync(REGISTER, 'utf8')), done = new Set(SOURCES.map((s) => s.register));
    console.log(`standards: ${SOURCES.length} imported sources, ${SOURCES.reduce((n, s) => n + imports[s.key]!.rows, 0)} rows, every row mapped; ${tier.filter((t) => done.has(t)).length} of ${tier.length} Tier 1 sources have a file`);
  } else { console.error('usage: node scripts/standards.ts --import <key> | --check'); process.exit(2); }
}
