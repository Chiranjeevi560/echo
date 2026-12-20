/* Reads a forwarded mail as data, never as a page (IN-03, ADR 0026 decision 7). It returns words only: HTML is reduced
   to its text, and nothing in it is rendered, run or fetched. Every limit and every oddity is a refusal, never a guess,
   because a mail two programs read differently is how a filter is passed (RFC 2045, 2046, 5322; Gmail too refuses
   malformed and duplicated header fields). One pass over the bytes; no pattern here can backtrack. */

export type MailRefusal = 'TOO_LARGE' | 'MALFORMED' | 'TOO_DEEP' | 'TOO_MANY_PARTS' | 'ATTACHMENT' | 'UNSUPPORTED';
export class MailRefused extends Error { readonly reason: MailRefusal; constructor(reason: MailRefusal) { super(reason); this.reason = reason; } }
const refuse = (reason: MailRefusal): never => { throw new MailRefused(reason); };

/** Bytes of a whole mail, bytes and fields of one header, depth of nested parts, parts in all, and DKIM signatures. */
export const MAX_MAIL = 1024 * 1024, MAX_HEADER = 64 * 1024, MAX_FIELDS = 200, MAX_DEPTH = 5, MAX_PARTS = 20, MAX_SIGNATURES = 10;

/** What a DKIM-Signature field says it covers. It proves nothing by itself: anyone can write one. */
export interface Claim {
  /** d=, the domain it names. */ domain: string;
  /** The fields it covers, in lower case, as often as it names them. */ signed: readonly string[];
  /** It covers the whole body: no l= limit, after which anyone may add text. */ whole: boolean;
}

export interface Mail {
  /** The one address in the one From field, its domain in lower case. */ from: { local: string; domain: string };
  subject: string;
  /** The names of the fields the mail has, in lower case. */ fields: string[];
  /** When it says it was written, and its Message-ID; null without one. */ date: Date | null; id: string | null;
  /** Every DKIM-Signature field it has, whether or not it verifies. */ claims: Claim[];
  /** The words of its text parts, or of its HTML parts when it has no text. */ text: string;
}
type Fields = { name: string; value: string }[];

/** Fields that decide who sent a mail or how it is read: at most one of each. */
const SINGLE = new Set(['from', 'sender', 'subject', 'date', 'to', 'cc', 'reply-to', 'message-id', 'mime-version', 'content-type', 'content-transfer-encoding', 'content-disposition']);
const CHARSETS: Record<string, string> = { 'utf-8': 'utf-8', utf8: 'utf-8', 'us-ascii': 'utf-8', ascii: 'utf-8', 'iso-8859-1': 'windows-1252', 'windows-1252': 'windows-1252' };
const decode = (bytes: Uint8Array, charset: string): string => {
  const known = Object.hasOwn(CHARSETS, charset) ? CHARSETS[charset]! : refuse('UNSUPPORTED');
  try { return new TextDecoder(known, { fatal: true }).decode(bytes); } catch { return refuse('MALFORMED'); }
};
const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** The header fields and the body after them. `s` holds one byte per character. */
function split(s: string): { fields: Fields; body: string } {
  const end = s.startsWith('\r\n') ? 0 : s.indexOf('\r\n\r\n');
  const head = end < 0 ? s : s.slice(0, end), body = end < 0 ? '' : s.slice(end === 0 ? 2 : end + 4);
  if (head.length > MAX_HEADER) refuse('TOO_LARGE');
  const fields: Fields = [], seen = new Set<string>();
  for (const line of head === '' ? [] : head.split('\r\n')) {
    if (line.startsWith(' ') || line.startsWith('\t')) {
      const last = fields.at(-1) ?? refuse('MALFORMED');
      last.value += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':'), name = line.slice(0, Math.max(colon, 0)).toLowerCase();
    if (!/^[!-9;-~]+$/.test(name)) refuse('MALFORMED');
    if (SINGLE.has(name) && seen.has(name)) refuse('MALFORMED');
    seen.add(name);
    fields.push({ name, value: line.slice(colon + 1).trim() });
    if (fields.length > MAX_FIELDS) refuse('TOO_LARGE');
  }
  return { fields, body };
}
const field = (f: Fields, name: string) => f.find((x) => x.name === name)?.value;

/** `value; name=x; other="y"`: each parameter once, with no continuations (RFC 2231), which readers disagree on. */
function params(raw: string): { value: string; params: Map<string, string> } {
  const out = new Map<string, string>(), first = raw.indexOf(';');
  let rest = first < 0 ? '' : raw.slice(first + 1);
  while (rest.trim() !== '') {
    const m = /^\s*([A-Za-z0-9-]+)=(?:"([^"\\]*)"|([^\s;"()<>@,\\]+))\s*(?:;|$)/.exec(rest) ?? refuse('MALFORMED');
    const name = m[1]!.toLowerCase();
    if (out.has(name)) refuse('MALFORMED');
    out.set(name, m[2] ?? m[3]!);
    rest = rest.slice(m[0].length);
  }
  return { value: (first < 0 ? raw : raw.slice(0, first)).trim().toLowerCase(), params: out };
}

