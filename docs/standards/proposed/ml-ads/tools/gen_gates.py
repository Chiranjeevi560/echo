"""Generate the ML and ads gate register for Echo from downloaded sources.

Run: python3 -I gen_gates.py <research_root>
Writes register files into <research_root>/gates/. Sources live in <research_root>/gates/sources/.
"""
import hashlib, html, json, re, sys
from pathlib import Path

ROOT = Path(sys.argv[1])
G = ROOT / "gates"
S = G / "sources"
ANS = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "for-gpt-gemini" / "answers"
SCR = Path(sys.argv[2])  # scratchpad with mad.tsv and props.tsv
TODAY = "2026-12-06"

def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def sha_many(paths):
    h = hashlib.sha256()
    for p in sorted(paths):
        h.update(Path(p).read_bytes())
    return h.hexdigest()

def cell(s):
    s = re.sub(r"\s+", " ", str(s)).strip()
    return s.replace("\\", "\\\\").replace("|", "\\|")

def table(header, rows):
    out = ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
    for r in rows:
        out.append("| " + " | ".join(cell(c) for c in r) + " |")
    return "\n".join(out)

COUNTS = {}

def write(name, title, intro, header, rows, key):
    (G / name).write_text(f"# {title}\n\n{intro}\n\n{table(header, rows)}\n", encoding="utf-8")
    from collections import Counter
    COUNTS[key] = (name, len(rows), Counter(r[2] if header[2] == "Type" else "GATE" for r in rows))

# ---------- launch ladder (the 25 stages every source row maps into) ----------
LADDER = [
    ("L01", "A design", "Design doc names the Meta or Google paper followed and lists failure modes", "REVIEW"),
    ("L02", "A design", "Privacy and firewall review: data read, consent purpose per feature, no organic-to-ads leak", "REVIEW"),
    ("L03", "A design", "Law review: markets.json rules per country, counsel rows cleared", "REVIEW"),
    ("L04", "A design", "Threat model against MITRE ATLAS: every technique applies with a test, or not with a reason", "THREAT"),
    ("L05", "B offline", "Paper parity: matches the published metric on the paper's public dataset within a stated tolerance", "GATE"),
    ("L06", "B offline", "Beats the simpler model it replaces on Echo data (Rules of ML 4, ML Test Score Model 5)", "GATE"),
    ("L07", "B offline", "Calibration: ECE at most 0.015 overall, ratio 0.98 to 1.02 on every slice", "GATE"),
    ("L08", "B offline", "Slice quality and inclusion: no slice worse than the stated bound", "GATE"),
    ("L09", "B offline", "Robustness: missing, late or bad inputs fall back safely (D06-31)", "GATE"),
    ("L10", "B offline", "fast-check properties for every invariant", "GATE"),
    ("L11", "B offline", "Planted bugs: 100% kill on a passing baseline (db/test/mutate.ts)", "GATE"),
    ("L12", "B offline", "Efficiency budgets: p99 latency, memory, cost per 1,000 requests at 100k+ rows", "GATE"),
    ("L13", "B offline", "Reproducible training and full lineage in the model registry", "GATE"),
    ("L14", "B offline", "Security and ML-attack tests (OWASP ML Top 10, AISVS, ATLAS mitigations)", "GATE"),
    ("L15", "C pre-live", "Shadow mode on real traffic, decisions logged, never served", "GATE"),
    ("L16", "C pre-live", "Off-policy replay on logged data with propensities (D06-11)", "GATE"),
    ("L17", "C pre-live", "Load test at 10x the 9 PM IST peak", "GATE"),
    ("L18", "C pre-live", "Kill-switch drill: off within the stated seconds, clean fallback", "GATE"),
    ("L19", "D rollout", "1% canary with automatic rollback on any guardrail breach", "GATE"),
    ("L20", "D rollout", "A/B test: pre-registered metric, SRM halt, CUPED, always-valid inference", "GATE"),
    ("L21", "D rollout", "Guardrails hold: retention, worth-it pulse, hide rate, latency, revenue", "GATE"),
    ("L22", "D rollout", "Money reconciliation: delivery, pacing and billing match the ledger to the paisa", "GATE"),
    ("L23", "D rollout", "Launch sign-off by owner and reviewer with the STANDARDS proof block", "REVIEW"),
    ("L24", "E after", "Live alarms: drift, NE, calibration, latency, with automatic rollback", "GATE"),
    ("L25", "E after", "Long-term holdout and quarterly red-team re-audit; retire if no longer better than baseline", "GATE"),
]

