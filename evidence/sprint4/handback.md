# Sprint 4 · owner release review

Baseline `dc7cc9c157db352a90563a8f69e5cceab7a98e41`, local `main`. This packet concerns local release preparation, not a deployed service. No external Git remote was configured and GitHub CLI did not report an authenticated session. No public repository, push, deployment, workflow dispatch, external schedule, paid service or new prospective result was created in validation.

## Inventory: browser boundary

| Resource | Retrieval and authority |
|---|---|
| `snapshot.json` | Required at the configured base; closed `Snapshot` describes its own generation time and per-source clocks. A stale remote response is distinct from the app's fallback. |
| `forecast-ledger.json`, `model_card.json` | Requested alongside the snapshot, not just when opening the Science tab. An `ok` issue needs the matching prospective entry and qualified production card. A card or ledger alone cannot prove a new issue. |
| `xrays_1m_24h.json` | Requested by the current frontend; plotting observations from it requires the same generation and XRS source as the snapshot. A later bulletin may retain an already issued forecast; its newly collected buffer is not the original issue-time receipt. |
| `images/suvi-{195,131,304}.webp` | Loaded relative to the selected snapshot base, on band selection. Changing the wavelength must change the network resource and decode the matching pixels. The composite-start, index-fetch and image-fetch clocks are not interchangeable. |
| `/fallback-live/` | Bundled last-good release, same seven browser paths, not a substitute for missing evidence in a malfunctioning remote publish. The issue and images keep their original clocks. |
| App-local `archive/`, `study/`, build assets | Historical `trace-0`…`trace-5`, user-revealed `outcome-0`…`outcome-5`, the SVS visualization, model-card downloads and science receipts belong to the app. Vite extracts a historical threshold from `study/results.json`; the interactive case does not preload its outcome. None of these resources is a live-data-branch dependency. |

The [historical issue receipt](../sprint2-prospective.json) records 09:55 latest input, 09:59:16 retrieval, 09:59:18 generation, 10:00:00 target, 10:00:01 completion (all UTC on 2026-12-02), 56/60 and 1,435/1,440 valid B minutes, and probability 0.06496633398659798. The ledger then held one pending prospective and 150 backfill entries. A simulated browser clock can test whether the guard admits those exact bytes at issuance; it cannot turn them into current observations. No subsequent outcome is inferred here.

## Auditing a clone

From its root run `python scripts/audit_release_tree.py HEAD`. The result is the sum of committed Git blob bytes **by tracked path**, including duplicates and retained historical evidence, not repository pack size, node_modules, raw caches or checkout disk usage. It reports files ≥5,000,000 bytes, flags files ≥50,000,000 bytes, excludes raw and processed datasets and checks dot-env files other than `.env.example`. The scan reports only filenames and names of credential patterns, never matched values. A pattern scan is not a guarantee against every possible secret. At baseline it found 213 paths, 11,631,824 bytes and no flags; the one file ≥5 MB was the preserved 6,403,298-byte DE405 reference used to verify the orbital physics.

For owner-only public actions and physical-device checks, see the [deployment runbook](../../docs/deployment.md). A local Chromium capture is not a physical handset, a public CORS check, a CDN latency measurement or proof of Actions runner scheduling.

## Reproduce the local gates

Use the active Conda Python environment (`python -m pip install -r requirements-ci.txt`), Node 24.6 or newer, system Chromium and OpenSSL. Install the pinned frontend dependencies once: `(cd frontend && npm ci)`. From the root:

```bash
set -e
pytest pipeline/tests
scripts/check_frontend.sh
(cd frontend && VITE_LIVE_DATA_BASE_URL='https://raw.githubusercontent.com/OWNER/REPO/live-data/' npm run build)
work=$(mktemp -d)
python -m pipeline.publication_fixture "$work/branch" > "$work/publication.json"
CHROMIUM=$(command -v chromium) node scripts/smoke_public_deploy.mjs \
  --fixture "$work/branch" --receipt "$work/smoke.json"
python scripts/audit_release_tree.py HEAD
```

`scripts/check_frontend.sh` runs TypeScript, geometry, the frontend test files, a production build and a loopback browser regression for deep-link focus. Build output may warn about ignored `"use client"` directives in `lucide-react`. These are bundler warnings rather than browser console errors.

- [Python results](pytest.log): **68 passed**, including real Git transport, cold/ref races, malformed prior ledgers, mismatched receipts and noncanonical card rejection.
- [Isolated branch receipt](publication.json): two different root commits; unchanged isolated `main`; SHA-256 recorded for each of the seven public files at each root. The first replays the single genuine prospective issue, **not** 150 newly issued backfill rows. The later historical collection retains that issue. Its fixture intentionally retains the original three 09:48 SUVI plates and their clocks, now stale; their three hashes are identical in both trees. Production refuses a publication without proven imagery; a failed collection does not produce a new plate.
- [Frontend tests](frontend.log), [production build](build.log) and [bundle and PNG sizes](sizes.json). The production measurement uses the example GitHub raw URL substituted at build time; the smoke builds a second shell with its actual separate loopback data origin. Gzip excludes the archive and is not a page-transfer measurement.
- The Model Card capture is one ordinary scrolled 1440×900 viewport: the lower benchmark rows, reliability and stress sections share the screen. Opening rows and further stress scenarios are available interactively or in the linked [full scorecard](../sprint2-owner-review.md). The observatory frame uses the historical issue clock; only the captured issue is real, not the currentness implied by that simulated clock.

## Integration owner disposition

The independent rerun found that a remounted SUVI image could reuse an earlier decoded resource at the same URL instead of fetching refreshed bytes. After the refresh correction, all named gates passed. The [operator smoke](smoke.json) was run separately from the [capture run](public-smoke.json) against actual exported Git trees, not the publication work directory. The delivered release CSP rejected the unlisted loopback host in Chromium and showed the archive label. For the successful two-origin path, **only the allowlisted data origin** was substituted, as required when configuring an alternative host. No test claims either provider has served these headers publicly.

Both 1440×900 and 390×844 contexts independently requested the configured origin, decoded and refreshed 195/131/304 Å, and traversed Live, Forecast, Orbits and Science. No positive-path console errors, page errors, failed requests or horizontal overflow. The exact mobile Mars link (`?view=orbits&planet=mars&date=2026-12-31`) placed enabled Play at x=31.39, y=770.08, width=78, height=36, bottom=806.08 (<844). At the real browser clock the dated remote loaded without silently replacing it with the archive, and current risk was withheld. With the clock fixed at the genuine 10:00:01 issuance, the model showed 6.5%. Negative tests cover missing, mismatched and multiple ACAO values, a re-encoded card, invalid schema/source/buffer, swapped or truncated images, bad MIME and enforced CSP.

The frozen `ml/` tree, original bundled fallback, study/replay assets, orbital calculation and ephemeris sources are unchanged from baseline. This is **ready for the owner's public hosting and physical-device checks**, not evidence that either deployment exists. Hosting branch guards that live in a provider dashboard must be configured by the owner before claiming `live-data` bypasses that provider's builds.
