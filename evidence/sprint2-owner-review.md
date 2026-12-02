# SolarWatch Sprint 2 — owner review disposition

**Accept the unchanged frozen four-reference retrospective promotion. Do not infer prospective skill.** One genuine local issue remains pending; no other prospective issuance was created. No training, recalibration, threshold or blend selection, holdout unlock, remote action, activation or deployment. The original [independent review](sprint2-independent-review.md) is preserved verbatim. This supplement supersedes the cohort, CI and scheduler statements in the [initial handback](sprint2-handback.md), not its recorded predictions.

## What changed in the scientific result

All 5,058 scheduled hours, including the candidate-ineligible ones, were revisited with the frozen minute stream, catalogue receipts, report-onset/361-minute observability rule, episode purges, and immutable estimator hashes. All labels on previously retained rows must match exactly; the 16 additional v1 scores are from the disjoint v1-only histories, not revised outcomes. Both v1 variants require 60 consecutive valid A/B pairs, independent of the candidate's 24-hour coverage gate. The original climatology and fitted persistence benchmark retain their declared B-grid evaluation policy (not universal service uptime); for v1-native BSS their frozen rates are evaluated on that v1 cohort. Matched “eligible” is the intersection before label qualification, not each model's total. Costs, feature order, weights and thresholds remain as in the original card/bundle. Climatology and persistence are probabilistic references, not counted as external forecasts.

- Candidate: 4,839/5,058 coverage-eligible; 4,838 also pass the latest-B test. 2026-09-08 15:00Z was stale and not scorable, so neither the 4,199 scored hours nor the Brier changes. These numbers cannot establish when SWPC delivered the data. True native v1: 4,831/5,058 with inputs, 4,198 with observable outcomes; the original B-conditioned native figures were 4,815 and 4,182.
- The original matched 4,182 rows/487 positive hours represent 127 onsets in 28 episodes. Episodes 179, 189 and 190 cross matched block edges. The percentile CIs use 1,000 joint seven-day resamples, seed 4201, anchored at the first matched scored time. Native resampling includes blocks with any native scored hours; native *paired differences* use the actual intersection with the champion, not subtraction of marginal native scores. Blocks are a dependence adjustment, not proof of independent physical events. Undefined per-replicate metrics are excluded.
- Tree/TCN early stopping, calibration, blend selection and threshold selection reuse validation. Near-zero validation bias is not independent evidence. Held-out bias around −0.032 passes the ±0.05 gate but does not establish calibration in every risk band or future domain. All four matched upper bounds remain below zero; comparisons against either component and both alternate blends include zero.
- The validation lock and first holdout are in the same original commit; input guards, hashes and masked train/validation execution support the sequence, but are **not independently timestamped preregistration**. There was no exact score tie. For a future experiment an exact tie now follows explicit simplicity order: tree, TCN, then blend grid order.
- Raw manifest: 2,070 records, **2,057 verified file hashes**, 13 failed catalogues; missing days are unknown. Of 1,035 science days 462 are G16 and 573 G19; G18 was only probed. A single G19 archived spacecraft-day of 1,357 common timestamps per band does not establish SWPC as-of equivalence or insensitivity to distribution shift. Recorded fit: RTX 5060 Ti SM12, CUDA bf16, three seeds, 20.45 s, 178,417,152 peak allocated bytes. Unchanged 794,400-byte ensemble, model-only CPU warm p50/p95 0.391/0.421 ms.

## Frozen scorecard

### Matched (counts are retrospective)

