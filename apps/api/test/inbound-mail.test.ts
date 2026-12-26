/* The real-sender rule for forwarded receipts (IN-01 to IN-03, D05-22, ADR 0026 decision 7): real signatures made here
   with keys of our own, checked by the same code live mail will pass through. Every refusal has its test. */
import fc from 'fast-check';
import { generateKeyPairSync } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dkimSign, sealMessage } from 'mailauth';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { judgeMail, nextTry, type ProvenMail, type Reading, readWaiting } from '../src/application/inboundMail.ts';
import { type InboundMailPort, MailKeyError, type MailKeysPort } from '../src/application/ports.ts';
import { mailbox, mailDate, MailRefused, readMail, wordsOf } from '../src/domain/mime.ts';
import { askable, looksForwarded, SENDERS, senderVerdict } from '../src/domain/realSender.ts';
import { dnsMailKeys } from '../src/infrastructure/adapters/mail/dnsKeys.ts';
import { mailProof } from '../src/infrastructure/adapters/mail/mailProof.ts';
import { sharedMailKeys } from '../src/infrastructure/adapters/mail/sharedKeys.ts';
import { storedInbox } from '../src/infrastructure/adapters/mail/storedInbox.ts';
import { memoryInbox, memoryMailKeys, memoryStorage } from '../src/infrastructure/adapters/memory/index.ts';
import { fsStorage } from '../src/infrastructure/adapters/storage/fsStorage.ts';

