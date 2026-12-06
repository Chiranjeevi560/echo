# M1: Google, The ML Test Score (28 tests)

Source: Breck, Cai, Nielsen, Salib, Sculley, *The ML Test Score: A Rubric for ML Production Readiness and Technical Debt Reduction*, IEEE Big Data 2017. Not kept in the repo (not openly licensed); the advisor's copy `sources/mltestscore.pdf` has SHA-256 `8db5862dc7c7aaa2c55bb43bd42fc55531a0503782b7026b5811c00c98befd31`. 28 tests, all found in the PDF text (Monitor 1 to 4 by their section text). Titles are paraphrased; the paper is not openly licensed. Every test applies to every Echo model, per model (register row G8).

| ID | Test (paraphrased) | Type | Stage | Echo control |
|---|---|---|---|---|
| Data 1 | Feature expectations live in a schema | GATE | L09 | D05-12, D05-13 |
| Data 2 | Every feature earns its place | GATE | L06 | D06-26 |
| Data 3 | No feature costs more than it is worth | GATE | L12 | D06-26 |
| Data 4 | Features meet meta-level rules (privacy, consent tier, allowed sources) | GATE | L02 | D05-16, D06-33, D09-21 |
| Data 5 | The data pipeline has privacy controls | GATE | L02 | D05-01, D06-33 |
| Data 6 | A new feature can be added quickly | REVIEW | L13 | D05-12 |
| Data 7 | All feature code is tested | GATE | L11 | D05-12 |
| Model 1 | Every model spec is code-reviewed and checked in | GATE | L13 | D06-12 |
| Model 2 | Offline proxy metrics correlate with online impact | GATE | L20 | D07-39, D06-13 |
| Model 3 | Hyperparameters have been tuned, with the search recorded | GATE | L13 | D06-16 |
| Model 4 | The cost of model staleness is known | GATE | L24 | D06-17 |
| Model 5 | A simpler model is not better | GATE | L06 | D06-26 |
| Model 6 | Model quality is good enough on every important slice | GATE | L08 | D06-29 |
| Model 7 | The model has been tested for inclusion | GATE | L08 | D06-17 |
| Infra 1 | Training is reproducible | GATE | L13 | D06-12 |
| Infra 2 | Model spec code is unit tested | GATE | L11 | D06-12 |
| Infra 3 | The full ML pipeline is integration tested | GATE | L13 | D06-12 |
| Infra 4 | Model quality is validated before serving | GATE | L06 | D06-12, D06-29 |
| Infra 5 | One example can be traced step by step through training or inference | GATE | L13 | D06-17 |
| Infra 6 | Models pass a canary before production serving | GATE | L19 | D06-12 |
| Infra 7 | Models roll back quickly and safely | GATE | L18 | D06-12 |
| Monitor 1 | Dependency changes raise a notification | GATE | L24 | D06-17 |
| Monitor 2 | Data invariants hold for training and serving inputs | GATE | L24 | D05-13 |
| Monitor 3 | Training and serving compute the same feature values (no skew) | GATE | L24 | D05-11, D06-17 |
| Monitor 4 | Models are not too stale | GATE | L24 | D06-17 |
| Monitor 5 | The model is numerically stable (no NaN or infinity) | GATE | L09 | D06-17 |
| Monitor 6 | No sudden or slow regression in training speed, latency, throughput or RAM | GATE | L12 | D06-17 |
| Monitor 7 | No regression in prediction quality on served data | GATE | L24 | D07-39 |
