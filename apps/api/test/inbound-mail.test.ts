/* The real-sender rule for forwarded receipts (IN-01 to IN-03, D05-22, ADR 0026 decision 7): real signatures made here
   with keys of our own, checked by the same code live mail will pass through. Every refusal has its test. */
import fc from 'fast-check';
import { generateKeyPairSync } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dkimSign, sealMessage } from 'mailauth';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { judgeMail, KEEP_MS, type ProvenMail, readWaiting } from '../src/application/inboundMail.ts';
import { type InboundMailPort, MailKeyError, type MailKeysPort } from '../src/application/ports.ts';
import { mailbox, MailRefused, MAX_DEPTH, MAX_MAIL, MAX_PARTS, readMail, wordsOf } from '../src/domain/mime.ts';
import { askable, SENDERS, senderVerdict } from '../src/domain/realSender.ts';
import { dnsMailKeys } from '../src/infrastructure/adapters/mail/dnsKeys.ts';
import { mailProof } from '../src/infrastructure/adapters/mail/mailProof.ts';
import { storedInbox } from '../src/infrastructure/adapters/mail/storedInbox.ts';
import { memoryInbox, memoryMailKeys, memoryStorage } from '../src/infrastructure/adapters/memory/index.ts';
import { fsStorage } from '../src/infrastructure/adapters/storage/fsStorage.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const pair = (bits = 2048) => { const k = generateKeyPairSync('rsa', { modulusLength: bits }); return { pem: k.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, txt: `v=DKIM1; k=rsa; p=${k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}` }; };
const K = { brand: pair(), evil: pair(), google: pair(), weak: pair(768) };
const records = () => new Map([
  ['s1._domainkey.zomato.com', K.brand.txt], ['s1._domainkey.mailer.zomato.com', K.brand.txt], ['weak._domainkey.zomato.com', K.weak.txt], ['test._domainkey.zomato.com', K.brand.txt.replace('k=rsa;', 'k=rsa; t=y;')],
  ['s1._domainkey.evil.example', K.evil.txt], ['s1._domainkey.notzomato.com', K.evil.txt], ['arc._domainkey.google.com', K.google.txt], ['arc._domainkey.evil.example', K.evil.txt],
]);
const crlf = (s: string) => s.replace(/\r?\n/g, '\r\n');
const mail = (o: { from?: string; subject?: string; type?: string; body?: string; head?: string } = {}) => crlf(`${o.head ?? ''}From: ${o.from ?? 'Zomato <noreply@zomato.com>'}
To: someone@gmail.com
Subject: ${o.subject ?? 'Your order from Meghana Foods'}
Date: Sat, 19 Dec 2026 09:00:00 +0000
Message-ID: <a1@zomato.com>
MIME-Version: 1.0
Content-Type: ${o.type ?? 'text/plain; charset=utf-8'}

${o.body ?? 'Paneer Biryani x 1\nTotal paid: Rs 320'}
`);
interface Sign { domain?: string; selector?: string; key?: string; headers?: string[]; expires?: Date; at?: Date; limit?: number; algorithm?: string }
const sign = async (raw: string, { domain = 'zomato.com', selector = 's1', key = K.brand.pem, headers, expires, at = new Date('2026-12-19T09:00:00Z'), limit, algorithm }: Sign = {}) => {
  const r = await dkimSign(raw, { signTime: at, ...(algorithm ? { algorithm } : {}), ...(expires ? { expires } : {}), ...(headers ? { headerList: headers } : {}),
    signatureData: [{ signingDomain: domain, selector, privateKey: key, ...(limit === undefined ? {} : { maxBodyLength: limit }) }] } as never);
  expect(r.errors).toEqual([]);
  return r.signatures + raw;
};
const seal = async (raw: string, results: string, { domain = 'google.com', key = K.google.pem, i = 1, cv = 'none' } = {}) =>
  (await sealMessage(raw, { signingDomain: domain, selector: 'arc', privateKey: key, authResults: results, cv, i, signTime: NOW } as never)).toString('latin1') + raw;
