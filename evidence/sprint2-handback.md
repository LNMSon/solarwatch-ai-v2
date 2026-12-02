# Sprint 2: empirical handback

**Post-review correction:** Consult [the owner report](sprint2-owner-review.md) for the superseding native-v1 denominator, available-cohort stress, full intervals and revised scheduler. The original holdout and issuance receipts remain unchanged.

**Retrospective holdout gate: passed. Prospective skill: not established.** The local executable bundle was selected without test metrics. Reported validation differences between the blend and its component learners do not establish a statistically supported test advantage over either component.

## Acquisition and cohorts

2024-01-01 through 2026-10-31 inclusive: 34 months, 1,035 science days and 1,022 accepted edited daily reports. The 13 failed catalogue days are not negatives. Selected 462 G16 days, then 573 G19; G18 was independently schema-probed, not spliced into a day. See `sprint2-qualified-inputs.log`, `sprint2-manifest.json.gz` and `sprint2-splits.json` for individual failures, hashes, source switches and monthly coverage. Science products and edited reports can be revised; labels are reported onsets, not proof of an exhaustive census. A 1-day G19 operational overlap is not SWPC as-of parity.

|Split (UTC half-open)|Scheduled|Past eligible|Scored|Positive issues|Paired scored|Scored distinct onsets / episodes|
|---|---:|---:|---:|---:|---:|---:|
|2024-01-01 – 2025-11-01|16050|15488|12809|3794|12679|1114 / 135|
|2025-11-01 – 2026-04-01|3546|3409|2918|398|2911|126 / 31|
|2026-04-01 – 2026-11-01|5058|4839|4199|487|4182|127 / 28|

Using `[t−24h,t)` history and `(t,t+6h]` onsets, all touched-day catalogues + 361 future B minutes. A 48-hour additional embargo exceeds the already disjoint windows; the independent audit checked actual episode and window separation.

## Matched locked holdout

|Model|Brier|95% paired-block Brier interval|BSS climo / persist|AP|ROC|Bias|ECE|Precision / recall / F1|TP / FP / TN / FN|
|---|---:|---|---|---:|---:|---:|---:|---|---|
|climatology|0.135199|0.11753 / 0.15683|0.0000 / -0.1112|0.1165|0.5000|0.1797|0.1797|0.11645145863223338 / 1.0000 / 0.2086|487 / 3695 / 0 / 0|
|persistence|0.121671|0.10410 / 0.14238|0.1001 / 0.0000|0.1803|0.5694|0.1569|0.1569|0.5202702702702703 / 0.1581 / 0.2425|77 / 71 / 3624 / 410|
|v1_frozen|0.089375|0.06394 / 0.11619|0.3389 / 0.2654|0.3570|0.7835|0.0172|0.0332|0.48286604361370716 / 0.3183 / 0.3837|155 / 166 / 3529 / 332|
|v1_refit|0.086691|0.06109 / 0.11280|0.3588 / 0.2875|0.3820|0.8062|-0.0145|0.0198|0.452970297029703 / 0.3758 / 0.4108|183 / 221 / 3474 / 304|
|tree|0.082093|0.05738 / 0.10771|0.3928 / 0.3253|0.4950|0.8284|-0.0321|0.0321|0.5925925925925926 / 0.2957 / 0.3945|144 / 99 / 3596 / 343|
|tcn|0.081075|0.05645 / 0.10686|0.4003 / 0.3337|0.4936|0.8416|-0.0315|0.0315|0.5928338762214984 / 0.3737 / 0.4584|182 / 125 / 3570 / 305|
|blend25|0.081535|not computed (unchosen blend)|0.3969 / 0.3299|0.4989|0.8344|-0.0325|0.0328|0.6051660516605166 / 0.3368 / 0.4327|164 / 107 / 3588 / 323|
|blend50|0.081182|not computed (unchosen blend)|0.3995 / 0.3328|0.5005|0.8377|-0.0325|0.0325|0.6037735849056604 / 0.3285 / 0.4255|160 / 105 / 3590 / 327|
|blend75|0.081023|0.05634 / 0.10641|0.4007 / 0.3341|0.4990|0.8400|-0.0321|0.0321|0.6375545851528385 / 0.2998 / 0.4078|146 / 83 / 3612 / 341|

