# ADR 0024: The Echo model system: hundreds of models, pretrained bases, and a 95% floor on every guess a person sees

Status: Accepted, 2026-12-06, product owner decision ("we need more ML engine models on both monetization related
and echo app related ... high accuracy ... more than 95 percent ... even the models are more but the users are less
also they should make high accuracy guess"; "not only limit to 100 models ... you can use 1000–2000"). Extends ADR
0017's model catalogue (D06-19) and model ladder (D07-35); ADR 0003's consent limits and ADR 0023's draft accuracy
stand.

## Context

The owner wants Echo's guesses (drafts, labels, matches, ads) to be right more than 95% of the time, even while Echo
has few users, and wants as many models as that takes. The advisor's correction, accepted with the decision: the
number of models does not by itself raise accuracy. Models trained only on a few users' data share the same small
data and make the same mistakes. What gives high accuracy before Echo has users is **pretrained knowledge**
(encoders trained on very large public data, Google's transfer learning) and **showing a guess only when it is
confidently right**. Meta runs thousands of models because each task, language, surface and format gets its own,
and each earns its place by beating what serves. Echo does the same.

## Decision

1. **The catalogue.** Every model is written down in `docs/ml/MODEL_CATALOGUE.md` before it is built: 60 families and
   577 variants for India across drafts, taste, social, engagement, safety, ads, business and system, growing past
   1,000 with new markets. A check fails when the catalogue and the model registry disagree.
2. **Pretrained bases first.** Content understanding, language, topics, dishes, genres, safety and brand safety start
   from pretrained multilingual text, music, image and product encoders, pinned by version, licence-checked for
   commercial use, run on the device where they fit, and evaluated on labelled sets in all 13 catalogue languages.
3. **Every model earns its place:** sleeping (a rule or the base serves), shadow (logs, serves nothing), serving only
   after beating what serves offline and in an A/B test (CUPED, mSPRT), and rolling back by itself if its measure
   falls. Hierarchical fallback: a variant with little data uses its family, then the base, then the rule, and is
   tested never to serve worse than its parent.
4. **The 95% floor.** Every guess a person sees is shown only when its calibrated confidence is at least 0.95 and
   its measured shown-precision is at least 95%; otherwise the plain fact from the captured event is shown (ADR 0023
   decision 6). Safety models fail closed.
5. **Fast learning with few users:** contextual bandits (Thompson sampling) for choices such as which draft first,
   which fun line, which notification time, with an exploration cap and the "worth it?" guardrail of ADR 0020.
6. **Ads are measured as Meta measures them:** normalized entropy, calibration error (at most 2% after calibrators)
   and online lift; never "accuracy".
7. **Privacy in training:** only consented data (ADR 0003); never Ghost Mode, sensitive items, Spotify data
   (D09-26) or receipt details beyond draft fields (ADR 0022); a person's deletion reaches every training set and is
   honoured at the next retrain within 30 days; ad aggregates need k ≥ 50.
8. **Cost:** sleeping models cost nothing; small models run on the device or in nightly batch; serving models stay
   within the FinOps budget (D15).

## Consequences

- New controls: D06-28 registry matches the catalogue, with the lifecycle and auto-rollback; D06-29 the 95% floor;
  D06-30 pretrained bases; D06-31 hierarchical fallback; D06-32 bandits; D06-33 deletion and consent in training
  data; D07-39 ad model measures. D06-17, D06-18, D06-19 and D07-35 stay and are met through this system.
- Waves: the model platform (D06-28 to D06-33) and the families Wave 5A features need (drafts A01 to A12, taste labels
  B06, Echoes C03, minor signals E03, spam and harassment E01 and E02) are Wave 5A; the rest arrive with the wave of
  their feature (taste and Duo with Wave 3, ads with Wave 4); every family exists as code with simulated-data tests
  before its data threshold, as D06-19 already requires.
- The catalogue is reviewed at every wave boundary; a family is added in the same commit as its feature.