const judge = (raw: string | Uint8Array, keys: MailKeysPort = memoryMailKeys(records()), at = NOW) => judgeMail(typeof raw === 'string' ? Buffer.from(raw) : raw, mailProof(keys), at);
const reason = async (raw: string | Uint8Array, keys?: MailKeysPort, at?: Date) => { const v = await judge(raw, keys, at); return v.ok ? `ACCEPTED ${v.mail.by}` : v.reason; };

describe('who sent it (IN-01): the sender\'s own signature', () => {
  it('accepts a listed sender\'s mail, signed by its domain or a name under it, and returns its words', async () => {
    expect(await judge(await sign(mail()))).toEqual({ ok: true, mail: { sender: 'zomato.com', by: 'DKIM', subject: 'Your order from Meghana Foods', text: 'Paneer Biryani x 1\nTotal paid: Rs 320' } });
    expect(await reason(await sign(mail({ from: 'orders@mailer.zomato.com' })))).toBe('ACCEPTED DKIM');
    expect(await reason(await sign(mail(), { domain: 'mailer.zomato.com' }))).toBe('ACCEPTED DKIM');
  });
  it('refuses a spoofed zomato.com mail signed by another domain, and never asks that domain for a key', async () => {
    const keys = memoryMailKeys(records());
    expect(await reason(await sign(mail(), { domain: 'evil.example', key: K.evil.pem }), keys)).toBe('UNALIGNED');
    expect(await reason(await sign(mail(), { domain: 'notzomato.com', key: K.evil.pem }), keys)).toBe('UNALIGNED');
    expect(keys.asked).toEqual([]);
  });
  it('refuses a mail that claims zomato.com\'s signature but was signed with another key', async () => {
    expect(await reason(await sign(mail(), { key: K.evil.pem }))).toBe('UNSIGNED');
  });
  it('refuses SPF alone, and an Authentication-Results line the mail brought with it', async () => {
    expect(await reason(mail({ head: 'Received-SPF: pass (zomato.com) client-ip=1.2.3.4\nReturn-Path: <noreply@zomato.com>\n' }))).toBe('UNSIGNED');
    expect(await reason(mail({ head: 'Authentication-Results: mx.google.com; dkim=pass header.d=zomato.com; spf=pass; dmarc=pass header.from=zomato.com\n' }))).toBe('UNSIGNED');
  });
  it('refuses a sender that is not listed, before any key is asked for', async () => {
    const keys = memoryMailKeys(records());
    for (const from of ['a@evil.example', 'a@notzomato.com', 'a@zomato.com.evil.example', 'a@zomato.co']) expect(await reason(await sign(mail({ from }), { domain: 'evil.example', key: K.evil.pem }), keys)).toBe('NOT_LISTED');
    expect(keys.asked).toEqual([]);
  });
  it('refuses a forward made by hand: it comes from the person, and nothing proves the original', async () => {
    for (const subject of ['Fwd: Your order', 'FW: Your order', 'fwd : Your order']) expect(await reason(mail({ from: 'me@gmail.com', subject, body: '---------- Forwarded message ---------\nFrom: Zomato <noreply@zomato.com>\n\nPaneer' }))).toBe('MANUAL_FORWARD');
  });
  it('refuses a mail changed after it was signed', async () => {
    const s = await sign(mail());
    for (const [a, b] of [['Rs 320', 'Rs 990'], ['Meghana Foods', 'Other Foods'], ['noreply@', 'offers@']] as const) expect(await reason(s.replace(a, b))).toBe('UNSIGNED');
  });
  it('refuses a signature that leaves room: part of the body, or not the sender, subject or type', async () => {
    const raw = mail(), all = ['from', 'subject', 'mime-version', 'content-type'];
    expect(await reason(await sign(raw, { headers: all }))).toBe('ACCEPTED DKIM');
    for (const left of ['subject', 'mime-version', 'content-type']) expect([left, await reason(await sign(raw, { headers: all.filter((h) => h !== left) }))]).toEqual([left, 'PARTLY_SIGNED']);
    expect(await reason((await sign(raw, { limit: 10 })) + 'And pay here: evil.example\r\n')).toBe('PARTLY_SIGNED');
  });
  it('refuses an expired signature, SHA-1, a key of 768 bits, a key marked as a test, and a key that is gone', async () => {
    expect(await reason(await sign(mail(), { expires: new Date('2026-12-19T09:30:00Z') }))).toBe('UNSIGNED');
    expect(await reason(await sign(mail(), { expires: new Date('2026-12-19T11:30:00Z') }))).toBe('ACCEPTED DKIM');
    expect(await reason(await sign(mail(), { algorithm: 'rsa-sha1' }))).toBe('UNSIGNED');
    expect(await reason(await sign(mail(), { selector: 'weak', key: K.weak.pem }))).toBe('UNSIGNED');
    expect(await reason(await sign(mail(), { selector: 'test' }))).toBe('UNSIGNED');
    expect(await reason(await sign(mail(), { selector: 'gone' }))).toBe('UNSIGNED');
  });
  it('waits, and does not refuse, when the key cannot be had just now', async () => {
    expect(await reason(await sign(mail()), memoryMailKeys(records(), new Set(['s1._domainkey.zomato.com'])))).toBe('TRY_AGAIN');
  });
});