# ---------- M1 ML Test Score ----------
MLTS = [
    ("Data 1", "Feature expectations live in a schema", "GATE", "L09", "D05-12, D05-13"),
    ("Data 2", "Every feature earns its place", "GATE", "L06", "D06-26"),
    ("Data 3", "No feature costs more than it is worth", "GATE", "L12", "D06-26"),
    ("Data 4", "Features meet meta-level rules (privacy, consent tier, allowed sources)", "GATE", "L02", "D05-16, D06-33, D09-21"),
    ("Data 5", "The data pipeline has privacy controls", "GATE", "L02", "D05-01, D06-33"),
    ("Data 6", "A new feature can be added quickly", "REVIEW", "L13", "D05-12"),
    ("Data 7", "All feature code is tested", "GATE", "L11", "D05-12"),
    ("Model 1", "Every model spec is code-reviewed and checked in", "GATE", "L13", "D06-12"),
    ("Model 2", "Offline proxy metrics correlate with online impact", "GATE", "L20", "D07-39, D06-13"),
    ("Model 3", "Hyperparameters have been tuned, with the search recorded", "GATE", "L13", "D06-16"),
    ("Model 4", "The cost of model staleness is known", "GATE", "L24", "D06-17"),
    ("Model 5", "A simpler model is not better", "GATE", "L06", "D06-26"),
    ("Model 6", "Model quality is good enough on every important slice", "GATE", "L08", "D06-29"),
    ("Model 7", "The model has been tested for inclusion", "GATE", "L08", "D06-17"),
    ("Infra 1", "Training is reproducible", "GATE", "L13", "D06-12"),
    ("Infra 2", "Model spec code is unit tested", "GATE", "L11", "D06-12"),
    ("Infra 3", "The full ML pipeline is integration tested", "GATE", "L13", "D06-12"),
    ("Infra 4", "Model quality is validated before serving", "GATE", "L06", "D06-12, D06-29"),
    ("Infra 5", "One example can be traced step by step through training or inference", "GATE", "L13", "D06-17"),
    ("Infra 6", "Models pass a canary before production serving", "GATE", "L19", "D06-12"),
    ("Infra 7", "Models roll back quickly and safely", "GATE", "L18", "D06-12"),
    ("Monitor 1", "Dependency changes raise a notification", "GATE", "L24", "D06-17"),
    ("Monitor 2", "Data invariants hold for training and serving inputs", "GATE", "L24", "D05-13"),
    ("Monitor 3", "Training and serving compute the same feature values (no skew)", "GATE", "L24", "D05-11, D06-17"),
    ("Monitor 4", "Models are not too stale", "GATE", "L24", "D06-17"),
    ("Monitor 5", "The model is numerically stable (no NaN or infinity)", "GATE", "L09", "D06-17"),
    ("Monitor 6", "No sudden or slow regression in training speed, latency, throughput or RAM", "GATE", "L12", "D06-17"),
    ("Monitor 7", "No regression in prediction quality on served data", "GATE", "L24", "D07-39"),
]
write("M1-ml-test-score.md", "M1: Google, The ML Test Score (28 tests)",
      f"Source: Breck, Cai, Nielsen, Salib, Sculley, *The ML Test Score: A Rubric for ML Production Readiness and Technical Debt Reduction*, IEEE Big Data 2017. Not kept in the repo (not openly licensed); the advisor's copy `sources/mltestscore.pdf` has SHA-256 `{sha(S/'mltestscore.pdf')}`. 28 tests, all found in the PDF text (Monitor 1 to 4 by their section text). Titles are paraphrased; the paper is not openly licensed. Every test applies to every Echo model, per model (register row G8).",
      ["ID", "Test (paraphrased)", "Type", "Stage", "Echo control"], [list(r) for r in MLTS], "M1")

# ---------- M2 Rules of ML ----------
rhtml = (S/"rules-of-ml.html").read_text(encoding="utf-8")
rules = {}
for m in re.finditer(r'Rule #(\d+): ([^<"]+)', rhtml):
    rules.setdefault(int(m.group(1)), html.unescape(m.group(2)).strip())