/** The address of a From field that holds exactly one. The name shown beside it is ignored: anyone can write it. */
export function mailbox(value: string): { local: string; domain: string } {
  const bare = value.trim(), open = bare.lastIndexOf('<');
  let addr = bare;
  if (open >= 0) {
    if (!bare.endsWith('>')) refuse('MALFORMED');
    addr = bare.slice(open + 1, -1);
    const name = bare.slice(0, open).trim();
    const quoted = name.length > 1 && name.startsWith('"') && name.endsWith('"');
    // Outside quotes, an address, a list or a second mailbox in the name is how one mail shows two senders.
    if (quoted ? /["\\]/.test(name.slice(1, -1)) : /["<>@,;:()\\]/.test(name)) refuse('MALFORMED');
  }
  const at = addr.indexOf('@'), local = addr.slice(0, Math.max(at, 0)), domain = addr.slice(at + 1).toLowerCase();
  if (!/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}$/.test(local) || !isHost(domain)) refuse('MALFORMED');
  return { local, domain };
}
/** A DNS name of two labels or more, in ASCII. */
export const isHost = (h: string): boolean => h.length <= 253 && h.includes('.') && h.split('.').every((l) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith('-') && !l.endsWith('-'));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** An RFC 5322 date with its zone, and no day that does not exist. */
export function mailDate(value: string): Date {
  const m = /^(?:(?:mon|tue|wed|thu|fri|sat|sun), ?)?(\d{1,2}) ([a-z]{3}) (\d{4}) (\d{2}):(\d{2})(?::(\d{2}))? (?:([+-])(\d{2})(\d{2})|gmt|ut)(?: \([a-z0-9 :+-]{1,40}\))?$/i.exec(value) ?? refuse('MALFORMED');
  const month = MONTHS.indexOf(m[2]!.toLowerCase()), [d, y, h, min, s] = [m[1], m[3], m[4], m[5], m[6] ?? '0'].map(Number) as [number, number, number, number, number];
  const at = Date.UTC(y, month, d, h, min, Math.min(s, 59)), back = new Date(at); // a leap second is read as the one before
  if (month < 0 || back.getUTCDate() !== d || h > 23 || min > 59 || s > 60 || Number(m[9] ?? 0) > 59) refuse('MALFORMED');
  return new Date(at - (m[7] === '-' ? -1 : 1) * (Number(m[8] ?? 0) * 60 + Number(m[9] ?? 0)) * 60_000);
}
const messageId = (value: string): string => (/^<[!-;=?-~]{1,250}>$/.test(value) ? value : refuse('MALFORMED'));
function claim(value: string): Claim {
  const tags = new Map(value.split(';').map((t) => { const i = t.indexOf('='); return [t.slice(0, Math.max(i, 0)).trim(), t.slice(i + 1).replace(/\s+/g, '')] as const; }));
  return { domain: (tags.get('d') ?? '').toLowerCase().replace(/\.$/, ''), signed: (tags.get('h') ?? '').toLowerCase().split(':'), whole: !tags.has('l') };
}

function bodyBytes(body: string, encoding: string): Uint8Array {
  switch (encoding) {
    case '7bit': case '8bit': return bytesOf(body);
    case 'base64': {
      const b = body.replace(/\r\n/g, '');
      if (b.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b)) return refuse('MALFORMED');
      return bytesOf(atob(b));
    }
    case 'quoted-printable': {
      const b = body.replace(/=[ \t]*\r\n/g, ''), out: number[] = [];
      for (let i = 0; i < b.length; i++) {
        if (b[i] !== '=') { out.push(b.charCodeAt(i)); continue; }
        const hex = b.slice(i + 1, i + 3);
        if (!/^[0-9A-Fa-f]{2}$/.test(hex)) return refuse('MALFORMED');
        out.push(parseInt(hex, 16)); i += 2;
      }
      return Uint8Array.from(out);
    }
    default: return refuse('UNSUPPORTED');
  }
}

