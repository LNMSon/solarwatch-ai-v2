# SolarWatch AI · Sprint 1

SolarWatch publishes measured NOAA space-weather conditions, not an ML prediction. The browser displays a dated bulletin. Without a configured live origin it reads the checked-in, visibly **saved** snapshot; its status words describe the time of issue, not the time you open the page. There is no activated scheduler, remote, deployment, model or API key requirement.

## Run locally

From this repository, use an active Conda Python ≥3.12 and Node 24 or newer. Use a local project installation of npm dependencies. The Python requirements include ONNX Runtime for CI parity only; the collector never loads a model. If using an already provisioned environment, skip the pip install step.

```sh
python -m pip install -r requirements-ci.txt
python -m pipeline.ingest --out data/live
pytest pipeline/tests
cd frontend
npm ci
npx tsc --noEmit
npm run geometry
npm run build
npm run dev -- --host 127.0.0.1 --port 4178 --strictPort
```

`data/live/` is ignored. The publisher installs complete files and replaces `snapshot.json` last, without clearing the output directory or its ledger. The local multi-file directory is not transactional for concurrent readers. Use a commit-pinned tree for mutually consistent remote reads. `snapshot.json` is strictly under 200,000 bytes; the sparse paired-minute buffer is separate. Individual images target 120,000 bytes at quality 84, not by reducing quality until a hard limit is met. The application can be built with `VITE_LIVE_BASE_URL` pointing at an independently verified HTTPS static directory with CORS, JSON MIME type and relative image paths; no such public endpoint is configured.

## What the clocks and numbers mean

All source URLs, HTTP codes, fetch UTC, observed UTC, quality status and age of the frozen example appear in [the ingest receipt](evidence/review-ingest.log); [artifact hashes](evidence/review-artifacts.log) identify the exact bytes. The earlier `evidence/ingest.log` and `evidence/artifacts.log` describe the initial collection. `unavailable` means no safely interpretable observation; `stale` keeps the last accepted clock but cannot establish present conditions. HTTP 200 alone says nothing about freshness. Unknown values stay null; absent samples are never interpolated. Dates without time zones in NOAA products are interpreted as UTC.

`age_minutes` is a retrieval receipt (`fetched_at_utc` minus the observed time, rounded to 0.001 minutes). `status`, current classes, display trends, impact statements and the overall assessment instead use the published `generated_at_utc`: an observation exactly at the maximum permitted age is eligible, one second older is not. Historical series and last-known paired samples may remain when stale, without a current class. Every present XRS contamination flag (including both spellings when supplied) must be boolean false. Before publication the paired buffer must agree with its issue, selected endpoint, latest sample, class, UTC buckets and trend; inconsistent artifacts leave the live ref and its ledger unchanged.