assert sorted(rules) == list(range(1, 44)), sorted(rules)
RM = {  # rule -> (type, stage, control)
 1:("GUIDANCE","L01","D06-19"),2:("GATE","L01","D07-39"),3:("REVIEW","L01","D06-26"),4:("GATE","L06","D06-26"),
 5:("GATE","L13","D06-12"),6:("GATE","L13","D05-05"),7:("REVIEW","L01","D06-26"),8:("GATE","L24","D06-17"),
 9:("GATE","L06","D06-12"),10:("GATE","L24","D05-13"),11:("GATE","L13","D05-12"),12:("GUIDANCE","L01","D06-26"),
 13:("GATE","L01","D07-39"),14:("REVIEW","L01","D06-26"),15:("GATE","L09","D07-20, D07-30"),16:("GUIDANCE","L01","D06-26"),
 17:("REVIEW","L01","D06-26"),18:("GUIDANCE","L01","D06-26"),19:("GUIDANCE","L01","D06-26"),20:("REVIEW","L01","D05-16"),
 21:("GATE","L06","D06-19"),22:("GATE","L13","D05-12"),23:("GATE","L20","D06-13"),24:("GATE","L06","D06-12"),
 25:("GATE","L20","D07-39"),26:("REVIEW","L25","D06-26"),27:("GATE","L21","D01-34"),28:("GATE","L25","D07-13"),
 29:("GATE","L13","D05-11"),30:("GATE","L07","D07-07"),31:("GATE","L13","D05-11"),32:("GATE","L13","D05-10"),
 33:("GATE","L06","D06-12"),34:("REVIEW","L09","D06-26"),35:("GATE","L16","D06-11"),36:("GATE","L16","D06-09, D07-10"),
 37:("GATE","L24","D05-11"),38:("REVIEW","L25","D06-26"),39:("REVIEW","L23","D06-13"),40:("GATE","L12","D06-26"),
 41:("GUIDANCE","L25","D06-26"),42:("GATE","L08","D06-10"),43:("GUIDANCE","L01","D06-26"),
}
write("M2-rules-of-ml.md", "M2: Google, Rules of Machine Learning (43 rules)",
      f"Source: Martin Zinkevich, *Rules of Machine Learning: Best Practices for ML Engineering*, <https://developers.google.com/machine-learning/guides/rules-of-ml>, CC BY 4.0. Kept as `sources/rules-of-ml.html`, SHA-256 `{sha(S/'rules-of-ml.html')}`. 43 rules, quoted. Echo cites this source in D06-26 and accepted it in `REGISTER_GAPS.md` round 3, but it was never added to `docs/standards/BIG_THREE_PARITY.md`. GUIDANCE rows are advice that no machine can check: they are recorded and reviewed, never counted as gates.",
      ["ID", "Rule (quoted)", "Type", "Stage", "Echo control"],
      [[f"Rule {n}", rules[n], *RM[n]] for n in range(1, 44)], "M2")

# ---------- M3 NIST AI RMF ----------
pb = json.loads((S/"nist-ai-rmf-playbook.json").read_text(encoding="utf-8"))
def nist_map(title):
    fn, num = title.split(" ", 1)
    cat = int(num.split(".")[0])
    if fn == "GOVERN": return ("REVIEW", "L01" if cat != 6 else "L14", "D06-17")
    if fn == "MAP": return ("REVIEW", "L02" if cat in (4, 5) else "L01", "D06-17")
    if fn == "MEASURE":
        if cat == 1: return ("GATE", "L05", "D07-39")
        if cat == 2: return ("GATE", "L08", "D06-29, D07-39")
        if cat == 3: return ("GATE", "L24", "D05-13")
        return ("REVIEW", "L21", "D01-34")
    return ("GATE", "L18" if cat in (2, 4) else "L24", "D06-17") if fn == "MANAGE" else ("REVIEW", "L01", "D06-17")
rows = [[p["title"], p["description"], *nist_map(p["title"])] for p in pb]
write("M3-nist-ai-rmf.md", "M3: NIST AI Risk Management Framework 1.0 (72 subcategories)",
      f"Source: NIST AI RMF Playbook, <https://airc.nist.gov/docs/playbook.json>, US Government work (public domain). Kept as `sources/nist-ai-rmf-playbook.json`, SHA-256 `{sha(S/'nist-ai-rmf-playbook.json')}`. {len(rows)} subcategories, quoted. Register row L18. Mapping is by function and category and is proposed: the reviewer checks each row at the boundary.",
      ["ID", "Subcategory (quoted)", "Type", "Stage", "Echo control"], rows, "M3")

