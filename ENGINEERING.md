# SolarWatch engineering and scientific reproduction

SolarWatch displays a dated NOAA observation bulletin and, when qualified inputs were available at an aligned UTC hour, the probability of a new M1+ flare onset in the next six hours. The saved bulletin is **not live**. The model passed a retrospective holdout gate; that is not evidence of prospective operational skill. No remote deployment or schedule has been activated.

## Run locally

Use active Conda Python ≥3.12 and Node 24 or newer. Collection and inference use CPU dependencies only; no Torch or LightGBM installation is needed to serve the exported model.

```sh
python -m pip install -r requirements-ci.txt
python -m pipeline.ingest --out data/live
python -m pipeline.infer_and_verify --live-dir data/live
python -m pipeline.backfill_recent --live-dir data/live  # separate retrospective ledger mode
pytest pipeline/tests
cd frontend
npm ci
npx tsc --noEmit
npm run geometry
npm run build
npm run dev -- --host 127.0.0.1 --port 4178 --strictPort
```

`data/live/` is ignored. Complete files replace their predecessors individually; snapshot is installed last. This directory is not a multi-file transaction. Use a commit-pinned published tree. The snapshot stays under 200,000 bytes; the B-minute buffer and verification context are separate. At build time set `VITE_LIVE_DATA_BASE_URL` (formerly `VITE_LIVE_BASE_URL`) to a verified HTTPS directory with CORS and relative image paths, such as a commit-pinned GitHub raw directory. With no configured origin or a failed retrieval the locally served built app uses its bundled, dated archive. This is not a service-worker offline install. No public origin is configured.

## What the clocks and numbers mean

The Sprint 1 [ingest receipt](evidence/review-ingest.log) and [artifact hashes](evidence/review-artifacts.log) describe an earlier paired-band bulletin, not today's fallback or the composition of the unretained historical responses. The [Sprint 2 raw-feed profile](evidence/sprint2-xrs-probe.json) independently counts quality by band. `unavailable` means no safely interpretable observation; stale retains its clock without establishing present conditions. HTTP 200 alone does not establish freshness. Missing samples are never interpolated.

`age_minutes` is the fetch-minus-observation interval. Display freshness instead uses the bulletin issue time; stale observations do not establish current conditions. Input availability for forecasts is independently checked against the **actual retrieval clock**. Matching the observation time does not prove the same revision was available earlier.