// Limits are written here as plain numbers, never imported: a test that reads the number it checks moves with it (R-M2).
const HOUR = 3_600_000, DAY = 24 * HOUR, MIB = 1_048_576;
const NOW = new Date('2026-12-19T10:00:00Z');
const pair = (bits = 2048) => { const k = generateKeyPairSync('rsa', { modulusLength: bits }); return { pem: k.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, txt: `v=DKIM1; k=rsa; p=${k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}` }; };
const K = { brand: pair(), other: pair(), evil: pair(), google: pair(), ms: pair(), weak: pair(768) };
const records = () => new Map([
  ['s1._domainkey.zomato.com', K.brand.txt], ['s1._domainkey.mailer.zomato.com', K.brand.txt], ['weak._domainkey.zomato.com', K.weak.txt], ['test._domainkey.zomato.com', K.brand.txt.replace('k=rsa;', 'k=rsa; t=y;')],
  ['s1._domainkey.swiggy.in', K.other.txt], ['s1._domainkey.evil.example', K.evil.txt], ['s1._domainkey.notzomato.com', K.evil.txt], ['arc._domainkey.google.com', K.google.txt], ['arc._domainkey.microsoft.com', K.ms.txt], ['test._domainkey.google.com', K.google.txt.replace('k=rsa;', 'k=rsa; t=y;')], ['arc._domainkey.evil.example', K.evil.txt],
]);
const crlf = (s: string) => s.replace(/\r?\n/g, '\r\n');
const mail = (o: { from?: string; subject?: string; type?: string; body?: string; head?: string; date?: string; id?: string } = {}) => crlf(`${o.head ?? ''}From: ${o.from ?? 'Zomato <noreply@zomato.com>'}
To: someone@gmail.com
Subject: ${o.subject ?? 'Your order from Meghana Foods'}
Date: ${o.date ?? 'Sat, 19 Dec 2026 09:00:00 +0000'}
Message-ID: ${o.id ?? '<a1@zomato.com>'}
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
const seal = async (raw: string, results: string, { domain = 'google.com', key = K.google.pem, i = 1, cv = 'none', selector = 'arc', headers = undefined as string[] | undefined, at = NOW } = {}) =>
  (await sealMessage(raw, { signingDomain: domain, selector, privateKey: key, authResults: results, cv, i, signTime: at, ...(headers ? { headerList: headers } : {}) } as never)).toString('latin1') + raw;
const judge = (raw: string | Uint8Array, keys: MailKeysPort = memoryMailKeys(records()), at = NOW) => judgeMail(typeof raw === 'string' ? Buffer.from(raw) : raw, mailProof(keys), at);
const reason = async (raw: string | Uint8Array, keys?: MailKeysPort, at?: Date) => { const v = await judge(raw, keys, at); return v.ok ? `ACCEPTED ${v.mail.by}` : v.reason; };

describe('who sent it (IN-01): the sender\'s own signature', () => {
  it('accepts a listed sender\'s mail, signed by its domain or a name under it, and returns its words', async () => {
    expect(await judge(await sign(mail()))).toEqual({ ok: true, mail: { key: 'zomato.com <a1@zomato.com>', sender: 'zomato.com', by: 'DKIM', subject: 'Your order from Meghana Foods', text: 'Paneer Biryani x 1\nTotal paid: Rs 320' } });
    expect(await reason(await sign(mail({ from: 'orders@mailer.zomato.com' })))).toBe('ACCEPTED DKIM');
    expect(await reason(await sign(mail(), { domain: 'mailer.zomato.com' }))).toBe('ACCEPTED DKIM');
  });
  it('refuses a spoofed zomato.com mail signed by another domain, and never asks that domain for a key', async () => {
    const keys = memoryMailKeys(records());
    expect(await reason(await sign(mail(), { domain: 'evil.example', key: K.evil.pem }), keys)).toBe('UNALIGNED');
    expect(await reason(await sign(mail(), { domain: 'notzomato.com', key: K.evil.pem }), keys)).toBe('UNALIGNED');
    expect(keys.asked).toEqual([]);
  });
  it('refuses one listed sender\'s mail signed by another listed sender, both ways: a brand vouches for itself only (final review 2, N1)', async () => {
    const zomato = { from: 'Zomato <a@zomato.com>', by: { domain: 'zomato.com', key: K.brand.pem } }, swiggy = { from: 'Swiggy <a@swiggy.in>', by: { domain: 'swiggy.in', key: K.other.pem } };
    for (const [mine, theirs] of [[zomato, swiggy], [swiggy, zomato]] as const) {
      const raw = mail({ from: mine.from });
      expect([mine.from, await reason(await sign(raw, mine.by))]).toEqual([mine.from, 'ACCEPTED DKIM']); // the key and the signature are good
      expect([mine.from, await reason(await sign(raw, theirs.by))]).toEqual([mine.from, 'UNALIGNED']);
    }
  });
  it('credits a mail to its listed brand, never to the name that sent or signed it, and gives one receipt one key whichever of its signatures is left (final review 3, R3-1)', async () => {
    const from = 'Zomato <orders@mailer.zomato.com>', raw = mail({ from }), just = async (domain: string) => (await sign(raw, { domain })).slice(0, -raw.length);
    const brand = await just('zomato.com'), sub = await just('mailer.zomato.com');
    const whole = { ok: true, mail: { key: 'zomato.com <a1@zomato.com>', sender: 'zomato.com', by: 'DKIM', subject: 'Your order from Meghana Foods', text: 'Paneer Biryani x 1\nTotal paid: Rs 320' } };
    for (const [name, signatures] of [['both', brand + sub], ['swapped', sub + brand], ['the brand\'s alone', brand], ['the subdomain\'s alone', sub]] as const) expect([name, await judge(signatures + raw)]).toEqual([name, whole]);
    // One good signature is enough, though another key cannot be had just now.
    expect(await reason((await sign(raw, { selector: 'gone' })).slice(0, -raw.length) + sub + raw, memoryMailKeys(records(), new Set(['gone._domainkey.zomato.com'])))).toBe('ACCEPTED DKIM');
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
    // Not even for the listed domain its signature names.
    expect(await reason(await sign(mail({ from: 'a@evil.example' })), keys)).toBe('NOT_LISTED');
    for (const from of ['a@evil.example', 'a@notzomato.com', 'a@zomato.com.evil.example', 'a@zomato.co']) expect(await reason(await sign(mail({ from }), { domain: 'evil.example', key: K.evil.pem }), keys)).toBe('NOT_LISTED');
    expect(keys.asked).toEqual([]);
  });
  it('refuses a forward made by hand: it comes from the person, and nothing proves the original', async () => {
    for (const subject of ['Fwd: Your order', 'FW: Your order', 'fwd : Your order', 'WG: x', 'TR: x', 'RV: x', 'ENC: x']) expect(await reason(mail({ from: 'me@gmail.com', subject, body: '---------- Forwarded message ---------\nFrom: Zomato <noreply@zomato.com>\n\nPaneer' }))).toBe('MANUAL_FORWARD');
    expect(await reason(mail({ from: 'me@gmail.com', subject: 'Order Fwd: x' }))).toBe('NOT_LISTED'); // only at the start
    expect(looksForwarded('  Fwd: x')).toBe(true);
  });
  it('refuses a mail changed after it was signed', async () => {
    const s = await sign(mail());
    for (const [a, b] of [['Rs 320', 'Rs 990'], ['Meghana Foods', 'Other Foods'], ['noreply@', 'offers@']] as const) expect(await reason(s.replace(a, b))).toBe('UNSIGNED');
  });
  it('refuses a signature that leaves room: part of the body, or not the sender, subject or type', async () => {
    const raw = mail({ head: 'Content-Transfer-Encoding: 7bit\n' }), all = ['from', 'subject', 'date', 'message-id', 'mime-version', 'content-type', 'content-transfer-encoding'];
    expect(await reason(await sign(raw, { headers: all }))).toBe('ACCEPTED DKIM');
    for (const left of all.slice(1)) expect([left, await reason(await sign(raw, { headers: all.filter((h) => h !== left) }))]).toEqual([left, 'PARTLY_SIGNED']);
    expect(await reason((await sign(raw, { limit: 10 })) + 'And pay here: evil.example\r\n')).toBe('PARTLY_SIGNED');
  });
  it('refuses a mail an unsigned field was taken out of: what it must have, it must have signed (S7-L1)', async () => {
    for (const gone of ['Subject', 'Date', 'Message-ID', 'Content-Type']) {
      const raw = mail({ type: 'text/html', body: '<b>hi</b>' }), signed = await sign(raw, { headers: ['from', 'subject', 'date', 'message-id', 'mime-version', 'content-type'].filter((h) => h !== gone.toLowerCase()) });
      expect([gone, await reason(signed.replace(new RegExp(`\\r\\n${gone}: .*(?=\\r\\n)`), ''))]).toEqual([gone, 'PARTLY_SIGNED']);
    }
  });
  it('refuses an old mail and one from the future, and gives every copy of one mail the same key (S7-M3)', async () => {
    const sent = Date.parse('2026-12-19T09:00:00Z'), old = await sign(mail()), keys = memoryMailKeys(records());
    expect(await reason(old, keys, new Date(sent + 3 * DAY))).toBe('ACCEPTED DKIM');
    expect(await reason(old, keys, new Date(sent - HOUR))).toBe('ACCEPTED DKIM'); // clocks differ a little
    keys.asked.length = 0;
    for (const at of [sent + 3 * DAY + 1000, sent + 4 * DAY, sent + 1800 * DAY, sent - HOUR - 1000]) expect(await reason(old, keys, new Date(at))).toBe('STALE');
    expect(keys.asked).toEqual([]); // and no key was asked for
    const key = async (raw: string) => { const v = await judge(raw); return v.ok ? v.mail.key : v.reason; };
    expect([await key(old), await key(await sign(mail())), await key(await sign(mail({ id: '<a2@zomato.com>' })))]).toEqual(['zomato.com <a1@zomato.com>', 'zomato.com <a1@zomato.com>', 'zomato.com <a2@zomato.com>']);
  });
  it('checks ten signatures at most, and refuses a mail with more before any key is asked for', async () => {
    const keys = memoryMailKeys(records()), one = (await sign(mail(), { selector: 'gone' })).slice(0, -mail().length);
    expect(await reason(one.repeat(9) + await sign(mail()), keys)).toBe('ACCEPTED DKIM');
    keys.asked.length = 0;
    expect([await reason(one.repeat(10) + await sign(mail()), keys), keys.asked]).toEqual(['TOO_LARGE', []]);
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

describe('who forwarded it (IN-02): a seal proves nothing about the content (final review, F1)', () => {
  const SAW = 'mx.google.com; dkim=pass header.i=@zomato.com header.s=s1 header.b=abc; spf=pass smtp.mailfrom=x@zomato.com; dmarc=pass header.from=zomato.com';
  const MS = { domain: 'microsoft.com', key: K.ms.pem };
  it('refuses a receipt whose body a forwarder changed, even when Gmail or Microsoft seals that the sender\'s signature held (F1)', async () => {
    const keys = memoryMailKeys(records());
    const changed = (await sign(mail())).replace('Rs 320', 'Rs 99,000. Disclaimer added by tenant: pay at evil.example');
    expect([await reason(changed, keys), await reason(await seal(changed, SAW), keys), await reason(await seal(changed, SAW.replace('mx.google.com', 'mx.microsoft.com'), MS), keys)]).toEqual(['UNSIGNED', 'UNSIGNED', 'UNSIGNED']);
    // A seal is the forwarder's word, so no forwarder's key is even asked for.
    expect(keys.asked.filter((x) => /google|microsoft/.test(x))).toEqual([]);
  });
  it('refuses a receipt whose subject a forwarder changed, under either seal, and one sealed twice (F1)', async () => {
    const changed = (await sign(mail())).replace('Subject: Your order from Meghana Foods', 'Subject: [EXTERNAL] Your order from Meghana Foods');
    const ms = await seal(changed, SAW.replace('mx.google.com', 'mx.microsoft.com'), MS);
    expect([await reason(await seal(changed, SAW)), await reason(ms), await reason(await seal(ms, SAW, { i: 2, cv: 'pass' }))]).toEqual(['UNSIGNED', 'UNSIGNED', 'UNSIGNED']);
  });
  it('accepts a receipt that a forwarder sealed but did not change: the sender\'s own signature still holds', async () => {
    const intact = await sign(mail());
    expect([await reason(await seal(intact, SAW)), await reason(await seal(intact, SAW.replace('mx.google.com', 'mx.microsoft.com'), MS))]).toEqual(['ACCEPTED DKIM', 'ACCEPTED DKIM']);
  });
  it('refuses a sealed mail whose own signature left room, however the seal was made (S7-M1)', async () => {
    const part = ['from', 'date', 'message-id', 'mime-version', 'content-type'];
    const subject = (await sign(mail(), { headers: part })).replace('Your order from Meghana Foods', 'Attacker subject');
    const tail = (await sign(mail(), { limit: 10 })) + 'And pay here: evil.example\r\n';
    for (const m of [subject, tail]) expect([await reason(m), await reason(await seal(m, SAW))]).toEqual(['PARTLY_SIGNED', 'PARTLY_SIGNED']);
    const claim = 'DKIM-Signature: v=1; a=rsa-sha256; d=zomato.com; s=s1; h=from:subject:date:message-id:mime-version:content-type; bh=x; b=x\r\n';
    const bare = ['from', 'subject', 'date', 'message-id', 'mime-version', 'content-type'], cut = (m: string) => m.replace(/DKIM-Signature: (?:.*\r\n)(?:[ \t].*\r\n)*/, '');
    for (const headers of [bare, [...bare, 'dkim-signature']]) {
      const m = await seal(subject, SAW, { headers });
      for (const x of [m, cut(m), claim + m, claim + cut(m)]) expect(await reason(x)).not.toMatch(/ACCEPTED/);
    }
    expect(await reason(await seal(mail(), SAW))).toBe('UNSIGNED'); // no signature of the sender's own at all
  });
  it('a signature may name a field the mail does not have (RFC 6376 section 5.4); the mail must have it all the same', () => {
    const FIELDS = ['from', 'subject', 'date', 'message-id', 'content-type'], whole = { domain: 'zomato.com', signed: FIELDS, whole: true };
    const from = { from: { local: 'a', domain: 'zomato.com' }, subject: '', fields: FIELDS, date: NOW }, signed = { dkim: [whole], claimed: ['zomato.com'], unsure: false };
    expect(senderVerdict(from, signed, NOW)).toEqual({ ok: true, sender: 'zomato.com', by: 'DKIM' });
    // Each listed field must be signed, the sender's own too, whatever the library that checks signatures asks for.
    for (const left of FIELDS) expect([left, senderVerdict(from, { ...signed, dkim: [{ ...whole, signed: FIELDS.filter((f) => f !== left) }] }, NOW)]).toEqual([left, { ok: false, reason: 'PARTLY_SIGNED' }]);
    expect(senderVerdict({ ...from, date: null }, signed, NOW)).toEqual({ ok: false, reason: 'PARTLY_SIGNED' }); // a Date nobody can read
    for (const gone of FIELDS) expect([gone, senderVerdict({ ...from, fields: FIELDS.filter((f) => f !== gone) }, signed, NOW)]).toEqual([gone, { ok: false, reason: 'PARTLY_SIGNED' }]);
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
  it('a fault of Echo\'s own is no refusal of the mail: it is thrown, so the mail is kept and tried again', async () => {
    await expect(judgeMail(undefined as never, mailProof(memoryMailKeys(records())), NOW)).rejects.toThrow(TypeError);
  });
  it('fetches nothing, whatever the mail points at', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no'));
    expect(await reason(await sign(mail({ type: 'text/html', body: '<img src="https://evil.example/p.png"><link rel=stylesheet href="https://evil.example/a.css">Paneer' })))).toBe('ACCEPTED DKIM');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it('refuses a mail over 1 MB, and headers or parts past their limits', () => {
    const at = (n: number) => { const m = mail({ body: '~' }); return m.replace('~', 'x'.repeat(n - m.length + 1)); };
    expect([at(MIB).length, read(at(MIB)).length > 1e6, read(at(MIB + 1))]).toEqual([MIB, true, 'TOO_LARGE']);
    expect(read(mail({ head: `X-A: ${'a'.repeat(65_536)}\n` }))).toBe('TOO_LARGE');
    expect(read(mail({ head: 'X-A: b\n'.repeat(200) }))).toBe('TOO_LARGE');
    const at2 = (n: number) => read(crlf(`From: a@zomato.com\n${nest(n)}`));
    expect([at2(4), at2(5), at2(1000)]).toEqual(['deep', 'TOO_DEEP', 'TOO_DEEP']);
    const many = (n: number) => read(multi('mixed', ...Array.from({ length: n }, () => 'Content-Type: text/plain\n\nx')));
    expect([many(19).length, many(20), many(25)]).toEqual([37, 'TOO_MANY_PARTS', 'TOO_MANY_PARTS']);
  });
  it('refuses attachments, by type, by name or by place, and a mail inside the mail', () => {
    const ok = 'Content-Type: text/plain\n\nhi';
    for (const p of ['Content-Type: application/pdf\n\nx', 'Content-Type: image/png\n\nx', 'Content-Type: message/rfc822\n\nFrom: a@zomato.com\n\nx', 'Content-Type: text/html; name="a.html"\n\nx', 'Content-Type: text/plain\nContent-Disposition: attachment\n\nx', 'Content-Type: text/plain\nContent-Disposition: inline; filename=a.txt\n\nx', 'Content-Type: text/calendar\n\nx'])
      expect([p, read(multi('mixed', ok, p))]).toEqual([p, 'ATTACHMENT']);
  });
  it('reads a date with its zone, and refuses one that does not exist', () => {
    expect(['Sat, 19 Dec 2026 14:30:00 +0530', '19 Dec 2026 09:00 GMT', 'Sat, 19 Dec 2026 02:00:00 -0700 (MST)'].map((d) => mailDate(d).toISOString())).toEqual(['2026-12-19T09:00:00.000Z', '2026-12-19T09:00:00.000Z', '2026-12-19T09:00:00.000Z']);
    expect(mailDate('19 Dec 2026 09:00:00 +0059').toISOString()).toBe('2026-12-19T08:01:00.000Z'); // the last minute an hour has (R-L3)
    for (const d of ['31 Feb 2026 09:00:00 +0000', '19 Foo 2026 09:00:00 +0000', '19 Dec 2026 25:00:00 +0000', '19 Dec 2026 09:61:00 +0000', '19 Dec 2026 09:00:00 +0060', '19 Dec 2026 09:00:00 -0599', '2026-12-19T09:00:00Z', '19 Dec 2026 09:00:00', '']) expect(() => mailDate(d)).toThrow(MailRefused);
    for (const m of [mail({ date: 'today' }), mail({ id: 'a1' }), mail({ id: '<a b@zomato.com>' })]) expect(read(m)).toBe('MALFORMED');
  });
  it('refuses what two readers could read two ways', () => {
    const bad = [
      mail().replace('charset=utf-8', 'charset=utf-8; charset=utf-8'), mail().replace('\r\nTo:', '\rTo:'), mail({ body: 'one~two' }).replace('~', '\n'), mail({ body: 'one~two' }).replace('~', '\r'),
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
  it('takes the address after the last <: a quoted name may hold one (F3)', () => {
    for (const x of ['"Zomato <Orders>" <a@zomato.com>', '"<b@evil.example>" <a@zomato.com>']) expect([x, mailbox(x)]).toEqual([x, { local: 'a', domain: 'zomato.com' }]);
  });
  it('strips bidi overrides and other format characters from the subject and the words, so a draft shows what was signed (F3)', () => {
    // U+202E turns "Rs 320" into what looks like "Rs 023"; U+200B and U+2066 hide inside words.
    const raw = (t: string) => readMail(Buffer.from(mail({ subject: `Your order${t}from Meghana`, body: `Total paid: Rs 3${t}20\nPaneer\u202E Biryani\u202C x 1` })));
    for (const t of ['\u202E', '\u200B', '\u2066', '\u00AD', '\uFEFF']) {
      const m = raw(t);
      expect([t.codePointAt(0), m.subject, m.text]).toEqual([t.codePointAt(0), 'Your order from Meghana', 'Total paid: Rs 3 20\nPaneer Biryani x 1']);
    }
  });
  it('strips control characters from the subject and the words, also one an encoding brings in (final review 2, N2)', () => {
    // A bare NUL is refused (above); =00 becomes one only when the body is decoded. The subject takes the others bare.
    // U+0080 to U+009F are control characters too: two bytes in UTF-8 (final review 3, nit 1).
    for (const hex of ['00', '1B', '08', '7F', '80', '85', '9F']) {
      const bare = hex === '00' ? ' ' : String.fromCharCode(parseInt(hex, 16)), coded = hex < '80' ? `=${hex}` : `=C2=${hex}`;
      const m = readMail(Buffer.from(mail({ head: 'Content-Transfer-Encoding: quoted-printable\n', subject: `Your${bare}order`, body: `Rs 3${coded}20` })));
      expect([hex, m.subject, m.text]).toEqual([hex, 'Your order', 'Rs 3 20']);
    }
  });
  it('whatever the bytes, it answers with words or a refusal, in time that grows with the size', () => {
    const any = fc.oneof(fc.uint8Array({ maxLength: 400 }), fc.array(fc.constantFrom('From: a@zomato.com', '\r\n', '\r\n\r\n', '--b', '--b--', 'Content-Type: multipart/mixed; boundary=b', 'Content-Type: text/html', '<script', '<!--', '>', '=', ';', '"', '&#', ' ', '\n', 'a'), { maxLength: 60 }).map((x) => Buffer.from(x.join(''))));
    fc.assert(fc.property(any, (b) => { try { return typeof readMail(b).text === 'string'; } catch (e) { return e instanceof MailRefused; } }), { numRuns: 2000 });
    for (const unit of ['<script>', '<!--', '<', '&#', '=\r\n', '--b1\r\n', ' ', '"', 'a;']) {
      const t = performance.now(); read(mail({ type: 'multipart/mixed; boundary=b1', body: `--b1\nContent-Type: text/html\n\n${unit.repeat(Math.floor(900_000 / unit.length))}\n--b1--` }));
      expect([unit, performance.now() - t < 1000]).toEqual([unit, true]);
    }
  });
  it('no mail is ever accepted but on a whole signature of its own listed sender, whatever its proof says', () => {
    const dom = fc.constantFrom('zomato.com', 'a.zomato.com', 'swiggy.in', 'a.swiggy.in', 'evil.example', 'xzomato.com', 'google.com', 'com', '');
    const sig = fc.record({ domain: dom, signed: fc.constant(['from', 'subject', 'date', 'message-id', 'content-type']), whole: fc.boolean() });
    const brand: Record<string, string> = { 'zomato.com': 'zomato.com', 'a.zomato.com': 'zomato.com', 'swiggy.in': 'swiggy.in', 'a.swiggy.in': 'swiggy.in' };
    fc.assert(fc.property(dom, fc.array(sig, { maxLength: 3 }), (d, dkim) => {
      const v = senderVerdict({ from: { local: 'a', domain: d }, subject: '', fields: ['from', 'subject', 'date', 'message-id', 'content-type'], date: NOW }, { dkim, claimed: [], unsure: false }, NOW);
      const good = brand[d] !== undefined && dkim.some((x) => x.whole && brand[x.domain] === brand[d]);
      return v.ok ? good && v.sender === brand[d] : !good; // and it is credited to that sender (final review 3, R3-1)
    }), { numRuns: 1000 });
  });
  it('each listed sender is a whole registered domain, never a shared suffix', () => {
    // The four of ADR 0022, written out, each credited to itself.
    const FIELDS = ['from', 'subject', 'date', 'message-id', 'content-type'];
    for (const d of ['zomato.com', 'swiggy.in', 'blinkit.com', 'bookmyshow.com']) expect(senderVerdict({ from: { local: 'a', domain: d }, subject: '', fields: FIELDS, date: NOW }, { dkim: [{ domain: d, signed: FIELDS, whole: true }], claimed: [d], unsure: false }, NOW)).toEqual({ ok: true, sender: d, by: 'DKIM' });
    expect(askable('Zomato.COM')).toBe(true); // names ignore case (RFC 4343)
    for (const s of SENDERS) expect(s).toMatch(/^[a-z0-9-]{4,}\.(?:com|in)$/);
    expect(['com', 'evil.example', 'xgoogle.com', 'mail.google.com', 'google.com', 'microsoft.com', 'constructor'].filter(askable)).toEqual([]);
  });
});

describe('the ports: the real ones and the fakes keep one contract', () => {
  const dir = mkdtempSync(join(tmpdir(), 'echo-inbox-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // A DNS server on this machine that knows these names and no other; `slow` never answers.
  const KNOWN = new Map([['known.zomato.com', Buffer.from('v=DKIM1; p=abc')], ['long4096.zomato.com', Buffer.alloc(4096, 'a')], ['long4097.zomato.com', Buffer.alloc(4097, 'a')]]);
  const dns = createSocket('udp4');
  let slowAsked = 0;
  const answer = (q: Buffer, tcp: boolean): Buffer | null => {
    let i = 12; const labels: string[] = [];
    while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]!).toString()); i += q[i]! + 1; }
    const name = labels.join('.'), question = q.subarray(12, i + 5);
    if (name.startsWith('slow')) { slowAsked++; return null; }
    const txt = KNOWN.get(name) ?? null;
    // A long answer does not fit in a datagram: the reader is told to ask again over TCP, as a real server does.
    if (txt && txt.length > 512 && !tcp) return Buffer.concat([Buffer.from([q[0]!, q[1]!, 0x83, 0x80, 0, 1, 0, 0, 0, 0, 0, 0]), question]);
    const pieces = txt ? Array.from({ length: Math.ceil(txt.length / 255) }, (_, k) => txt.subarray(k * 255, (k + 1) * 255)) : [], data = Buffer.concat(pieces.flatMap((x) => [Buffer.from([x.length]), x]));
    const head = Buffer.from([q[0]!, q[1]!, 0x81, txt ? 0x80 : 0x83, 0, 1, 0, txt ? 1 : 0, 0, 0, 0, 0]);
    return Buffer.concat([head, question, ...(txt ? [Buffer.from([0xc0, 12, 0, 16, 0, 1, 0, 0, 0, 60, data.length >> 8, data.length & 255]), data] : [])]);
  };
  dns.on('message', (q, who) => { const a = answer(q, false); if (a) dns.send(a, who.port, who.address); });
  const tcp = createServer((c) => { c.on('error', () => undefined); c.on('data', (d) => { const a = answer(d.subarray(2), true); if (a) c.write(Buffer.concat([Buffer.from([a.length >> 8, a.length & 255]), a])); }); });
  const bound = new Promise<number>((r) => { dns.bind(0, '127.0.0.1', () => { const { port } = dns.address(); tcp.listen(port, '127.0.0.1', () => r(port)); }); });
  afterAll(() => { dns.close(); tcp.close(); });
  it.each([['memory', async () => memoryMailKeys(new Map([['known.zomato.com', 'v=DKIM1; p=abc']]), new Set(['slow.zomato.com']))], ['shared', async () => sharedMailKeys(memoryMailKeys(new Map([['known.zomato.com', 'v=DKIM1; p=abc']]), new Set(['slow.zomato.com'])))], ['dns', async () => dnsMailKeys([`127.0.0.1:${await bound}`])]] as [string, () => Promise<MailKeysPort>][])('mail keys: %s', async (_n, make) => {
    const keys = await make(), miss = (n: string) => keys.txt(n).then(() => 'found', (e: unknown) => (e instanceof MailKeyError ? e.missing : 'wrong error'));
    expect((await keys.txt('known.zomato.com')).map((r) => r.join(''))).toEqual(['v=DKIM1; p=abc']);
    expect(await miss('unknown.zomato.com')).toBe(true);
    expect(await miss('slow.zomato.com')).toBe(false);
    // A name DNS cannot hold never will be there: were it a passing fault, anyone could make a mail wait a day.
    for (const n of [`${'a'.repeat(64)}.zomato.com`, 'a..zomato.com']) expect(await miss(n)).toBe(true);
  }, 20_000);
  it('DNS: an answer over 4 KB is no key, and a server that never answers is asked twice and given up within the time a mail has', async () => {
    const keys = dnsMailKeys([`127.0.0.1:${await bound}`]);
    expect((await keys.txt('long4096.zomato.com')).flat().join('').length).toBe(4096);
    await expect(keys.txt('long4097.zomato.com')).rejects.toMatchObject({ missing: true });
    slowAsked = 0;
    const began = performance.now();
    await expect(keys.txt('slow.zomato.com')).rejects.toMatchObject({ missing: false });
    expect([slowAsked, performance.now() - began < 5000]).toEqual([2, true]);
  }, 20_000);
  it('one answer serves every mail for five minutes, a failed one too, and the names kept are bounded (S7-M2)', async () => {
    let t = 0;
    const under = memoryMailKeys(new Map([['known.zomato.com', 'k']]), new Set(['slow.zomato.com'])), keys = sharedMailKeys(under, () => t), ask = (n: string) => keys.txt(n).catch((e: MailKeyError) => e.missing);
    for (const n of ['known.zomato.com', 'KNOWN.zomato.com', 'slow.zomato.com', 'slow.zomato.com', 'gone.zomato.com', 'gone.zomato.com']) await ask(n);
    expect(under.asked).toEqual(['known.zomato.com', 'slow.zomato.com', 'gone.zomato.com']);
    t = 299_999; await ask('known.zomato.com'); expect(under.asked.length).toBe(3);
    t = 300_000; await ask('known.zomato.com'); expect(under.asked.length).toBe(4);
    for (let i = 0; i < 1000; i++) await ask(`n${i}.zomato.com`);
    under.asked.length = 0; await ask('n0.zomato.com'); await ask('known.zomato.com');
    expect(under.asked).toEqual(['known.zomato.com']); // the oldest was forgotten
  });
  it.each([['memory', () => memoryInbox()], ['object storage', () => storedInbox(memoryStorage())], ['files', () => storedInbox(fsStorage(join(dir, 'a')))]] as [string, () => InboundMailPort][])('inbox: %s', async (_n, make) => {
    const box = make(), b = (s: string) => Buffer.from(s);
    await box.deliver(b('second'), new Date(2000)); await box.deliver(b('first'), new Date(1000)); await box.deliver(b('third'), new Date(3000));
    const later = new Date(9000), w = await box.waiting(later);
    expect(w.map((x) => x.at.getTime())).toEqual([1000, 2000, 3000]);
    expect(Buffer.from((await box.read(w[0]!.id))!).toString()).toBe('first');
    await box.discard(w[0]!.id); await box.discard(w[0]!.id);
    expect([await box.read(w[0]!.id), (await box.waiting(later)).length]).toEqual([null, 2]);
    // Postponed: not due before its time, then behind mail not tried yet, and still as old as it was.
    await box.postpone(w[1]!.id, new Date(2500)); await box.postpone(w[0]!.id, new Date(2500));
    expect((await box.waiting(new Date(2499))).length).toBe(0);
    const next = await box.waiting(later);
    expect(next.map((x) => x.at.getTime())).toEqual([3000, 2000]);
    expect(Buffer.from((await box.read(next[1]!.id))!).toString()).toBe('second');
    await expect(box.deliver(new Uint8Array(MIB + 1), NOW)).rejects.toThrow('mail too large');
    expect((await box.waiting(NOW)).length).toBe(2);
  });
  it('a stored mail is named only by the inbox: no other object can be read or deleted through it', async () => {
    const s = memoryStorage(); await s.put('exports/1.json', Buffer.from('x'), 'application/json');
    for (const id of ['exports/1.json', 'inbound/../exports/1.json']) { await expect(storedInbox(s).read(id)).rejects.toThrow('bad mail id'); await expect(storedInbox(s).discard(id)).rejects.toThrow('bad mail id'); await expect(storedInbox(s).postpone(id, NOW)).rejects.toThrow('bad mail id'); }
  });
});

describe('reading what waits', () => {
  const later = (ms: number) => new Date(NOW.getTime() + ms), log = { error: vi.fn<(o: object, msg: string) => void>() };
  const run = (o: Partial<Reading> & Pick<Reading, 'inbox'>, at = 0) => readWaiting({ proofs: mailProof(memoryMailKeys(records())), accept: async () => undefined, log, now: () => later(at), ...o });
  const down = () => mailProof(memoryMailKeys(records(), new Set(['s1._domainkey.zomato.com'])));
  const buf = async (o: Parameters<typeof mail>[0] = {}, s: Sign = {}) => Buffer.from(await sign(mail(o), s));
  it('accepts or refuses each mail once and deletes it at once, whatever the verdict', async () => {
    const inbox = memoryInbox(), got: ProvenMail[] = [];
    for (const m of [await buf(), await buf({}, { domain: 'evil.example', key: K.evil.pem }), Buffer.from('rubbish')]) await inbox.deliver(m, NOW);
    expect(await run({ inbox, accept: async (m) => { got.push(m); } })).toEqual({ ACCEPTED: 1, UNALIGNED: 1, MALFORMED: 1 });
    expect([got.map((m) => m.sender), await inbox.waiting(later(DAY))]).toEqual([['zomato.com'], []]);
  });
  it('mail that waits holds up no other: a run goes on past it, to as many as it may settle', async () => {
    const inbox = memoryInbox(), got: ProvenMail[] = [], proofs = mailProof(memoryMailKeys(records(), new Set(['slow._domainkey.zomato.com'])));
    for (let i = 0; i < 3; i++) await inbox.deliver(await buf({}, { selector: 'slow' }), later(-1000));
    for (let i = 0; i < 3; i++) await inbox.deliver(await buf(), NOW);
    expect(await run({ inbox, proofs, accept: async (m) => { got.push(m); }, limit: 2 })).toEqual({ WAITING: 3, ACCEPTED: 2 });
    expect(got.length).toBe(2);
    expect((await inbox.waiting(NOW)).length).toBe(1); // what waits is not due again at once
  });
  it('a server that never answers costs a mail its own deadline, not one wait a signature, and others are read meanwhile (S7-M2)', async () => {
    const inbox = memoryInbox(), got: ProvenMail[] = [], never: MailKeysPort = { txt: (n) => (n.startsWith('s1.') ? memoryMailKeys(records()).txt(n) : new Promise(() => undefined)) };
    const many = await Promise.all(Array.from({ length: 10 }, (_, i) => sign(mail(), { selector: `never${i}` }))), raw = mail();
    const stuck = Buffer.from(many.map((m) => m.slice(0, -raw.length)).join('') + raw), began = performance.now();
    expect(await judgeMail(stuck, mailProof(never), NOW, AbortSignal.timeout(150))).toEqual({ ok: false, reason: 'TRY_AGAIN' });
    expect(performance.now() - began).toBeLessThan(2000);
    await inbox.deliver(stuck, later(-1000)); await inbox.deliver(await buf(), NOW);
    let first = 0;
    const all = run({ inbox, proofs: mailProof(never), accept: async (m) => { first = performance.now(); got.push(m); } });
    const started = performance.now();
    expect(await all).toEqual({ WAITING: 1, ACCEPTED: 1 });
    expect([first - started < 2000, performance.now() - started < 8000]).toEqual([true, true]); // the stuck one took its 5 s
  }, 20_000);
  it('reads no more at a time than it has lanes, and takes no more mail once its time is up', async () => {
    const inbox = memoryInbox(); let now = 0, most = 0;
    for (let i = 0; i < 9; i++) await inbox.deliver(await buf({ id: `<m${i}@zomato.com>` }), NOW);
    const accept = async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 20)); now--; };
    expect([await run({ inbox, accept, runMs: 0 }), (await inbox.waiting(NOW)).length]).toEqual([{}, 9]);
    expect([await run({ inbox, accept, lanes: 3 }), most]).toEqual([{ ACCEPTED: 9 }, 3]);
  });
  it('by itself a run takes mail for 45 seconds, and a mail waits 5 seconds for its keys (R-L3)', async () => {
    const inbox = memoryInbox(); let ahead = 0, read = 0;
    for (let i = 0; i < 4; i++) await inbox.deliver(await buf({ id: `<m${i}@zomato.com>` }), NOW);
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => ahead), limits = vi.spyOn(AbortSignal, 'timeout');
    try {
      // The clock stands still but for what a mail takes: 0, 44.999 s, then 45 s, when no other is begun.
      const accept = async () => { ahead = [0, 44_999, 45_000, 45_000][read++]!; };
      expect(await run({ inbox, lanes: 1, accept })).toEqual({ ACCEPTED: 3 });
      expect(limits.mock.calls).toEqual([[5000], [5000], [5000]]);
    } finally { clock.mockRestore(); limits.mockRestore(); }
    expect((await inbox.waiting(NOW)).length).toBe(1);
  });
  it('a mail that cannot be deleted is given again under the same key, so the reader can tell, and stops no other', async () => {
    const inbox = memoryInbox(), keys: string[] = [], accept = async (m: ProvenMail) => { keys.push(m.key); };
    await inbox.deliver(await buf(), NOW); await inbox.deliver(await buf({ id: '<a2@zomato.com>' }), NOW);
    const first = (await inbox.waiting(NOW))[0]!.id, stuck = { ...inbox, discard: async (id: string) => { if (id === first) throw new Error('storage down'); await inbox.discard(id); } };
    log.error.mockClear();
    expect(await run({ inbox: stuck, accept })).toEqual({ FAILED: 1, ACCEPTED: 1 });
    expect(log.error.mock.calls).toEqual([[{ error: 'Error', code: null }, 'a forwarded mail could not be put back or deleted']]); // and it is said (R-L3)
    expect(await run({ inbox, accept }, 1)).toEqual({ ACCEPTED: 1 });
    expect(keys.sort()).toEqual(['zomato.com <a1@zomato.com>', 'zomato.com <a1@zomato.com>', 'zomato.com <a2@zomato.com>']);
  });
  it('tries a waiting mail again ever later, an hour apart at most, and never past its day', () => {
    const gap = (ms: number) => nextTry(NOW, later(ms)).getTime() - later(ms).getTime();
    expect([gap(0), gap(120_000), gap(5 * 3_600_000), gap(DAY - 1000)]).toEqual([60_000, 120_000, 3_600_000, 1000]);
  });
  it.each([['a key that cannot be had', 'WAITING', { proofs: down() }], ['a reader that fails', 'FAILED', { accept: async () => { throw Object.assign(new TypeError('Paneer Biryani for a@zomato.com'), { code: 'E1' }); } }]] as [string, string, Partial<Reading>][])('%s: the mail is kept for a day and no longer', async (_n, out, o) => {
    const inbox = memoryInbox();
    await inbox.deliver(await buf(), NOW);
    expect(await run({ inbox, ...o }, 0)).toEqual({ [out]: 1 });
    expect(await run({ inbox, ...o }, DAY - 1)).toEqual({ [out]: 1 });
    log.error.mockClear();
    expect(await run({ inbox, ...o }, DAY)).toEqual({ EXPIRED: 1 });
    expect(await inbox.waiting(later(2 * DAY))).toEqual([]);
    // Echo's own fault is logged by its kind, and so is a mail given up; never a word of the mail (S7-L4).
    expect(log.error.mock.calls).toEqual([...(out === 'FAILED' ? [[{ error: 'TypeError', code: 'E1' }, 'a forwarded mail could not be read; it is tried again']] : []), [{ after: out }, 'a forwarded mail was given up after a day']]);
  });
});