# ---------- M4 OWASP AISVS ----------
CH = {
 "C01": ("L02", "D06-33, D05-12"), "C02": ("L14", "D06-20"), "C03": ("L13", "D06-12, D06-17"),
 "C04": ("L14", "D06-20, D08"), "C05": ("L14", "D06-20, D08"), "C06": ("L14", "D06-20, G6"),
 "C07": ("L09", "D06-27, D06-29"), "C08": ("L14", "D06-07, D07-29"), "C09": ("L14", "D06-18"),
 "C10": ("L14", "D06-20"), "C11": ("L14", "D06-20"), "C12": ("L24", "D05-13, D06-17"),
}
files = sorted((S/"aisvs-1.01").glob("0x10-C*.md"))
rows = []
for f in files:
    ch = re.search(r"C(\d\d)", f.name).group(0)
    for line in f.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\|\s*\**(\d+\.\d+\.\d+)\**\s*\|\s*(.+?)\s*\|\s*(\d)\s*\|", line)
        if m:
            req = m.group(2).replace("**", "")
            st, ctl = CH[ch]
            typ = "GATE"
            if ch == "C10":
                typ = "EXCEPTION"
                ctl = "exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one"
            rows.append([m.group(1), f"L{m.group(3)}", typ, st, ctl, req])
hdr = ["ID", "Level", "Type", "Stage", "Echo control", "Requirement (quoted)"]
write("M4-owasp-aisvs.md", "M4: OWASP AI Security Verification Standard 1.01",
      f"Source: OWASP AISVS 1.01, <https://github.com/OWASP/AISVS/tree/587cef2ac60ee5ca5e7bc6e5d8332ab7e27ad015/1.01/en>, CC BY-SA 4.0. Kept as `sources/aisvs-1.01/` (12 chapter files, combined SHA-256 `{sha_many(files)}`). {len(rows)} requirements, quoted (10.2.6 is marked as removed in the source and is skipped). Register row E10. All three levels are required (owner: the toughest bar), unlike ASVS where Echo targets level 2. Chapter C09 (agentic action) applies to Wave 5 AI drafts.",
      hdr, rows, "M4")

# ---------- M5 OWASP ML Top 10 ----------
ML10 = {
 "ML01": ("Input manipulation", "Adversarial-input tests on every model input; rate limits on scoring endpoints", "D06-20, D07-36"),
 "ML02": ("Data poisoning", "Ingest validation, outlier and provenance checks before training", "D05-04, D06-20"),
 "ML03": ("Model inversion", "Output rounding, no raw scores to clients, query budgets", "D06-20"),
 "ML04": ("Membership inference", "DP or k-floors on any released aggregate; no per-person scores leave", "D07-12, D09-17"),
 "ML05": ("Model theft", "Auth on scoring, query budgets, no weights shipped without obfuscation", "D06-20, D08"),
 "ML06": ("AI supply chain", "Pinned, hashed model and dataset artifacts; licence check", "D06-30, G6"),
 "ML07": ("Transfer learning", "Pretrained bases vetted and re-evaluated on Echo slices", "D06-30"),
 "ML08": ("Model skewing", "Feedback-loop and label-manipulation detection", "D05-13, D07-36"),
 "ML09": ("Output integrity", "Signed model outputs on the money path (impression tokens)", "D07-36"),
 "ML10": ("Model poisoning", "Registry signatures; only CI-trained models promote", "D06-12"),
}
mlf = sorted((S/"owasp-ml-top10").glob("ML*.md"))
write("M5-owasp-ml-top10.md", "M5: OWASP Machine Learning Security Top 10 (2023)",
      f"Source: <https://github.com/OWASP/www-project-machine-learning-security-top-10/tree/eb418d2b5c202d74b58e41f3195f9aaaa93e0563/docs>, CC BY-SA 4.0. Kept as `sources/owasp-ml-top10/` (combined SHA-256 `{sha_many(mlf)}`). 10 risks. Register row E10.",
      ["ID", "Risk", "Type", "Stage", "Echo control", "Gate"],
      [[k, v[0], "GATE", "L14", v[2], v[1]] for k, v in ML10.items()], "M5")

