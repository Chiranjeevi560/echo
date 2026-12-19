# 0034. How Echo decides who really sent a forwarded receipt

- Status: Accepted (2026-12-19). Builds ADR 0026 decision 7 (IN-01 to IN-03). Covers part of D05-22.

## Context

Anyone can send a mail that says it is from Zomato. A forwarded receipt becomes a draft in a person's name, so Echo must
know the sender, and must read the mail without being attacked by it.

## Decisions

1. **Only a signature proves a sender** (`domain/realSender.ts`). The `From:` domain must be on the list, and either:
   - a DKIM signature by that domain, or a name under it, verifies (RFC 7489 alignment, as Gmail's sender rules ask); or
   - an ARC chain verifies, every seal in it is Google's or Microsoft's, and the last forwarder's results say it saw that
     aligned signature (RFC 8617).

   SPF is never read, and neither is an `Authentication-Results` line that came with the mail.
2. **The signature must cover what Echo reads:** the whole body (no `l=`), and `From`, `Subject`, `MIME-Version`,
   `Content-Type` and `Content-Transfer-Encoding` when present. Keys under 1024 bits, SHA-1, expired signatures and keys
   marked as tests do not count.
3. **Echo asks for keys only of listed senders and allowlisted forwarders.** A mail cannot make the server look up a name
   its author chose.
4. **A forward made by hand is refused.** It comes from the person, and nothing in it proves the original.
5. **The mail is read by a strict parser of Echo's own** (`domain/mime.ts`): 1 MB, 64 KB and 200 fields of header, 5
   levels, 20 parts. Duplicate fields, a bare CR or LF, an unclosed part, an unknown charset or encoding: refused.
   HTML is reduced to its words; nothing is rendered or fetched.
6. **Attachments refuse the whole mail,** as ADR 0026 says. A receipt that carries a PDF invoice is therefore refused.
7. **Signature checking is a library's work,** `mailauth` 8.2.1 (MIT), in its strict mode and behind `MailProofPort`.
   Hand-written checks of this kind are where others have failed.
8. **Live mail is behind ports:** `MailKeysPort` (DNS, or keys in memory) and `InboundMailPort` (object storage, or
   memory), each with one set of contract tests. A mail is deleted as soon as it is judged. One whose key cannot be had, or
   whose reader failed, waits at most a day and holds up no other mail. A name DNS cannot hold counts as a missing key,
   not a passing fault. A reader may be given a mail twice, under the same id, so it must do its work once for an id.

## Consequences

- Nothing calls this in production yet. D05-22 still needs the private address for each person, the fields kept in a draft,
  `delete_me` and export, the confirmation code, decoding of encoded subjects, and a mail provider (external).
- The list holds `zomato.com`, `swiggy.in`, `blinkit.com` and `bookmyshow.com`. Each must be checked against a real receipt
  before launch: a brand may send from another domain, and then its mail is refused. District is left out until its
  sending domain is known.
- If real receipts turn out to carry PDFs, decision 6 is the one to look at again, with the product owner.