The primary comparisons use 4,182 matched rows (487 positive). Candidate-native: 4,199 scored, Brier 0.080725, bias −0.031777, 4,839 issued / 5,058 scheduled; v1 issued 4,815 on the B-eligible grid. Every defined metric interval for the prespecified baselines, component learners and selected blend is in `sprint2-holdout.json`, alongside reliability bins. The percentile intervals are paired seven-day resamples, not independent-hour intervals.

Candidate minus baseline paired Brier 95% CI:
- climatology: [-0.064030, -0.045180]
- persistence: [-0.048774, -0.033000]
- v1_refit: [-0.008494, -0.002865]
- v1_frozen: [-0.012680, -0.004611]
- tree: [-0.002490, 0.000376]
- tcn: [-0.000600, 0.000392]
- blend75: [0.000000, 0.000000]

## Crossed raw-signal perturbations

A scaled ±36.47%, B ±2%, with or without deterministic independent 50% A-minute dropout. Recomputed features; denominators and matched/native deltas are in `sprint2-holdout.json`. A 60-consecutive-pair model has **zero** issuances under this dropout realization: its scores and matched score differences are undefined, not zero.

- B ×0.98: native ΔBrier +0.000264, Δbias -0.001704; 4839 / 4839 issued. A changes leave the candidate unchanged for a fixed B scale.
- B ×1.02: native ΔBrier -0.000234, Δbias +0.001767; 4839 / 4839 issued. A changes leave the candidate unchanged for a fixed B scale.

## Export and live contract

blend75: 75% TCN, remainder tree, validation F1 cutoff 0.300418370. Three CUDA bf16 seeds on NVIDIA GeForce RTX 5060 Ti, fit 20.45s, peak allocated 178,417,152 B. CPU warm model runtime: 0.391 / 0.421 ms p50/p95, 794,400 B bundle. Tree error 0.0; largest TCN logit error 1.43e-06. These timings exclude fetch, feature extraction and UI. The `scripts.audit_model_card` independent CPU replay agreed on all scored rows.

Clock and XRS probes: `sprint2-xrs-probe.json`, `sprint2-revisions.json`, `sprint2-first-ingest.log`, `sprint2-operational-gate.log`. The 09:17:22Z probe saw valid B samples of 12/15, 57/60, 1436/1440 in 1d; 11/15, 56/60, 1435/1440 in 7d. Paired counts: 0/15, 25/60, 138/1440 for both. Independent 09:21:17Z ingestion selected 7d (latest 09:18Z); B 12/15, 57/60, 1436/1440 vs paired 0/15, 21/60, 138/1440. No raw historical evidence was inferred from these probes.

The 09:45Z off-hour run correctly abstained; its seven-day retrospective pass issued 150 rows, skipped 18 sparse histories, and scored 133 correct negatives while 17 remained pending. This quiet backfill is not operational skill. The immutable issued fields, separate reconciliation timestamps and input receipts are in `frontend/public/fallback-live/forecast-ledger.json`. `sprint2-prospective.json` records the bounded hour-boundary attempt separately.

Reproduce: `python -m pipeline.ingest --out data/live`, `python -m pipeline.infer_and_verify --live-dir data/live`, optional `python -m pipeline.backfill_recent --live-dir data/live`, `pytest pipeline/tests`, and from `frontend/`: `npx tsc --noEmit`, `npm run geometry`, `npm run build`. See `sprint2-pytest.log`, `sprint2-frontend.log`, `sprint2-independent-card-audit.json`, and the two local bare-publisher receipts. No public push, remote configuration or scheduler activation.

Limits: no multi-episode prospective validation; as-of production distribution is not known from one operational archive comparison; secondary unselected blend variants have point metrics rather than their own bootstrap intervals. CPU latency is hardware-specific. The current 15-min workflow ingests and immediately infers, so a delayed/post-hour receipt does not qualify for prospective issuance. Real-time collection timed before the hour is necessary. Data sources are not cryptographically attested; rolling publication CAS is not tamper-proof storage.