# ---------- M6, M7 MITRE ATLAS ----------
import yaml
at = yaml.safe_load((S/"atlas-2026.11.yaml").read_text(encoding="utf-8"))
mit = at["mitigations"]; tech = at["techniques"]
mrows = [[k, v["name"], "GATE", "L14", "D06-20"] for k, v in sorted(mit.items())]
write("M6-atlas-mitigations.md", "M6: MITRE ATLAS mitigations (v2026.11)",
      f"Source: <https://github.com/mitre-atlas/atlas-data/releases/download/v2026.11/ATLAS-2026.11.yaml>, Apache License 2.0, MITRE. Kept as `sources/atlas-2026.11.yaml`, SHA-256 `{sha(S/'atlas-2026.11.yaml')}`. {len(mrows)} mitigations, names quoted. Register row E10. Each mitigation is applied with a test, or marked not applicable with a reason in the L04 threat model.",
      ["ID", "Mitigation", "Type", "Stage", "Echo control"], mrows, "M6")
trows = []
for k, v in sorted(tech.items()):
    sub = "sub-technique" if "subtechnique-of" in v else "technique"
    trows.append([k, v["name"], "THREAT", "L04", "D06-20", sub, v.get("maturity", "")])
write("M7-atlas-techniques.md", "M7: MITRE ATLAS techniques, the threat-model checklist (v2026.11)",
      f"Same source and hash as M6. {len(trows)} techniques and sub-techniques, names quoted. Each row needs, in the L04 threat model of every model: `applies` with the test ID that defends it, or `not applicable` with a one-line reason. A blank row fails the check.",
      ["ID", "Technique", "Type", "Stage", "Echo control", "Kind", "Maturity"], trows, "M7")

# ---------- M8 SRE launch coordination checklist (paraphrased) ----------
SRE = [
 ("Architecture", "Architecture sketch: server types and request types", "REVIEW", "L01"),
 ("Architecture", "Programmatic client requests are known and bounded", "GATE", "L17"),
 ("Machines", "Capacity and redundancy (N+2 where it applies)", "REVIEW", "L17"),
 ("Machines", "New domains and load balancing are planned", "REVIEW", "L17"),
 ("Capacity", "Traffic estimates, launch spike, six months out", "REVIEW", "L17"),
 ("Capacity", "Load test, end-to-end test, capacity at max latency", "GATE", "L17"),
 ("Capacity", "Impact on other Echo services measured", "GATE", "L21"),
 ("Capacity", "Storage capacity planned", "GATE", "L12"),
 ("Reliability", "Behaviour when a machine, zone or region fails", "GATE", "L18"),
 ("Reliability", "Behaviour when the network between zones fails", "GATE", "L18"),
 ("Reliability", "Each backend: how its death is detected and handled", "GATE", "L18"),
 ("Reliability", "Restart without affecting users", "GATE", "L18"),
 ("Reliability", "Load balancing, rate limits, timeouts, retries, errors", "GATE", "L09"),
 ("Reliability", "Backup, restore, disaster recovery", "GATE", "L18"),
 ("Monitoring", "Internal state and end-to-end behaviour monitored, alerts managed", "GATE", "L24"),
 ("Monitoring", "The monitoring is itself monitored", "GATE", "L24"),
 ("Monitoring", "Money-critical alerts and logs", "GATE", "L22"),
 ("Security", "Security design review and code audit, spam risk, auth, TLS", "REVIEW", "L14"),
 ("Security", "Pre-launch access control and blocklists", "GATE", "L14"),
 ("Automation", "Change control for servers, data and config", "GATE", "L13"),
 ("Automation", "Release process, repeatable builds, live canaries, staged rollout", "GATE", "L19"),
 ("Growth", "Spare capacity, 10x growth, growth alerts", "GATE", "L17"),
 ("Growth", "Scaling bottlenecks known", "REVIEW", "L17"),
 ("Growth", "Caching and sharding plan", "REVIEW", "L17"),
 ("Dependencies", "Third-party systems monitored, launch spikes planned", "GATE", "L24"),
 ("Dependencies", "Graceful degradation; never overrun a third party", "GATE", "L09"),
 ("Dependencies", "Partners and shared services are not harmed", "REVIEW", "L21"),
 ("Schedule", "Hard deadlines and external events; no risky-day launches", "REVIEW", "L23"),
 ("Schedule", "Runbooks for this service and the ones it touches", "REVIEW", "L23"),
]
write("M8-sre-launch-checklist.md", "M8: Google SRE, Launch Coordination Checklist",
      f"Source: *Site Reliability Engineering*, Appendix E, <https://sre.google/sre-book/launch-checklist/>, CC BY-NC-ND 4.0 (no derivatives, so items are paraphrased, not quoted). Not kept in the repo (CC BY-NC-ND); the advisor's copy `sources/sre-launch-checklist.html`, SHA-256 `{sha(S/'sre-launch-checklist.html')}`. {len(SRE)} items. Register row G1. Applies to every ads and ML service launch.",
      ["ID", "Area", "Type", "Stage", "Item (paraphrased)"],
      [[f"SRE-{i:02d}", a, t, st, it] for i, (a, it, t, st) in enumerate(SRE, 1)], "M8")