|Model|Eligible / scored / positive|Brier [95% CI]|Signed bias|BSS vs climate / persistence|AP / ROC|Precision / recall / F1|TP / FP / TN / FN|Candidate minus model Brier [95% paired CI]|
|---|---:|---|---:|---|---|---|---|---|
|climatology|4815 / 4182 / 487|0.135199 [+0.117531, +0.156828]|+0.179747|0.00000 / -0.11119|0.11645 / 0.50000|0.11645 / 1.00000 / 0.20861|487 / 3695 / 0 / 0|[-0.064030, -0.045180]|
|persistence|4815 / 4182 / 487|0.121671 [+0.104097, +0.142379]|+0.156950|0.10006 / 0.00000|0.18030 / 0.56945|0.52027 / 0.15811 / 0.24252|77 / 71 / 3624 / 410|[-0.048774, -0.033000]|
|v1_frozen|4815 / 4182 / 487|0.089375 [+0.063939, +0.116186]|+0.017175|0.33894 / 0.26544|0.35697 / 0.78353|0.48287 / 0.31828 / 0.38366|155 / 166 / 3529 / 332|[-0.012680, -0.004611]|
|v1_refit|4815 / 4182 / 487|0.086691 [+0.061089, +0.112803]|-0.014537|0.35879 / 0.28749|0.38203 / 0.80624|0.45297 / 0.37577 / 0.41077|183 / 221 / 3474 / 304|[-0.008494, -0.002865]|
|tree|4815 / 4182 / 487|0.082093 [+0.057375, +0.107710]|-0.032095|0.39280 / 0.32528|0.49499 / 0.82835|0.59259 / 0.29569 / 0.39452|144 / 99 / 3596 / 343|[-0.002490, +0.000376]|
|tcn|4815 / 4182 / 487|0.081075 [+0.056447, +0.106861]|-0.031452|0.40033 / 0.33366|0.49360 / 0.84161|0.59283 / 0.37372 / 0.45844|182 / 125 / 3570 / 305|[-0.000600, +0.000392]|
|blend25|4815 / 4182 / 487|0.081535 [+0.056822, +0.106854]|-0.032482|0.39693 / 0.32987|0.49888 / 0.83436|0.60517 / 0.33676 / 0.43272|164 / 107 / 3588 / 323|[-0.001420, +0.000429]|
|blend50|4815 / 4182 / 487|0.081182 [+0.056469, +0.106497]|-0.032506|0.39954 / 0.33277|0.50052 / 0.83770|0.60377 / 0.32854 / 0.42553|160 / 105 / 3590 / 327|[-0.000608, +0.000314]|
|blend75|4815 / 4182 / 487|0.081023 [+0.056338, +0.106415]|-0.032129|0.40071 / 0.33408|0.49899 / 0.83998|0.63755 / 0.29979 / 0.40782|146 / 83 / 3612 / 341|[+0.000000, +0.000000]|

### Native (counts are retrospective)

|Model|Eligible / scored / positive|Brier [95% CI]|Signed bias|BSS vs climate / persistence|AP / ROC|Precision / recall / F1|TP / FP / TN / FN|Candidate minus model Brier [95% paired CI]|
|---|---:|---|---:|---|---|---|---|---|
|climatology|4839 / 4199 / 487|0.135007 [+0.117406, +0.156553]|+0.180218|0.00000 / -0.11160|0.11598 / 0.50000|0.11598 / 1.00000 / 0.20785|487 / 3712 / 0 / 0|[-0.064055, -0.045299]|
|persistence|4839 / 4199 / 487|0.121453 [+0.103955, +0.142034]|+0.157370|0.10039 / 0.00000|0.17990 / 0.56949|0.52027 / 0.15811 / 0.24252|77 / 71 / 3641 / 410|[-0.048829, -0.033097]|
|v1_frozen|4831 / 4198 / 487|0.089107 [+0.063886, +0.116175]|+0.017613|0.34004 / 0.26641|0.35631 / 0.78318|0.48137 / 0.31828 / 0.38319|155 / 167 / 3544 / 332|[-0.012680, -0.004611]|
|v1_refit|4831 / 4198 / 487|0.086388 [+0.060649, +0.112340]|-0.014200|0.36018 / 0.28879|0.38166 / 0.80628|0.45297 / 0.37577 / 0.41077|183 / 221 / 3490 / 304|[-0.008494, -0.002865]|
|tree|4839 / 4199 / 487|0.081799 [+0.057077, +0.107247]|-0.031702|0.39411 / 0.32650|0.49409 / 0.82843|0.59016 / 0.29569 / 0.39398|144 / 100 / 3612 / 343|[-0.002491, +0.000368]|
|tcn|4839 / 4199 / 487|0.080773 [+0.056212, +0.106533]|-0.031113|0.40171 / 0.33494|0.49302 / 0.84182|0.59283 / 0.37372 / 0.45844|182 / 125 / 3587 / 305|[-0.000595, +0.000393]|
|blend25|4839 / 4199 / 487|0.081240 [+0.056594, +0.106362]|-0.032103|0.39826 / 0.33111|0.49806 / 0.83449|0.60294 / 0.33676 / 0.43215|164 / 108 / 3604 / 323|[-0.001419, +0.000425]|
|blend50|4839 / 4199 / 487|0.080885 [+0.056239, +0.106046]|-0.032141|0.40088 / 0.33402|0.49980 / 0.83786|0.60377 / 0.32854 / 0.42553|160 / 105 / 3607 / 327|[-0.000607, +0.000310]|
|blend75|4839 / 4199 / 487|0.080725 [+0.056105, +0.106008]|-0.031777|0.40207 / 0.33535|0.49835 / 0.84017|0.63755 / 0.29979 / 0.40782|146 / 83 / 3629 / 341|[+0.000000, +0.000000]|