| Product | Selection and caveats |
|---|---|
| GOES XRS 1-day and 7-day | One-minute A/B positive finite flux (W/m²), same timestamp **and** satellite. Require false `electron_contaminaton` (upstream spelling) or its corrected spelling; flagging on either band drops the pair. Conflicting samples at a minute are rejected. Choose one whole series with the newest valid pair, preferring 1-day on ties; discrepant latest simultaneous pairs invalidate selection. No stitching across periods. Freshness 10 min. A/B/C/M/X uses long-band flux; suppressed when stale. Trace takes the last real pair in each UTC 5-minute bucket. |
| Display trend | Log10(B) least-squares slope per minute over the 15 UTC minute slots ending at issue. Require ≥10 distinct paired slots from one satellite, at most one missing slot at either edge and ≤3 minutes between adjacent points. At ≥+0.01 dex/min rising, ≤−0.01 falling, otherwise steady. Delta is endpoint log10 difference, not a forecast. Counts include eligible samples even when the fit is withheld. |
| GOES flare list | Newest begin first. Max/end and region can be null. Source clock is latest reported event milestone, not catalogue issue time. A 24h stale-event threshold is descriptive, **not** a completeness test. |
| Solar wind | Requested `products/solar-wind/{plasma,mag}-1-day.json` returned HTTP 404 at 08:30:22 UTC on 2026-12-02. The [published RTSW directory](https://services.swpc.noaa.gov/json/rtsw/) supplies `rtsw_wind_1m.json` and `rtsw_mag_1m.json`, HTTP 200 object arrays. Select active spacecraft with `overall_quality=0`, in the last 24h; never mix inactive ACE/IMAP into an active SOLAR1 row. Each metric keeps instrument, time, range and last real value per 15-minute bucket. Plasma and magnetic clocks are independent. Freshness 20 min. |
| Kp / NOAA scales | Three-hour planetary Kp **interval start**, not instantaneous Kp. Latest available and 24h peak are distinct; accept age ≤390 min to allow completed-bin reporting. R/S/G are integers 0–5 from entry `0` and its own date/time (30 min limit), never tomorrow’s forecast or the `-1` summary. `67 − 2 × Kp` is only a schematic magnetic-latitude guide for the midnight oval, not a local visibility boundary. |
| Numbered regions | Latest `observed_date` only, conflicted duplicates omitted; rank delta/gamma/beta complexity then area. Location, Hale code, reported area (millionths of solar hemisphere) and reported C/M/X percentages are not inferred. Product supplies a **date**, not an exact observation instant. Age and observation time are null. Freshness is conservatively bounded from the start of the date (≤36 h). |
| SUVI | Per-wavelength 4-minute composites. Parse the exact `_s…_e…` filename interval from NOAA’s animation index; use its start as the observation clock. It is **not** the individual exposure timestamp burned into a plate. Index fetch, image fetch and composite start remain separate. Accept only NOAA’s matching wavelength/path and nonfuture window. For an unavailable/unusable index try `latest.png` but require explicit capture metadata; all three aliases probed HTTP 200 with only software/DPI metadata and cannot establish capture independently. Decode pixels, reject blanks, optimize to 768² WebP. Freshness 30 min. |

Storm/Active means positive current evidence (G≥1 or Kp≥5; other nonzero NOAA scales or M-class+ X-rays). Quiet requires fresh paired XRS, scales, Kp and all five wind metrics, no storm/active trigger, Kp<4, B flux below C class, wind speed <600 km/s and Bz above −10 nT. Otherwise the conservative label is Unsettled, which can mean **insufficient coverage**, not proof of a disturbance. These rules are explanatory, not operational warnings. DONKI omitted: no authorized key supplied or sought. No credentials in observation URLs.

## Publication (workflow definitions only)

Once an owner explicitly sets up GitHub: use `main` as the default branch, allow the publisher job `contents: write`, and allow that identity to create and lease-replace **only** `refs/heads/live-data` under branch rules. Do not precreate a dummy ledger. CI is push/PR to `main` only; set every deployment provider's production branch to **main** and disable preview/deploy triggers for **live-data** (`refs/heads/live-data`). No deploy job is shipped. Publication authenticates only in the publisher step; collection gets read permission. Every successful publication is a single root commit. Read/fetch errors, a moving ref or a ledger of unexpected type abort. A present ordinary ledger blob is retained byte-for-byte; all other paths come from the validated allowlist. Reflogs/server retention can outlive the reachable branch history.

`pytest pipeline/tests/test_publication.py` uses an isolated local bare remote and exercises first and repeat publication, ledger byte identity, single reachable commit, unchanged main, and rejection of an unsafe ledger. Nothing in local verification contacts a Git remote outside the machine. [GitHub’s schedule reference](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) documents default-branch execution, potential delay or dropped jobs under load, and 60-day inactivity disabling for public repositories. The requested UTC `*/15 * * * *` schedule is best-effort. Actions and storage quotas vary; **zero cost is not guaranteed**. A Git branch is not a verified CDN or a browser delivery guarantee.

## Layout, credits and evidence

- `pipeline/config.py` transport; `providers.py` and `suvi_images.py` parse NOAA; `aggregate.py` derives the bulletin; `schemas.py` closes its Python contract; `ingest.py` assembles and writes. Consumer interfaces: `frontend/src/types/solarwatch.ts`. Public JSON contains no ML fields beyond the Sprint 2 sentinel.
- Live observations/imagery: [NOAA SWPC](https://www.swpc.noaa.gov/), GOES XRS/SUVI and real-time solar wind. The fallback is an unchanged real collection, not a baseline simulation. Local receipts and [browser capture](evidence/bulletin.png) preserve the verification context.
- Legacy `frontend/public/seed.json`, its `archive/img/20263350930597.webp`, archived traces/outcomes 0–5 and `study/results.json` are historical material, not current observations or operational forecasts. Preserved SVS map: [NASA/Goddard Space Flight Center Scientific Visualization Studio, ID 3851](https://svs.gsfc.nasa.gov/3851/), STEREO EUVI and SDO AIA. It is a blended 2011 visualization, not today's Sun.
- `frontend/src/lib/geometry.ts` retains the JPL approximate-position calculations. Test inputs and `reference.py` are self-contained under `frontend/tests/`, including original Horizons text, `horizons.json`, and digest-checked DE405 coefficients. [JPL approximate positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html), [Horizons](https://ssd.jpl.nasa.gov/horizons/) and [DE405](https://ssd.jpl.nasa.gov/ftp/eph/planets/ascii/de405/). Validated only for 2025–2028; see [numerical evidence](evidence/geometry.log).