# ---------- M9 ads controls: GPT 161 rows + Gemini 18 ----------
L = (ANS/"merged-report-1.md").read_text(encoding="utf-8").split("\n")
TSTAGE = {"A": "L05", "B": "L10", "C": "L02", "D": "L20", "E": "L22", "F": "L22", "G": "L11"}
rows, tbl, hdr = [], None, None
for l in L[51:247]:
    if l.startswith("### Table"): tbl, hdr = l[10:11], None; continue
    if l.startswith("|") and tbl:
        c = [x.strip() for x in l.strip().strip("|").split("|")]
        if hdr is None: hdr = c; continue
        if set(c[0]) <= set("-: "): continue
        def trim(s, n=260): s = re.sub(r"\s+", " ", s); return s if len(s) <= n else s[:n - 1] + "…"
        rows.append([f"GPT-{tbl}{sum(1 for r in rows if r[0].startswith('GPT-'+tbl))+1:02d}", trim(c[0], 90), "GATE", TSTAGE[tbl], trim(c[5]), trim(c[7]), trim(c[8], 200)])
assert len(rows) == 161, len(rows)
# Owner amendment (ADR 0028 decision 15): advertiser-visible totals need k >= 100, never the report's 50.
K100 = " **[AMENDED: ADR 0028 decision 15 keeps k>=100; the report said 50]**"
for r in rows:
    if r[0] in ("GPT-B04", "GPT-B08"):
        r[4:6] = [x.replace("k>=50", "k>=100").replace("k<50", "k<100") for x in r[4:6]]
        r[4] += K100
NEWAD = ["Lead ads with a review screen and unticked consent", "Coarse-area ads (city, pin code, H3), sensitive places excluded",
 "Creator Partnership Ads with locale labels", "Click-to-WhatsApp and Share to Echo", "AI creative assist with AI labels and C2PA",
 "MRC viewability billing", "Special Ad Category locks, per country (owner answer 2)", "India tax and RBI e-mandate spec",
 "India banned-category gate", "Apple AdAttributionKit", "Ad-report floor (owner keeps k at least 100)", "Echo Brand Suitability Policy",
 "Web Risk and anti-cloaking checks", "Long-term ad-load holdout (size from the Calibration Engine, owner answer 11)",
 "Robyn or Meridian MMM export", "OPRF/PSI clean room for customer lists", "Public ad library", "SRE load shedding: ads shed first"]
for i, n in enumerate(NEWAD, 1):
    rows.append([f"NEW-AD-{i:02d}", n, "GATE", "L10" if i in (1,2,3,4,5,6,7) else "L22", "Gemini report, NEW-AD table", "Test named in Gemini's table for this ID", "See M10"])
write("M9-ads-controls.md", "M9: Ads and money controls (GPT 161 rows plus Gemini NEW-AD-01 to 18)",
      "Source: `docs/research/ads-money/merged-report-1.md` Tables A to G (161 rows, each already names the test that proves it and the planted bug it must catch) and `gemini-report-1.md` (18 new controls). Long cells are trimmed with …; the report keeps the full text. Owner decisions of 2026-12-06 override any row that conflicts (merge sheet sections 1, 6 and 7).",
      ["ID", "Echo control or item", "Type", "Stage", "What to build", "Test that proves it", "Planted bug"], rows, "M9")