/** The parts between a multipart body's boundaries. */
function partsOf(body: string, boundary: string): string[] {
  const open = `--${boundary}`, close = `${open}--`, out: string[] = [];
  let part: string[] | null = null;
  for (const line of body.split('\r\n')) {
    const l = line.startsWith('--') ? line.trimEnd() : line;
    if (l === open || l === close) {
      if (part) out.push(part.join('\r\n'));
      if (l === close) return out;
      if (out.length >= MAX_PARTS) refuse('TOO_MANY_PARTS');
      part = [];
    } else part?.push(line);
  }
  return refuse('MALFORMED'); // never closed
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const BLOCK = new Set(['p', 'div', 'br', 'tr', 'li', 'td', 'th', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']), HIDDEN = new Set(['script', 'style', 'head', 'title', 'template', 'noscript']);
/** The words of an HTML part. Tags, their attributes (every link and image address), comments and scripts are dropped. */
export function wordsOf(html: string): string {
  // ASCII letters only: lowering some others changes the length, and the two strings must keep step.
  const low = html.replace(/[A-Z]/g, (c) => c.toLowerCase()), out: string[] = [];
  for (let i = 0; i < html.length;) {
    const lt = html.indexOf('<', i);
    out.push(html.slice(i, lt < 0 ? undefined : lt));
    if (lt < 0) break;
    if (low.startsWith('<!--', lt)) { const e = low.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    const gt = html.indexOf('>', lt);
    if (gt < 0) break;
    const tag = /^<\/?([a-z0-9]*)/.exec(low.slice(lt, lt + 16))![1]!;
    i = gt + 1;
    if (HIDDEN.has(tag) && low[lt + 1] !== '/') { const e = low.indexOf(`</${tag}`, i); if (e < 0) break; i = e; } else if (BLOCK.has(tag)) out.push('\n');
  }
  return out.join('').replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return Object.hasOwn(NAMED, name.toLowerCase()) ? NAMED[name.toLowerCase()]! : all;
    const n = dec ? Number(dec) : parseInt(hex!, 16);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}
const tidy = (s: string) => s.split(/\r?\n/).map((l) => l.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/ {2,}/g, ' ').trim()).filter(Boolean).join('\n');

/** The mail's sender, subject and words, or a MailRefused. */
export function readMail(raw: Uint8Array): Mail {
  if (raw.length > MAX_MAIL) refuse('TOO_LARGE');
  const s = Array.from({ length: Math.ceil(raw.length / 8192) }, (_, i) => String.fromCharCode(...raw.subarray(i * 8192, (i + 1) * 8192))).join('');
  // Mail ends its lines with CR LF. A CR or LF alone is an end of line to some readers only.
  if (s.includes('\0') || /\r(?!\n)|(?<!\r)\n/.test(s)) refuse('MALFORMED');
  const top = split(s), from = mailbox(field(top.fields, 'from') ?? refuse('MALFORMED'));
  const claims = top.fields.filter((f) => f.name === 'dkim-signature').map((f) => claim(f.value));
  if (claims.length > MAX_SIGNATURES) refuse('TOO_LARGE'); // each is a key to look up
  const date = field(top.fields, 'date'), id = field(top.fields, 'message-id');
  const plain: string[] = [], html: string[] = [];
  let parts = 0;
  const walk = (fields: Fields, body: string, depth: number): void => {
    if (depth > MAX_DEPTH) refuse('TOO_DEEP');
    if (++parts > MAX_PARTS) refuse('TOO_MANY_PARTS');
    const type = params(field(fields, 'content-type') ?? 'text/plain'), encoding = (field(fields, 'content-transfer-encoding') ?? '7bit').toLowerCase();
    const place = params(field(fields, 'content-disposition') ?? 'inline');
    if (place.value !== 'inline' || place.params.has('filename') || type.params.has('name')) refuse('ATTACHMENT');
    if (type.value.startsWith('multipart/')) {
      if (!['multipart/alternative', 'multipart/mixed', 'multipart/related'].includes(type.value) || !['7bit', '8bit'].includes(encoding)) refuse('UNSUPPORTED');
      const b = type.params.get('boundary') ?? '';
      if (!/^[0-9A-Za-z'()+_,./:=? -]{0,69}[0-9A-Za-z'()+_,./:=?-]$/.test(b)) refuse('MALFORMED');
      for (const p of partsOf(body, b)) { const x = split(p); walk(x.fields, x.body, depth + 1); }
      return;
    }
    if (type.value !== 'text/plain' && type.value !== 'text/html') refuse('ATTACHMENT');
    const text = decode(bodyBytes(body, encoding), (type.params.get('charset') ?? 'us-ascii').toLowerCase());
    (type.value === 'text/plain' ? plain : html).push(text);
  };
  walk(top.fields, top.body, 1);
  const words = tidy(plain.join('\n'));
  return { from, date: date === undefined ? null : mailDate(date), id: id === undefined ? null : messageId(id), claims, subject: tidy(decode(bytesOf(field(top.fields, 'subject') ?? ''), 'utf-8')), fields: [...new Set(top.fields.map((f) => f.name))], text: words || tidy(html.map(wordsOf).join('\n')) };
}