describe('who forwarded it (IN-02): an ARC seal', () => {
  const SAW = 'mx.google.com; dkim=pass header.i=@zomato.com header.s=s1 header.b=abc; spf=pass smtp.mailfrom=x@zomato.com; dmarc=pass header.from=zomato.com';
  it('accepts a mail whose own signature broke on the way when Gmail sealed that it saw one', async () => {
    expect(await reason(await seal(mail(), SAW))).toBe('ACCEPTED ARC');
    expect(await reason(await seal(mail(), 'mx.google.com; dkim=pass header.d=mailer.zomato.com'))).toBe('ACCEPTED ARC');
  });
  it('refuses a chain sealed by anyone else, alone or before Gmail, and asks no one for that key', async () => {
    const keys = memoryMailKeys(records()), evil = { domain: 'evil.example', key: K.evil.pem };
    expect(await reason(await seal(mail(), SAW, evil), keys)).toBe('UNTRUSTED_SEALER');
    const first = await seal(mail(), SAW, evil);
    expect(await reason(await seal(first, SAW, { i: 2, cv: 'pass' }), keys)).toBe('UNTRUSTED_SEALER');
    expect(keys.asked.filter((x) => x.includes('evil'))).toEqual([]);
  });
  it('refuses a seal that did not see the sender\'s signature', async () => {
    for (const saw of ['mx.google.com; spf=pass smtp.mailfrom=x@zomato.com', 'mx.google.com; dkim=fail header.i=@zomato.com', 'mx.google.com; dkim=pass header.i=@evil.example', 'mx.google.com; dkim=fail (dkim=pass header.d=zomato.com) header.i=@evil.example',
      'mx.google.com; dmarc=pass header.from=zomato.com', 'mx.evil.example; dkim=pass header.i=@zomato.com']) expect([saw, await reason(await seal(mail(), saw))]).toEqual([saw, 'UNSIGNED']);
  });
  it('refuses a mail changed after the seal, and a seal in Gmail\'s name with another key', async () => {
    expect(await reason((await seal(mail(), SAW)).replace('Rs 320', 'Rs 990'))).toBe('UNSIGNED');
    expect(await reason(await seal(mail(), SAW, { key: K.evil.pem }))).toBe('UNSIGNED');
  });
  const proof = { dkim: [], claimed: [], sealedBy: ['google.com'], unsure: false, arc: { sealers: ['google.com'], message: { domain: 'google.com', signed: ['from'], whole: true }, server: 'mx.google.com', passed: ['zomato.com'] } };
  const from = { from: { domain: 'zomato.com' }, subject: '', fields: ['from'] };
  it('needs the seal, the message signature and the results to be one forwarder\'s, and the whole mail covered', () => {
    expect(senderVerdict(from, proof).ok).toBe(true);
    for (const arc of [{ message: { ...proof.arc.message, domain: 'microsoft.com' } }, { server: 'mx.microsoft.com' }, { message: { ...proof.arc.message, whole: false } }, { message: { ...proof.arc.message, signed: ['to'] } }, { sealers: [] }, { sealers: ['evil.example', 'google.com'] }, { sealers: ['constructor'], server: 'x' }])
      expect(senderVerdict(from, { ...proof, arc: { ...proof.arc, ...arc } }).ok).toBe(false);
  });
});

