# ADR 0029: The ML and ads gate register, the paper parity gate and the 25-stage launch ladder

Status: Accepted, 2026-12-07, product owner decision ("before 4 gates only now i asked 25 gates ... how many are there
for Meta ... gates should be the toughest; just adding them doesn't make sense"; "yes, start now"). Recorded at the
Wave 5A slice 2 boundary. Applies to every model and every ads or money feature in Waves 3, 4 and 5.

## Context

The owner asked that Echo's ML engines (Wave 3), ads and money engines (Wave 4) and guessing and drafting (Wave 5) run
at the efficiency of Meta's, and that their gates be the toughest. Meta publishes no count of its gates. What it does
publish is the practice: automated tests on every change, a privacy review of every new or changed product (required
by its 2020 FTC order), and offline checks, shadow traffic and A/B tests before a model ships. A number invented by
the advisor would mean nothing, and a list of gates that no machine enforces would mean less. Echo's register
(`docs/standards/BIG_THREE_PARITY.md`) already names the published sources for this area (rows G1, G8, L18, E10,
E13); none was imported yet, and Google's *Rules of ML*, which D06-26 cites, was accepted in `REGISTER_GAPS.md` round 3
but never added to the register itself.

## Decision

1. **The gates come from published standards, line by line.** `docs/standards/proposed/ml-ads/` holds 1,109 rows
   generated from hashed source files: Google's *ML Test Score* (28), *Rules of ML* (43), the NIST AI RMF playbook
   (72), OWASP AISVS 1.01 (213), OWASP ML Top 10 (10), MITRE ATLAS mitigations (44) and techniques (235), Google's
   SRE launch checklist (29), the ads research's 161 mapped controls plus Gemini's 18 (179), 186 planted bugs (175 defined; 11 GPT rows the
   report only lists by ID, which the builder writes before Wave 4 starts) and 45
   properties, and the 25-stage launch ladder. The count is whatever the sources hold, not a target.
2. **A row is a GATE only if** a machine enforces it (a required CI check, git hook or database rule); a planted bug
   turns it red and the fix turns it green, both runs on record; every pass leaves its run ID, test name and result;
   and a script compares the register with its sources, so a missing, edited or unmapped row fails CI.
3. **The other rows say what they are.** REVIEW (human judgement; CI fails without a signed, dated review record per
   model), THREAT (an ATLAS technique; CI fails unless each model's threat model marks it applies, with the defending
   test, or not applicable, with a reason), GUIDANCE (advice no machine can check; read, never counted as a gate) and
   EXCEPTION (does not apply, with the reason in the row, re-checked at every wave boundary). Today: 763 GATE, 64
   REVIEW, 236 THREAT, 7 GUIDANCE, 39 EXCEPTION.
4. **The 25-stage launch ladder.** Every model and ads feature climbs it in order: A design (design doc naming the
   paper, privacy and firewall, law, threat model); B offline (paper parity, beats the simpler model, calibration,
   slices, robustness, properties, 100% planted-bug kill, efficiency budgets, reproducibility, security and ML
   attacks); C pre-live (shadow, off-policy replay, 10x the 9 PM load, kill-switch drill); D rollout (1% canary with
   automatic rollback, pre-registered A/B test, guardrails, ledger reconciliation to the paisa, owner and reviewer
   sign-off); E after (live alarms with rollback, long-term holdout and a quarterly red-team audit).
5. **The paper parity gate (stage L05).** Each algorithm reproduces the published result of the paper it follows, on
   that paper's public dataset, within a tolerance written down before the run. The target number is copied from the
   paper when the builder starts the algorithm, never from memory. The algorithm, paper and dataset for each are in
   the register's README. A model that does not match does not serve.
6. **Efficiency is a gate, not a hope.** p99 latency, memory and cost per 1,000 requests are budgets checked in CI at
   100,000 or more rows, CPU first, inside the ₹20,000 a month host plan (ADR 0026).
7. **Public datasets stay out of the repository**, which is public. Each licence is checked first; data under a
   non-commercial licence (Criteo's 1TB logs, for example) is used only to test Echo's code against the paper, never
   to train a model Echo ships. KuaiRand and KuaiRec are CC BY-SA 4.0 in their licence files (Zenodo's
   page says CC BY; the stricter file binds): share-alike applies, so counsel checks before anything trained on them
   ships.
8. **The honest limit.** Echo can match the methods, the efficiency and the published scores on public data. Live
   quality also depends on data volume, which Echo will not have at launch; the model ladder (ADR 0024) steps up as
   data grows.

## Consequences

- The builder writes one importer per source in `scripts/standards.ts`, as for ASVS, moves the files from
  `proposed/ml-ads/` into `docs/standards/` with IDs M1 to M11 and L, and adds them to `IMPORTS.json`. This happens at
  the Wave 3 boundary, before any model code; from then `npm run check` enforces every row.
- The `Echo control` column of every row is a proposal. The reviewer checks each mapping before Wave 3 starts; wrong
  mappings are corrected, never deleted.
- `docs/standards/REGISTER_GAPS.md` round 4 records these sources, *Rules of ML* closed by this register, and those still
  missing: ISO/IEC 42001 Annex A (paid; bought before the ISO 27001 work), NIST AI 100-2, the MRC viewability and
  invalid-traffic guidelines, and the IAB Tech Lab specifications (needed when the exchange turns on).
- Owner decisions of ADR 0028 that conflict with a source row are marked AMENDED in that row (M10, M11).
