# Heliograph · Solar Observatory

Heliograph opens with a near-Earth ultraviolet image from NOAA’s GOES SUVI instrument beside the space-weather bulletin. Choose a wavelength or rotate the separate April 2011 NASA map. Below the bulletin, select a planet in the calculated Solar System diagram to compare sunlight and light travel time with Earth.

The bulletin distinguishes conditions at capture from a forecast. It shows a six-hour M1+ flare probability **only when the issue, observations, ledger receipt and qualified model agree**. Otherwise it explains why no probability is available. Held-out model scores are retrospective evidence; a published issue is not itself a verified outcome.

**[Open Heliograph](https://heliograph-gamma.vercel.app/)** · Check the timestamp above the image or bulletin before interpreting it. The local archive shown below was saved on **2026-12-02 at 09:59:18 UTC**; it is not a current warning.

![The NOAA solar disk with its original caption, dated bulletin, six-hour outlook and NOAA scales](docs/screenshots/desktop-observatory.png)

The landing screenshot uses the bundled archive; the plate’s composite start, the bulletin capture, and the orbital diagram’s midnight calculation are separate clocks. The saved forecast is historical, not a live warning. [Mobile landing, 390 px](docs/screenshots/mobile-observatory.png) · [320 px](docs/screenshots/mobile-observatory-320.png).

| Mars in focus · desktop | Follow the light · mobile |
|---|---|
| ![Mars’s highlighted orbital path and the Earth–Mars sunlight comparison](docs/screenshots/desktop-mars-orbits.png) | ![Mars’s path, Play control and two light arrival times at 390 pixels](docs/screenshots/mobile-mars-orbits.png) |

**3D archive** wraps the historical April 2011 map around an interactive sphere; the NOAA view shows the whole raster and its original caption. In **Solar System**, drag to orbit, pinch to zoom, or use arrow keys, +/− and Home. Select a destination and play the electromagnetic wave: elapsed times and sunlight use physical distances, not the compressed display coordinates. Reduced-motion and WebGL-unavailable devices retain a static comparison. [Desktop model evidence](docs/screenshots/desktop-model-card.png).

## From measurement to screen

```mermaid
flowchart TD
  A[NOAA SWPC: GOES XRS 1d/7d, flare list, SUVI indices and plates] --> C[Collect observations with separate capture and retrieval clocks]
  B[NOAA SWPC: RTSW plasma and magnetic field, Kp, R/S/G scales, regions] --> C
  C --> D[Snapshot, 24h B-minute buffer, 7d verification context, WebP plates]
  D --> E[Scheduled or manual cycle: collect observations and reconcile outcomes]
  E --> F[Check for an existing prospective issue in this UTC hour]
  F --> G[If eligible, issue at actual completion; never backdate]
  E --> H[Validate snapshot, ledger continuity, receipt replay and frozen model card]
  G --> H
  H --> I[Publish a content-addressed edition and replace latest.json using the expected-ref lease]
  I --> J[Static app: verify members of one edition or identify the archived bulletin]
```

If one SUVI wavelength fails, its entry explains why. Other proven images, the telemetry, and the forecast record still publish; an older raster is never labeled as a new capture. Use **Instrument & Telemetry** for observational provenance and the **Forecast** view for the reported six-hour M1+ onset probability and subsequent scoring. **Solar System** is a separate calculation: its dated light times work without either bulletin source.

The candidate requests one off-peak cron (`7,22,37,52 * * * *` UTC); manual dispatch runs the same cycle. Neither trigger guarantees an issue or schedule delivery. At most one prospective forecast per UTC hour is admitted, with at least 48/60 and 1,008/1,440 valid B minutes and fresh input acquired before issuance. A delayed executor can issue at its actual instant, not retroactively at the hour. Off-hour forecast skill has not been measured. The SUVI clock is the composite start, wind plasma and magnetic clocks are independent, and Kp is a three-hour bin. This is not an official warning service.

## What was tested

**January 2024–October 2026:** 34 months, 1,035 science days (462 GOES-16 days in 2024–25; 573 GOES-19 days in 2025–26), 1,022 accepted edited reports and 13 missing/ambiguous catalogue days. GOES-18 was probed, not spliced into the training archive. The train/validation/holdout cohorts represent **135 / 31 / 28 episodes** (194 total) with a 48-hour embargo. The separate legacy v1 April holdout represented five episodes; that is not the size of v1’s entire dataset.

**Matched Sprint 2 holdout.** All nine rows use the same 4,182 scored hours out of 4,815 input-eligible hours: 487 positive hours, 127 distinct onsets and 28 episodes. Lower Brier is better; the interval is the paired seven-day-block 95% interval for champion minus reference Brier. These figures are not a service-uptime estimate.

| Estimator | Brier | Signed bias | AP | ROC AUC | Paired difference interval |
|---|---:|---:|---:|---:|---:|
| Climatology | 0.135199 | +0.179747 | 0.11645 | 0.50000 | [−0.064030, −0.045180] |
| Persistence | 0.121671 | +0.156950 | 0.18030 | 0.56945 | [−0.048774, −0.033000] |
| Frozen v1 | 0.089375 | +0.017175 | 0.35697 | 0.78353 | [−0.012680, −0.004611] |
| Refit v1 | 0.086691 | −0.014537 | 0.38203 | 0.80624 | [−0.008494, −0.002865] |
| Tree | 0.082093 | −0.032095 | 0.49499 | 0.82835 | [−0.002490, +0.000376] |
| Temporal convolution | 0.081075 | −0.031452 | 0.49360 | 0.84161 | [−0.000600, +0.000392] |
| 25% temporal blend | 0.081535 | −0.032482 | 0.49888 | 0.83436 | [−0.001420, +0.000429] |
| 50% temporal blend | 0.081182 | −0.032506 | 0.50052 | 0.83770 | [−0.000608, +0.000314] |
| **75% temporal blend** | **0.081023** | **−0.032129** | **0.49899** | **0.83998** | [0, 0] |

The component and alternate-blend intervals include zero: the experiment did not establish superiority over those alternatives. [Full matched/native tables, reliability and stress](evidence/sprint2-owner-review.md) include Brier intervals, skill scores and confusion counts. The native denominator was 5,058 scheduled hours: candidate 4,839 eligible / 4,199 scored (4,838 passed latest-B); v1 4,831 / 4,198. Eight stress conditions crossed A ×0.6353/1.3647, B ×0.98/1.02 and 0%/50% seeded A dropout. Dropout left zero eligible v1 or matched rows, **not** a zero error score; the B-only champion retained its cohort. On 867 paired GOES-18 minutes on 2026-11-30, median absolute relative SWPC versus same-spacecraft daily-product differences were **36.47% short-band A and 1.75% long-band B**. This is one processing-domain comparison, not operational equivalence or a conversion rule.

The 794,400-byte ensemble took **0.391 ms** warm CPU median (p95 0.421 ms), **model only**. [Sprint 4 sizes](evidence/sprint4/sizes.json) describe that build, not a per-visit bandwidth estimate. The solar imagery and archived bulletin are separate from the application bundle.

## Run it

Use your active Conda environment (Python ≥3.12), Node ≥24 and Chromium. From the repository root:

```sh
python -m pip install -r requirements-ci.txt
pytest pipeline/tests
cd frontend
npm ci
npx tsc --noEmit
npm run geometry
npm run build
# Regenerate the viewport captures and social preview using local Chromium:
CAPTURE=1 node tests/cinematic.test.mjs
npm run dev -- --host 127.0.0.1
```

Local development without a configured remote uses the bundled, dated archive. For scientific reproduction and operator commands:

- [Ingest, inference, retrospective backfill, training and frozen-model replay](ENGINEERING.md). Acquisition contacts NOAA; no collection is necessary just to view the archive.
- [Owner deployment, branch filters, HTTPS checks and cross-origin smoke](docs/deployment.md). A reachable demo does not establish schedule reliability or delivery latency.
- [Local release evidence and test commands](evidence/sprint4/handback.md) · [canonical model card](ml/artifacts/production/model_card.json) · [single prospective receipt](evidence/sprint2-prospective.json).
- [Code license](LICENSE) · [imagery, ephemerides and dataset attribution](ATTRIBUTION.md).