describe('how it is read (IN-03)', () => {
  const read = (s: string | Uint8Array) => { try { return readMail(typeof s === 'string' ? Buffer.from(s) : s).text; } catch (e) { if (e instanceof MailRefused) return e.reason; throw e; } };
  const multi = (kind: string, ...parts: string[]) => mail({ type: `multipart/${kind}; boundary="b1"`, body: `${parts.map((p) => `--b1\n${p}`).join('\n')}\n--b1--` });
  const nest = (n: number): string => (n === 0 ? 'Content-Type: text/plain\n\ndeep' : `Content-Type: multipart/mixed; boundary=n${n}\n\n--n${n}\n${nest(n - 1)}\n--n${n}--`);
  it('prefers the text part, and reduces HTML to its words: no tag, link, script, style or comment', () => {
    expect(read(multi('alternative', 'Content-Type: text/plain\n\nplain words', 'Content-Type: text/html\n\n<b>html words</b>'))).toBe('plain words');
    expect(read(multi('alternative', 'Content-Type: text/html; charset=utf-8\n\n<head><title>t</title></head><style>a{}</style><SCRIPT>steal()</SCRIPT><!-- hidden --><p>Biryani &amp; raita</p><img src="https://evil.example/pixel?id=1"><a href="https://evil.example">&#8377;320</a>'))).toBe('Biryani & raita\n₹320');
    expect(wordsOf('İ<script>x</script>ok')).toBe('İok');
    for (const open of ['a<script>x', 'a<!-- x', 'a<b x']) expect(wordsOf(open)).toBe('a');
  });
  it('fetches nothing, whatever the mail points at', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no'));
    expect(await reason(await sign(mail({ type: 'text/html', body: '<img src="https://evil.example/p.png"><link rel=stylesheet href="https://evil.example/a.css">Paneer' })))).toBe('ACCEPTED DKIM');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it('refuses a mail over 1 MB, and headers or parts past their limits', () => {
    const at = (n: number) => { const m = mail({ body: '~' }); return m.replace('~', 'x'.repeat(n - m.length + 1)); };
    expect([at(MAX_MAIL).length, read(at(MAX_MAIL)).length > 1e6, read(at(MAX_MAIL + 1))]).toEqual([MAX_MAIL, true, 'TOO_LARGE']);
    expect(read(mail({ head: `X-A: ${'a'.repeat(65_536)}\n` }))).toBe('TOO_LARGE');
    expect(read(mail({ head: 'X-A: b\n'.repeat(200) }))).toBe('TOO_LARGE');
    const at2 = (n: number) => read(crlf(`From: a@zomato.com\n${nest(n)}`));
    expect([at2(MAX_DEPTH - 1), at2(MAX_DEPTH), at2(1000)]).toEqual(['deep', 'TOO_DEEP', 'TOO_DEEP']);
    const many = (n: number) => read(multi('mixed', ...Array.from({ length: n }, () => 'Content-Type: text/plain\n\nx')));
    expect([many(MAX_PARTS - 1).length, many(MAX_PARTS), many(MAX_PARTS + 5)]).toEqual([37, 'TOO_MANY_PARTS', 'TOO_MANY_PARTS']);
  });
  it('refuses attachments, by type, by name or by place, and a mail inside the mail', () => {
    const ok = 'Content-Type: text/plain\n\nhi';
    for (const p of ['Content-Type: application/pdf\n\nx', 'Content-Type: image/png\n\nx', 'Content-Type: message/rfc822\n\nFrom: a@zomato.com\n\nx', 'Content-Type: text/html; name="a.html"\n\nx', 'Content-Type: text/plain\nContent-Disposition: attachment\n\nx', 'Content-Type: text/plain\nContent-Disposition: inline; filename=a.txt\n\nx', 'Content-Type: text/calendar\n\nx'])
      expect([p, read(multi('mixed', ok, p))]).toEqual([p, 'ATTACHMENT']);
  });
  it('refuses what two readers could read two ways', () => {
    const bad = [
      mail({ head: 'From: a@evil.example\n' }), mail({ head: 'Content-Type: text/html\n' }), mail({ head: 'Subject: x\n' }), mail().replace('\r\nTo:', '\nTo:'), mail({ body: 'a\0b' }), mail({ head: ' starts folded\n' }), mail({ head: 'no colon here\n' }),
      mail().replace(/From: .*\r\n/, ''), mail({ type: 'multipart/mixed', body: 'x' }), mail({ type: 'multipart/mixed; boundary=b1', body: '--b1\n\nnever closed' }), mail({ type: 'multipart/mixed; boundary=b1; boundary=b2', body: '--b1\n\nx\n--b1--' }),
      mail({ type: 'text/plain; charset*0=utf; charset*1=-8' }), mail({ body: 'x' }).replace('charset=utf-8', 'charset=utf-8\r\nContent-Transfer-Encoding: base64').replace('\r\n\r\nx', '\r\n\r\n%%%%'),
      mail().replace('MIME-Version', 'Content-Transfer-Encoding: quoted-printable\r\nMIME-Version').replace('Paneer', '=ZZ'),
    ];
    for (const m of bad) expect([m.slice(0, 200), read(m)]).toEqual([m.slice(0, 200), 'MALFORMED']);
    expect(read(Buffer.concat([Buffer.from(mail()), Buffer.from([0xff, 0xfe])]))).toBe('MALFORMED');
    for (const m of [mail({ type: 'multipart/encrypted; boundary=b1', body: 'x' }), mail({ type: 'text/plain; charset=utf-7' }), mail({ type: 'text/plain; charset=constructor' }), mail({ head: 'Content-Transfer-Encoding: x-uuencode\n' })]) expect(read(m)).toBe('UNSUPPORTED');
  });
  it('reads base64, quoted-printable and Latin-1', () => {
    const enc = (e: string, b: string, cs = 'utf-8') => read(mail({ head: `Content-Transfer-Encoding: ${e}\n`, type: `text/plain; charset=${cs}`, body: b }).replace(/\r\n$/, ''));
    expect([enc('base64', Buffer.from('₹320 पनीर').toString('base64')), enc('Quoted-Printable', '=E2=82=B93=\n20'), enc('quoted-printable', 'caf=E9', 'ISO-8859-1')]).toEqual(['₹320 पनीर', '₹320', 'café']);
  });
  it('takes one address from a From field, and refuses two, or an address dressed as a name', () => {
    expect(['Zomato <a@zomato.com>', '"Zomato, India" <a@Zomato.com>', '<a@zomato.com>', 'a@zomato.com', '=?UTF-8?B?Wm9tYXRv?= <a@zomato.com>'].map((x) => mailbox(x).domain)).toEqual(Array(5).fill('zomato.com'));
    for (const x of ['a@zomato.com, b@evil.example', 'a@zomato.com <b@evil.example>', '<a@zomato.com> <b@evil.example>', '"a@zomato.com" <b@evil.example', 'Zomato', 'a@b@zomato.com', '"x" y" <a@zomato.com>', 'a@zomato.com (evil)', 'a@zomato', 'a@-zomato.com', 'a@zomato.com.', 'a@zomаto.com', 'G: a@zomato.com;']) expect(() => mailbox(x), x).toThrow(MailRefused);
  });
  it('whatever the bytes, it answers with words or a refusal, in time that grows with the size', () => {
    const any = fc.oneof(fc.uint8Array({ maxLength: 400 }), fc.array(fc.constantFrom('From: a@zomato.com', '\r\n', '\r\n\r\n', '--b', '--b--', 'Content-Type: multipart/mixed; boundary=b', 'Content-Type: text/html', '<script', '<!--', '>', '=', ';', '"', '&#', ' ', '\n', 'a'), { maxLength: 60 }).map((x) => Buffer.from(x.join(''))));
    fc.assert(fc.property(any, (b) => { try { return typeof readMail(b).text === 'string'; } catch (e) { return e instanceof MailRefused; } }), { numRuns: 2000 });
    for (const unit of ['<script>', '<!--', '<', '&#', '=\r\n', '--b1\r\n', ' ', '"', 'a;']) {
      const t = performance.now(); read(mail({ type: 'multipart/mixed; boundary=b1', body: `--b1\nContent-Type: text/html\n\n${unit.repeat(Math.floor(900_000 / unit.length))}\n--b1--` }));
      expect([unit, performance.now() - t < 1000]).toEqual([unit, true]);
    }
  });
  it('no mail from a domain outside the list is ever accepted, whatever its proof says', () => {
    const dom = fc.constantFrom('zomato.com', 'a.zomato.com', 'evil.example', 'xzomato.com', 'google.com', 'com', '');
    const sig = fc.record({ domain: dom, signed: fc.constant(['from']), whole: fc.boolean() });
    fc.assert(fc.property(dom, fc.array(sig, { maxLength: 3 }), (d, dkim) => {
      const v = senderVerdict({ from: { domain: d }, subject: '', fields: ['from'] }, { dkim, claimed: [], sealedBy: [], unsure: false, arc: null });
      return v.ok === (['zomato.com', 'a.zomato.com'].includes(d) && dkim.some((x) => x.whole && ['zomato.com', 'a.zomato.com'].includes(x.domain)));
    }), { numRuns: 1000 });
  });
  it('each listed sender is a whole registered domain, never a shared suffix', () => {
    for (const s of SENDERS) expect(s).toMatch(/^[a-z0-9-]{4,}\.(?:com|in)$/);
    expect(['com', 'evil.example', 'xgoogle.com', 'mail.google.com', 'constructor'].filter(askable)).toEqual([]);
  });
});

describe('the ports: the real ones and the fakes keep one contract', () => {
  const dir = mkdtempSync(join(tmpdir(), 'echo-inbox-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // A DNS server on this machine that knows one name; `slow` never answers.
  const dns = createSocket('udp4');
  dns.on('message', (q, who) => {
    let i = 12; const labels: string[] = [];
    while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]!).toString()); i += q[i]! + 1; }
    const name = labels.join('.'), question = q.subarray(12, i + 5);
    if (name.startsWith('slow')) return;
    const txt = name === 'known.zomato.com' ? Buffer.from('v=DKIM1; p=abc') : null;
    const head = Buffer.from([q[0]!, q[1]!, 0x81, txt ? 0x80 : 0x83, 0, 1, 0, txt ? 1 : 0, 0, 0, 0, 0]);
    dns.send(Buffer.concat([head, question, ...(txt ? [Buffer.from([0xc0, 12, 0, 16, 0, 1, 0, 0, 0, 60, 0, txt.length + 1, txt.length]), txt] : [])]), who.port, who.address);
  });
  const bound = new Promise<number>((r) => { dns.bind(0, '127.0.0.1', () => r(dns.address().port)); });
  afterAll(() => { dns.close(); });
  it.each([['memory', async () => memoryMailKeys(new Map([['known.zomato.com', 'v=DKIM1; p=abc']]), new Set(['slow.zomato.com']))], ['dns', async () => dnsMailKeys([`127.0.0.1:${await bound}`])]] as [string, () => Promise<MailKeysPort>][])('mail keys: %s', async (_n, make) => {
    const keys = await make(), miss = (n: string) => keys.txt(n).then(() => 'found', (e: unknown) => (e instanceof MailKeyError ? e.missing : 'wrong error'));
    expect((await keys.txt('known.zomato.com')).map((r) => r.join(''))).toEqual(['v=DKIM1; p=abc']);
    expect(await miss('unknown.zomato.com')).toBe(true);
    expect(await miss('slow.zomato.com')).toBe(false);
    // A name DNS cannot hold never will be there: were it a passing fault, anyone could make a mail wait a day.
    for (const n of [`${'a'.repeat(64)}.zomato.com`, 'a..zomato.com']) expect(await miss(n)).toBe(true);
  }, 20_000);
  it.each([['memory', () => memoryInbox()], ['object storage', () => storedInbox(memoryStorage())], ['files', () => storedInbox(fsStorage(join(dir, 'a')))]] as [string, () => InboundMailPort][])('inbox: %s', async (_n, make) => {
    const box = make(), b = (s: string) => Buffer.from(s);
    await box.deliver(b('second'), new Date(2000)); await box.deliver(b('first'), new Date(1000)); await box.deliver(b('third'), new Date(3000));
    const w = await box.waiting();
    expect(w.map((x) => x.at.getTime())).toEqual([1000, 2000, 3000]);
    expect(Buffer.from((await box.read(w[0]!.id))!).toString()).toBe('first');
    await box.discard(w[0]!.id); await box.discard(w[0]!.id);
    expect([await box.read(w[0]!.id), (await box.waiting()).length]).toEqual([null, 2]);
    await expect(box.deliver(new Uint8Array(MAX_MAIL + 1), NOW)).rejects.toThrow('mail too large');
    expect((await box.waiting()).length).toBe(2);
  });
  it('a stored mail is named only by the inbox: no other object can be read or deleted through it', async () => {
    const s = memoryStorage(); await s.put('exports/1.json', Buffer.from('x'), 'application/json');
    for (const id of ['exports/1.json', 'inbound/../exports/1.json']) { await expect(storedInbox(s).read(id)).rejects.toThrow('bad mail id'); await expect(storedInbox(s).discard(id)).rejects.toThrow('bad mail id'); }
  });
});