The [machine-readable supplement](sprint2-supplement.json) and [production card](../ml/artifacts/production/model_card.json) contain all 252 per-metric intervals (14 metrics × 9 models × 2 cohorts), plus 18 paired intervals. `intervals.metric` uses `matched/<metric>` or `native/<metric>`. The original holdout JSON is historical evidence; read the supplement for corrected fields. Ten matched reliability bins per model and training-gain feature importance remain unchanged.

## Crossed stress, fixed labels

Eight perturbations: A ×0.6353/1.3647, B ×0.98/1.02, with/without the same seeded independent 50% A-minute dropout. The available denominator is **5,058 scheduled hours**, including v1-only rows. Without dropout, v1 eligibility/scored is 4,831/4,198 and candidate eligibility/scored is 4,839/4,199. With dropout v1 is 0/0, not a zero Brier; the candidate is unchanged by A. The matched input denominator is 4,815 without dropout and zero with dropout. Candidate component stress predictions are reused only where the original raw-B replay already covered exactly the same cohort. These simulations are not prospective skill.

|A×|B×|Model (available, no dropout)|ΔBrier|Δbias|
|---:|---:|---|---:|---:|
|0.6353|0.98|v1_refit|-0.00024408|+0.00682192|
|0.6353|0.98|v1_frozen|+0.00096686|-0.03085213|
|0.6353|0.98|blend75|+0.00026376|-0.00170399|
|1.3647|0.98|v1_refit|+0.00055652|-0.00899094|
|1.3647|0.98|v1_frozen|+0.00097773|+0.02479623|
|1.3647|0.98|blend75|+0.00026376|-0.00170399|
|0.6353|1.02|v1_refit|-0.00033761|+0.01290387|
|0.6353|1.02|v1_frozen|+0.00093785|-0.03045044|
|0.6353|1.02|blend75|-0.00023420|+0.00176659|
|1.3647|1.02|v1_refit|+0.00019332|-0.00365522|
|1.3647|1.02|v1_frozen|+0.00101808|+0.02537124|
|1.3647|1.02|blend75|-0.00023420|+0.00176659|

## Operations and evidence boundary

Dedicated :53 UTC path captures actual job start, waits on one runner to T−75 s, ingests real inputs and waits for T. Admission requires pre-hour generation and retrieval, freshness, valid B coverage and completion strictly before T+60 s. Workflow delays outside the window cannot produce a late issue. Quarter-hour/manual jobs refresh observations and reconcile without issuing; they preserve the already recorded current-hour forecast. Local isolated branch tests exercise nominal, delayed collection, delayed setup, absent valid data, observation-only and same-hour replay. Publisher enforces receipt replay, ledger successor checks and expected-ref lease, not permanent raw storage or time attestation. GitHub scheduling, queue delay, remote branch policies and external deployment were not tested.

