# M2: Google, Rules of Machine Learning (43 rules)

Source: Martin Zinkevich, *Rules of Machine Learning: Best Practices for ML Engineering*, <https://developers.google.com/machine-learning/guides/rules-of-ml>, CC BY 4.0. Kept as `sources/rules-of-ml.html`, SHA-256 `a0f74905fb8ea80c77815c7aa5aeb05eee28fa652ed26c62532a63d2b7baeda0` (saved with the page's `<script>` blocks removed on 2026-12-07: they held Google's own DevSite browser keys, which the secret scan flags). 43 rules, quoted. Echo cites this source in D06-26 and accepted it in `REGISTER_GAPS.md` round 3, but it was never added to `docs/standards/BIG_THREE_PARITY.md`. GUIDANCE rows are advice that no machine can check: they are recorded and reviewed, never counted as gates.

| ID | Rule (quoted) | Type | Stage | Echo control |
|---|---|---|---|---|
| Rule 1 | Don’t be afraid to launch a product without machine learning. | GUIDANCE | L01 | D06-19 |
| Rule 2 | First, design and implement metrics. | GATE | L01 | D07-39 |
| Rule 3 | Choose machine learning over a complex heuristic. | REVIEW | L01 | D06-26 |
| Rule 4 | Keep the first model simple and get the infrastructure right. | GATE | L06 | D06-26 |
| Rule 5 | Test the infrastructure independently from the machine learning. | GATE | L13 | D06-12 |
| Rule 6 | Be careful about dropped data when copying pipelines. | GATE | L13 | D05-05 |
| Rule 7 | Turn heuristics into features, or handle them externally. | REVIEW | L01 | D06-26 |
| Rule 8 | Know the freshness requirements of your system. | GATE | L24 | D06-17 |
| Rule 9 | Detect problems before exporting models. | GATE | L06 | D06-12 |
| Rule 10 | Watch for silent failures. | GATE | L24 | D05-13 |
| Rule 11 | Give feature columns owners and documentation. | GATE | L13 | D05-12 |
| Rule 12 | Don’t overthink which objective you choose to directly optimize. | GUIDANCE | L01 | D06-26 |
| Rule 13 | Choose a simple, observable and attributable metric for your first objective. | GATE | L01 | D07-39 |
| Rule 14 | Starting with an interpretable model makes debugging easier. | REVIEW | L01 | D06-26 |
| Rule 15 | Separate Spam Filtering and Quality Ranking in a Policy Layer. | GATE | L09 | D07-20, D07-30 |
| Rule 16 | Plan to launch and iterate. | GUIDANCE | L01 | D06-26 |
| Rule 17 | Start with directly observed and reported features as opposed to learned features. | REVIEW | L01 | D06-26 |
| Rule 18 | Explore with features of content that generalize across contexts. | GUIDANCE | L01 | D06-26 |
| Rule 19 | Use very specific features when you can. | GUIDANCE | L01 | D06-26 |
| Rule 20 | Combine and modify existing features to create new features in human­-understandable ways. | REVIEW | L01 | D05-16 |
| Rule 21 | The number of feature weights you can learn in a linear model is roughly proportional to the amount of data you have. | GATE | L06 | D06-19 |
| Rule 22 | Clean up features you are no longer using. | GATE | L13 | D05-12 |
| Rule 23 | You are not a typical end user. | GATE | L20 | D06-13 |
| Rule 24 | Measure the delta between models. | GATE | L06 | D06-12 |
| Rule 25 | When choosing models, utilitarian performance trumps predictive power. | GATE | L20 | D07-39 |
| Rule 26 | Look for patterns in the measured errors, and create new features. | REVIEW | L25 | D06-26 |
| Rule 27 | Try to quantify observed undesirable behavior. | GATE | L21 | D01-34 |
| Rule 28 | Be aware that identical short-term behavior does not imply identical long-term behavior. | GATE | L25 | D07-13 |
| Rule 29 | The best way to make sure that you train like you serve is to save the set of features used at serving time, and then pipe those features to a log to use them at training time. | GATE | L13 | D05-11 |
| Rule 30 | Importance-weight sampled data, don’t arbitrarily drop it! | GATE | L07 | D07-07 |
| Rule 31 | Beware that if you join data from a table at training and serving time, the data in the table may change. | GATE | L13 | D05-11 |
| Rule 32 | Re-use code between your training pipeline and your serving pipeline whenever possible. | GATE | L13 | D05-10 |
| Rule 33 | If you produce a model based on the data until January 5th, test the model on the data from January 6th and after. | GATE | L06 | D06-12 |
| Rule 34 | In binary classification for filtering (such as spam detection or determining interesting emails), make small short-term sacrifices in performance for very clean data. | REVIEW | L09 | D06-26 |
| Rule 35 | Beware of the inherent skew in ranking problems. | GATE | L16 | D06-11 |
| Rule 36 | Avoid feedback loops with positional features. | GATE | L16 | D06-09, D07-10 |
| Rule 37 | Measure Training/Serving Skew. | GATE | L24 | D05-11 |
| Rule 38 | Don’t waste time on new features if unaligned objectives have become the issue. | REVIEW | L25 | D06-26 |
| Rule 39 | Launch decisions are a proxy for long-term product goals. | REVIEW | L23 | D06-13 |
| Rule 40 | Keep ensembles simple. | GATE | L12 | D06-26 |
| Rule 41 | When performance plateaus, look for qualitatively new sources of information to add rather than refining existing signals. | GUIDANCE | L25 | D06-26 |
| Rule 42 | Don’t expect diversity, personalization, or relevance to be as correlated with popularity as you think they are. | GATE | L08 | D06-10 |
| Rule 43 | Your friends tend to be the same across different products. Your interests tend not to be. | GUIDANCE | L01 | D06-26 |