| Product | Selection and caveats |
|---|---|
| GOES XRS 1-day and 7-day | XRS-B must be positive, finite and explicitly uncontaminated. Add A only for the same minute and spacecraft when A independently passes; otherwise A is null. Reject conflicting B duplicates or ambiguous satellites. Select the whole series with latest valid B; prefer 1-day on a tie, withhold on unresolved simultaneous B/satellite disagreement. No stitching. Freshness 10 min; the trace uses the last real B per UTC five-minute bucket. |
| Display trend | Fit log10(B) over the latest 15 UTC minute slots; require ≥10 valid B minutes from one satellite, ≤1 missing slot at either edge and ≤3 min between points. ≥+0.01 dex/min rising; ≤−0.01 falling. No fit is not evidence of steady conditions. |
| GOES flare list | Newest begin first. Max/end and region can be null. Source clock is latest reported event milestone, not catalogue issue time. A 24h stale-event threshold is descriptive, **not** a completeness test. |
| Solar wind | Requested `products/solar-wind/{plasma,mag}-1-day.json` returned HTTP 404 at 08:30:22 UTC on 2026-12-02. The [published RTSW directory](https://services.swpc.noaa.gov/json/rtsw/) supplies `rtsw_wind_1m.json` and `rtsw_mag_1m.json`, HTTP 200 object arrays. Select active spacecraft with `overall_quality=0`, in the last 24h; never mix inactive ACE/IMAP into an active SOLAR1 row. Each metric keeps instrument, time, range and last real value per 15-minute bucket. Plasma and magnetic clocks are independent. Freshness 20 min. |
| Kp / NOAA scales | Three-hour planetary Kp **interval start**, not instantaneous Kp. Latest available and 24h peak are distinct; accept age ≤390 min to allow completed-bin reporting. R/S/G are integers 0–5 from entry `0` and its own date/time (30 min limit), never tomorrow’s forecast or the `-1` summary. `67 − 2 × Kp` is only a schematic magnetic-latitude guide for the midnight oval, not a local visibility boundary. |
| Numbered regions | Latest `observed_date` only, conflicted duplicates omitted; rank delta/gamma/beta complexity then area. Location, Hale code, reported area (millionths of solar hemisphere) and reported C/M/X percentages are not inferred. Product supplies a **date**, not an exact observation instant. Age and observation time are null. Freshness is conservatively bounded from the start of the date (≤36 h). |
| SUVI | Per-wavelength 4-minute composites. Parse the exact `_s…_e…` filename interval from NOAA’s animation index; use its start as the observation clock. It is **not** the individual exposure timestamp burned into a plate. Index fetch, image fetch and composite start remain separate. Accept only NOAA’s matching wavelength/path and nonfuture window. For an unavailable/unusable index try `latest.png` but require explicit capture metadata; all three aliases probed HTTP 200 with only software/DPI metadata and cannot establish capture independently. Decode pixels, reject blanks, optimize to 768² WebP. Freshness 30 min. |

Storm/Active requires positive current evidence. Quiet requires fresh XRS-B, scales, Kp and all five wind metrics, no storm/active trigger, Kp<4, B below C, speed <600 km/s and Bz above −10 nT. Otherwise Unsettled can mean insufficient coverage. These rules are explanatory, not operational warnings.

## Forecast, verification and reproduction

The [full model card](frontend/public/archive/model_card.json) contains the frozen selection, split counts, benchmark, reliability bins, uncertainty and perturbation results. The [protocol](evidence/sprint2-protocol.json) preceded training. The [validation lock](evidence/sprint2-validation-lock.json) identifies estimator hashes and calibration before holdout unlock. [Daily receipts](evidence/sprint2-manifest.json.gz) identify data bytes; none of those raw products is published here.

The [review supplement](evidence/sprint2-supplement.json) supersedes the original native-v1 and available-stress denominators; its `matched` and `native` interval sets include all nine estimators. Protocol, validation lock and first holdout were committed together; their hashes and data-flow guards are not an independently timestamped preregistration. See the [owner report](evidence/sprint2-owner-review.md).

**New experiment only:** training requires CUDA compute capability 12.0 and the pinned training dependencies. From the release repository, create a fresh temporary experiment rather than deleting any historical lock. The following commands contact NOAA; a later fetch can contain a revised product and need not reproduce the historical scores. They are not deployment steps.

```bash
experiment=$(mktemp -d)
git archive HEAD ml pipeline frontend/src/types evidence/sprint2-protocol.json evidence/sprint2-product-overlap.json | tar -x -C "$experiment"
(
  set -e
  cd "$experiment"
  mkdir -p frontend/public/fallback-live
  python -m pip install -r ml/requirements-train.txt
  python -m ml.acquire_multiyear --start 2024-01-01 --end 2026-10-31 --workers 8
  gzip -nc ml/data_raw/manifest.json > evidence/sprint2-manifest.json.gz
  python -m ml.build_dataset
  python -m ml.train
  python -m ml.evaluate
  OPENBLAS_NUM_THREADS=1 python -m ml.supplement
  python -m ml.export_onnx
)
```

The estimator, validation selection and promotion threshold used by the release remain frozen. Do not install an experimental model or change the release digest to make a new fit pass. For the historical fit see [NOAA product references](evidence/sprint2-noaa-products.txt), the [one-day product overlap](evidence/sprint2-product-overlap.json) and the [post-review evidence](evidence/sprint2-owner-review.md).

The model consumes 67 tabular features and 5×288 sequence inputs from UTC `[t−24h,t)`; exact order, normalization, blend and Platt transform are in `ml/artifacts/production/bundle.json`. No interpolation. Background is the 24h twentieth percentile of observed log B. Drivers are actual feature values ranked by the tree component's training gain, not causal explanations. Coverage limits are 48/60 and 1008/1440 valid B minutes. A forecast needs a fresh pre-hour receipt and actual issue within the first UTC minute. For a prospective trial, run ingestion just **before** the hour, then inference immediately after it. A normal delayed automation run abstains rather than backdating the prediction.

Predictions and their actual issuance clocks are append-once per `(mode, issue_time)`. Pending outcomes begin reconciliation after 6h15m. All 361 future B minutes and a validated, post-day edited report for every touched UTC date are required to score either sign. Allow three days for late reports, then record unscorable. The 30-day ledger separates real-time prospective entries from retrospective backfill, whose input retrieval and actual issuance clocks are later than simulated issue times. No blend of these populations measures prospective skill.

## Publication (workflow definitions only)

The local workflow definition publishes a single root commit to `refs/heads/live-data` only with an explicit expected-old-ref lease. Validate current snapshot, bound context, model card and incoming ledger first. Previously issued fields and finalized outcomes must survive; only pending outcomes can transition. CAS refuses a concurrent ref change during publication; it is **not** cryptographic immutability or permanent history. Remote permissions and branch retention are outside this repository. No deploy job is shipped.

The dedicated `53 * * * *` UTC workflow path binds the upcoming hour at runner start, waits until 75 seconds before it to collect, then waits on the same runner for minute zero. Quarter-hour and manual jobs only refresh observations/reconcile and retain a valid issuance for that hour. Runner or provider delays, failed coverage, or late completion cause abstention; missing the window never authorizes backdating. Proved locally with a controlled UTC clock and isolated bare branches, not on GitHub. Browser guards validate the loaded snapshot, and for an issued forecast require a coherent ledger and qualified card at that origin. They check entry/summary semantics, not raw receipt replay, CAS, or cryptographic authenticity.

`pytest pipeline/tests/test_publication.py` uses an isolated local bare remote and exercises first and repeat publication, ledger byte identity, single reachable commit, unchanged main, and rejection of an unsafe ledger. Nothing in local verification contacts a Git remote outside the machine. [GitHub’s schedule reference](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) documents default-branch execution, potential delay or dropped jobs under load, and 60-day inactivity disabling for public repositories. The requested UTC `*/15 * * * *` schedule is best-effort. Actions and storage quotas vary; **zero cost is not guaranteed**. A Git branch is not a verified CDN or a browser delivery guarantee.

## Layout, credits and evidence

- `pipeline/` owns provider parsing, collection, shared B features, CPU inference and ledger reconciliation. Closed wire contracts live in `frontend/src/types/`; `scripts/publish.py` checks cross-file invariants before branch replacement.
- Live observations/imagery: [NOAA SWPC](https://www.swpc.noaa.gov/), GOES XRS/SUVI and real-time solar wind. The fallback is an unchanged real collection, not a baseline simulation. Local receipts and [browser capture](evidence/bulletin.png) preserve the verification context.
- Legacy `frontend/public/seed.json`, its `archive/img/20263350930597.webp`, archived traces/outcomes 0–5 and `study/results.json` are historical material, not current observations or operational forecasts. Preserved SVS map: [NASA/Goddard Space Flight Center Scientific Visualization Studio, ID 3851](https://svs.gsfc.nasa.gov/3851/), STEREO EUVI and SDO AIA. It is a blended 2011 visualization, not today's Sun.
- `frontend/src/lib/geometry.ts` retains the JPL approximate-position calculations. Test inputs and `reference.py` are self-contained under `frontend/tests/`, including original Horizons text, `horizons.json`, and digest-checked DE405 coefficients. [JPL approximate positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html), [Horizons](https://ssd.jpl.nasa.gov/horizons/) and [DE405](https://ssd.jpl.nasa.gov/ftp/eph/planets/ascii/de405/). Validated only for 2025–2028; see [numerical evidence](evidence/geometry.log).