The only real issue: 10:00:00Z target, 09:55 latest B, 09:59:16 retrieval, 09:59:18 generation, 10:00:01 completion, probability 0.06496633398659798, no alert; 56/60 and 1,435/1,440 B minutes. One pending prospective row, 150 retrospective rows (133 correct negatives, 17 pending). The updated card is metadata only; its bytes supersede the old card hash in the historical issuance receipt, not the snapshot, input buffer, forecast or ledger hashes. New integration refresh is observation/reconciliation, **not** proof of a second issuance or a GitHub run.

## TypeScript contract and verification

[TypeScript definitions](../frontend/src/types/solarwatch.ts) and [closed wire specification](../frontend/src/types/wire.json) are unchanged. Runtime guards reject invalid clocks, digest, source, key uniqueness/order, retention, inconsistent outcome or mode counts. The client binds a displayed `ok` forecast to the same-origin current-hour ledger entry and qualified card; it does not replay model outputs or validate prior-ledger continuity. The publisher owns those checks. The client validates snapshot-level fields alone when no forecast was issued.

```typescript
export type ForecastStatus = "ok" | "abstained" | "unavailable";
export type Risk = "Low" | "Elevated" | "High";
export type Decision = "alert" | "no_alert";
export type Mode = "prospective" | "backfill";
export type Outcome = "pending" | "unscorable" | "hit" | "miss" | "false_alarm" | "correct_negative";
export type Qualification = "qualified" | "evaluated_but_rejected" | "not_evaluated";
export interface Forecast {
  status: ForecastStatus;
  reason: string | null;
  model_version: string | null;
  issue_time: string | null;
  issued_at: string | null;
  latest_input: string | null;
  input_fetched_at: string | null;
  input_sha256: string | null;
  source: string | null;
  count_1h: number;
  count_24h: number;
  probability: number | null;
  lower: number | null;
  upper: number | null;
  threshold: number | null;
  classification: Decision | null;
  risk: Risk | null;
  drivers: Driver[];
}
export interface LedgerEntry {
  mode: Mode;
  forecast: Forecast;
  outcome: Outcome;
  reconciled_at: string | null;
  evidence_sha256: string | null;
}
export interface ForecastLedger {
  generated_at_utc: string;
  entries: LedgerEntry[];
  summaries: Summary[];
}
export interface ModelCard {
  status: Qualification;
  candidate: string | null;
  active_version: string | null;
  target: string;
  coverage: string;
  split_policy: string;
  holdout_policy: string;
  uncertainty: string;
  limitations: string;
  evidence: EvidenceFile[];
  feature_count: number;
  sequence_channels: string[];
  splits: Partition[];
  metrics: Score[];
  intervals: Interval[];
  reliability: Reliability[];
  stress: Stress[];
  importance: Driver[];
  threshold: number | null;
  runtime_bytes: number | null;
  cpu_p95_ms: number | null;
}
```

Exact nested types (`Driver`, `Summary`, `Score`, `Interval`, `Stress`, etc.) are in the linked definitions and hashed below. Reproduce from this checkout and the retained dataset: `OPENBLAS_NUM_THREADS=1 python -m ml.supplement`, `python -m ml.supplement_card`, `python -m scripts.audit_model_card`. Neither fitting nor unlocking is part of this path. See [input/output SHA-256 list](sprint2-recheck.sha256), [card replay](sprint2-reviewed-card-audit.json), [live ingest](sprint2-reviewed-ingest.log), [live inference](sprint2-reviewed-infer.log), [pytest](sprint2-reviewed-pytest.log) and [frontend checks](sprint2-reviewed-frontend.log). Browser inspection rendered the saved 6.5% Low issue only after loading its ledger and card. No legacy project files changed.
