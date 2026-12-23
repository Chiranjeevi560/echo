# 0034. How Echo decides who really sent a forwarded receipt

- Status: Accepted (2026-12-19). Builds ADR 0026 decision 7 (IN-01 to IN-03). Covers part of D05-22. Amended 2026-12-20 after
  the review of slice 7 (S7-M1 to M3, S7-L1, S7-L4). Amended 2026-12-22 after the final review (F1): the ARC path is gone.

## Context

Anyone can send a mail that says it is from Zomato. A forwarded receipt becomes a draft in a person's name, so Echo must
know the sender, and must read the mail without being attacked by it.

## Decisions

1. **Only the sender's own signature proves a sender** (`domain/realSender.ts`). The `From:` domain must be on the list,
   and a DKIM signature by that domain, or a name under it, must verify at Echo on the mail as it arrives (RFC 7489
   alignment, as Gmail's sender rules ask). Anything else is refused, with its reason.

   An ARC seal (RFC 8617) is never read, and no forwarder's key is asked for. A seal is the forwarder's word that the
   sender's signature held when the mail reached it; whatever the forwarder changed before sealing, a subject prefix or a
   line in the body, would pass as the sender's (RFC 8617 section 9). Any Google Workspace or Microsoft 365 tenant can
   seal in Google's or Microsoft's name, and its admin writes the mail-flow rules. Gmail and Outlook use ARC to decide
   delivery, never as the author's signature over the content. SPF is never read, and neither is an
   `Authentication-Results` line that came with the mail.

   *Who decided (2026-12-22):* removing the ARC path is the advisor's recommendation (the final review's option (a)),
   built on the product owner's go-ahead to finish the wave and drop what wastes time for now. The owner confirms it at
   the merge.
2. **The signature must cover what Echo reads:** the whole body (no `l=`), and `From`, `Subject`, `Date`, `Message-ID` and
   `Content-Type`, which every mail must have; `MIME-Version` and `Content-Transfer-Encoding` when present. Ten signatures
   at most. Keys under
   1024 bits, SHA-1, expired signatures and keys marked as tests do not count.
3. **Echo asks for keys only of listed senders.** A mail cannot make the server look up a name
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
   whose reader failed, is tried again ever later (a minute at first, an hour at most), behind mail that just came, and is
   given up after a day. A name DNS cannot hold counts as a missing key, not a passing fault.
9. **Work on mail is bounded.** One mail waits 5 s for its keys, one run takes new mail for 45 s, four mails are read at a
   time, and one answer for a key, a failed one too, serves every mail for five minutes (`sharedMailKeys`). Whoever wires
   the reader must wrap the DNS adapter in it.
10. **A genuine mail can be sent again by anyone who holds it** (RFC 6376 section 8.6). A mail dated over three days ago, or
   over an hour ahead, is refused. Every copy of one mail has the same key, made
   from the sender and the `Message-ID` it signed, and a reader must do its work once for a key. Whether the mail was
   meant for this person is checked against their private address when it exists (D05-22).
11. **Echo's own faults are told apart from the mail's.** A reader or storage fault counts as `FAILED`, not as a missing key,
   and is logged by its class and code, never its words, which may hold a mail's.

## Consequences

- Nothing calls this in production yet. D05-22 still needs the private address for each person, the fields kept in a draft,
  `delete_me` and export, the confirmation code, decoding of encoded subjects, and a mail provider (external).
- The list holds `zomato.com`, `swiggy.in`, `blinkit.com` and `bookmyshow.com`. Each must be checked against a real receipt
  before launch: a brand may send from another domain, and then its mail is refused. District is left out until its
  sending domain is known.
- **The cost of decision 1:** a receipt that a forwarder altered (a subject prefix such as `[EXTERNAL]`, a disclaimer in the
  body, a changed encoding) makes no draft, even when the forwarder is Google or Microsoft. Plain Gmail forwarding keeps the
  sender's signature intact, so it is not affected. **To check on real forwarded receipts before launch:** how many arrive
  with the sender's signature broken. If many do, a narrower rule (the sender's body hash and every field Echo reads still
  match) goes to a new ADR, with the product owner.
- The product owner owns the list of senders and the one-day wait, and reviews them before launch and then every quarter, first on
  2027-03-20 (D05-22).
- If real receipts turn out to carry PDFs, decision 6 is the one to look at again, with the product owner.