describe('reading what waits', () => {
  const at = (ms: number) => () => new Date(NOW.getTime() + ms);
  it('accepts or refuses each mail once and deletes it at once, whatever the verdict', async () => {
    const box = memoryInbox(), got: ProvenMail[] = [];
    for (const m of [await sign(mail()), await sign(mail(), { domain: 'evil.example', key: K.evil.pem }), 'rubbish']) await box.deliver(Buffer.from(m), NOW);
    expect(await readWaiting(box, mailProof(memoryMailKeys(records())), async (m) => { got.push(m); }, at(0))).toEqual({ ACCEPTED: 1, UNALIGNED: 1, MALFORMED: 1 });
    expect([got.map((m) => m.sender), await box.waiting()]).toEqual([['zomato.com'], []]);
  });
  it('mail that waits holds up no other: a run goes on past it, to as many as it may settle', async () => {
    const box = memoryInbox(), keys = mailProof(memoryMailKeys(records(), new Set(['slow._domainkey.zomato.com']))), got: ProvenMail[] = [];
    const slow = Buffer.from(await sign(mail(), { selector: 'slow' })), good = Buffer.from(await sign(mail()));
    for (let i = 0; i < 3; i++) await box.deliver(slow, new Date(NOW.getTime() - 1000));
    for (let i = 0; i < 3; i++) await box.deliver(good, NOW);
    expect(await readWaiting(box, keys, async (m) => { got.push(m); }, at(0), 2)).toEqual({ WAITING: 3, ACCEPTED: 2 });
    expect(got.length).toBe(2);
  });
  it('a mail that cannot be deleted is given again under the same id, so the reader can tell, and stops no other', async () => {
    const box = memoryInbox(), ids: string[] = [], keys = mailProof(memoryMailKeys(records())), good = Buffer.from(await sign(mail()));
    await box.deliver(good, NOW); await box.deliver(good, NOW);
    const first = (await box.waiting())[0]!.id, stuck = { ...box, discard: async (id: string) => { if (id === first) throw new Error('storage down'); await box.discard(id); } };
    expect(await readWaiting(stuck, keys, async (_m, id) => { ids.push(id); }, at(0))).toEqual({ WAITING: 1, ACCEPTED: 1 });
    expect(await readWaiting(box, keys, async (_m, id) => { ids.push(id); }, at(1))).toEqual({ ACCEPTED: 1 });
    expect([ids.length, ids[2], new Set(ids).size]).toEqual([3, first, 2]);
  });
  it('keeps a mail whose key cannot be had, or whose reader failed, for a day and no longer', async () => {
    const box = memoryInbox(), down = mailProof(memoryMailKeys(records(), new Set(['s1._domainkey.zomato.com']))), up = mailProof(memoryMailKeys(records()));
    await box.deliver(Buffer.from(await sign(mail())), NOW);
    expect(await readWaiting(box, down, async () => undefined, at(0))).toEqual({ WAITING: 1 });
    expect(await readWaiting(box, up, async () => { throw new Error('no'); }, at(KEEP_MS - 1))).toEqual({ WAITING: 1 });
    expect((await box.waiting()).length).toBe(1);
    expect(await readWaiting(box, down, async () => undefined, at(KEEP_MS))).toEqual({ EXPIRED: 1 });
    expect(await box.waiting()).toEqual([]);
  });
});
