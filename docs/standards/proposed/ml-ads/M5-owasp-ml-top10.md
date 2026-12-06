# M5: OWASP Machine Learning Security Top 10 (2023)

Source: <https://github.com/OWASP/www-project-machine-learning-security-top-10/tree/eb418d2b5c202d74b58e41f3195f9aaaa93e0563/docs>, CC BY-SA 4.0. Kept as `sources/owasp-ml-top10/` (combined SHA-256 `4985d637c6ef006c90ac68757e627e32f11de29721cf0d8307086e538738a2e1`). 10 risks. Register row E10.

| ID | Risk | Type | Stage | Echo control | Gate |
|---|---|---|---|---|---|
| ML01 | Input manipulation | GATE | L14 | D06-20, D07-36 | Adversarial-input tests on every model input; rate limits on scoring endpoints |
| ML02 | Data poisoning | GATE | L14 | D05-04, D06-20 | Ingest validation, outlier and provenance checks before training |
| ML03 | Model inversion | GATE | L14 | D06-20 | Output rounding, no raw scores to clients, query budgets |
| ML04 | Membership inference | GATE | L14 | D07-12, D09-17 | DP or k-floors on any released aggregate; no per-person scores leave |
| ML05 | Model theft | GATE | L14 | D06-20, D08 | Auth on scoring, query budgets, no weights shipped without obfuscation |
| ML06 | AI supply chain | GATE | L14 | D06-30, G6 | Pinned, hashed model and dataset artifacts; licence check |
| ML07 | Transfer learning | GATE | L14 | D06-30 | Pretrained bases vetted and re-evaluated on Echo slices |
| ML08 | Model skewing | GATE | L14 | D05-13, D07-36 | Feedback-loop and label-manipulation detection |
| ML09 | Output integrity | GATE | L14 | D07-36 | Signed model outputs on the money path (impression tokens) |
| ML10 | Model poisoning | GATE | L14 | D06-12 | Registry signatures; only CI-trained models promote |
