# L: The 25-stage launch ladder

Every row in M1 to M11 maps to one of these stages. A model or ads feature launches only when every row mapped to every stage is green for it.

| ID | Stage | Type | Gate |
|---|---|---|---|
| L01 | A design | REVIEW | Design doc names the Meta or Google paper followed and lists failure modes |
| L02 | A design | REVIEW | Privacy and firewall review: data read, consent purpose per feature, no organic-to-ads leak |
| L03 | A design | REVIEW | Law review: markets.json rules per country, counsel rows cleared |
| L04 | A design | THREAT | Threat model against MITRE ATLAS: every technique applies with a test, or not with a reason |
| L05 | B offline | GATE | Paper parity: matches the published metric on the paper's public dataset within a stated tolerance |
| L06 | B offline | GATE | Beats the simpler model it replaces on Echo data (Rules of ML 4, ML Test Score Model 5) |
| L07 | B offline | GATE | Calibration: ECE at most 0.015 overall, ratio 0.98 to 1.02 on every slice |
| L08 | B offline | GATE | Slice quality and inclusion: no slice worse than the stated bound |
| L09 | B offline | GATE | Robustness: missing, late or bad inputs fall back safely (D06-31) |
| L10 | B offline | GATE | fast-check properties for every invariant |
| L11 | B offline | GATE | Planted bugs: 100% kill on a passing baseline (db/test/mutate.ts) |
| L12 | B offline | GATE | Efficiency budgets: p99 latency, memory, cost per 1,000 requests at 100k+ rows |
| L13 | B offline | GATE | Reproducible training and full lineage in the model registry |
| L14 | B offline | GATE | Security and ML-attack tests (OWASP ML Top 10, AISVS, ATLAS mitigations) |
| L15 | C pre-live | GATE | Shadow mode on real traffic, decisions logged, never served |
| L16 | C pre-live | GATE | Off-policy replay on logged data with propensities (D06-11) |
| L17 | C pre-live | GATE | Load test at 10x the 9 PM IST peak |
| L18 | C pre-live | GATE | Kill-switch drill: off within the stated seconds, clean fallback |
| L19 | D rollout | GATE | 1% canary with automatic rollback on any guardrail breach |
| L20 | D rollout | GATE | A/B test: pre-registered metric, SRM halt, CUPED, always-valid inference |
| L21 | D rollout | GATE | Guardrails hold: retention, worth-it pulse, hide rate, latency, revenue |
| L22 | D rollout | GATE | Money reconciliation: delivery, pacing and billing match the ledger to the paisa |
| L23 | D rollout | REVIEW | Launch sign-off by owner and reviewer with the STANDARDS proof block |
| L24 | E after | GATE | Live alarms: drift, NE, calibration, latency, with automatic rollback |
| L25 | E after | GATE | Long-term holdout and quarterly red-team re-audit; retire if no longer better than baseline |