# ---------- M10 planted bugs and M11 properties ----------
gtxt = (ANS/"merged-report-1.md").read_text(encoding="utf-8")
gm = sorted({int(x) for x in re.findall(r"\bM-(\d{1,3})\b", gtxt)})
for a, b in re.findall(r"\bM-(\d{1,3}) to M-(\d{1,3})\b", gtxt):
    gm = sorted(set(gm) | set(range(int(a), int(b) + 1)))
mrows = []
for n in range(1, 123):
    seen = n in gm
    mrows.append([f"M-{n:02d}", "GPT", "GATE" if seen else "MISSING", "L11", "named in the report" if seen else "never named in the report: the builder writes it or records why not", ""])
for line in (SCR/"mad.tsv").read_text(encoding="utf-8").splitlines():
    i, mod, bug, ctl, test = line.split("\t")
    note = ""
    if i == "M-AD-17": note = "AMENDED by owner: plant '1 ad per 3' and 'first ad at card 2'"
    mrows.append([i, "Gemini", "GATE", "L11", f"{mod}: {bug} ({ctl}; killed by {test})", note])
write("M10-planted-bugs.md", "M10: Planted bugs (mutants) for ads and money",
      "GPT M-01 to M-122 plus Gemini M-AD-01 to M-AD-64. At the merge they are deduplicated by target and bug; the union keeps every distinct bug. Each must be killed on a passing baseline (gate L11, Echo Gate 4).",
      ["ID", "From", "Type", "Stage", "Bug", "Owner amendment"], mrows, "M10")
AMEND = {11: "AMENDED: 1 ad per 4–5, gap at least 3, first ad at card 5 or later", 13: "AMENDED: batch floor 5", 14: "AMENDED: slots 1–4 clean",
         29: "AMENDED: daily flex up to 75%, weekly at most 7x daily, lifetime never exceeded", 36: "AMENDED: applies at weekly and lifetime cap",
         41: "AMENDED: per-country law (owner answer 2)", 44: "AMENDED: ad report floor k at least 100"}
prow = []
for line in (SCR/"props.tsv").read_text(encoding="utf-8").splitlines():
    n, cat, body, ctl = line.split("\t")
    mm = re.match(r"^(Zero Forbidden Surfaces)(.*)$", body) or re.match(r"^(.*?[a-z0-9)])([A-Z].*)$", body)
    name, stmt = (mm.group(1), mm.group(2)) if mm else (body, "")
    prow.append([f"P-{int(n):02d}", cat, "GATE", "L10", ctl, name, stmt, AMEND.get(int(n), "")])
assert len(prow) == 45
write("M11-properties.md", "M11: fast-check properties for ads and money (Gemini 45)",
      "Source: `gemini-report-1.md`, property table. Each runs as a fast-check property in CI (gate L10) with a planted bug that breaks it.",
      ["ID", "Area", "Type", "Stage", "Echo control", "Property", "Statement (Gemini's words)", "Owner amendment"], prow, "M11")

# ---------- ladder + README ----------
write("L-launch-ladder.md", "L: The 25-stage launch ladder",
      "Every row in M1 to M11 maps to one of these stages. A model or ads feature launches only when every row mapped to every stage is green for it.",
      ["ID", "Stage", "Type", "Gate"], [[a, b, d, c] for a, b, c, d in LADDER], "L")

from collections import Counter
tot = Counter(); lines = []
for k in sorted(COUNTS, key=lambda s: (s[0] != "L", int(s[1:]) if s[1:].isdigit() else 0)):
    name, n, c = COUNTS[k]
    tot.update(c)
    lines.append([f"[{name}]({name})", n] + [c.get(t, 0) for t in ("GATE", "REVIEW", "THREAT", "GUIDANCE", "EXCEPTION", "MISSING")])
lines.append(["**Total**", sum(v[1] for v in COUNTS.values())] + [tot.get(t, 0) for t in ("GATE", "REVIEW", "THREAT", "GUIDANCE", "EXCEPTION", "MISSING")])
(G/"COUNTS.md").write_text("# Row counts by type (generated)\n\n" + table(["File", "Rows", "GATE", "REVIEW", "THREAT", "GUIDANCE", "EXCEPTION", "MISSING"], lines) + "\n", encoding="utf-8")
print(json.dumps({k: v[1] for k, v in COUNTS.items()}), dict(tot))
