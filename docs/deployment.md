# Publish the observatory (owner runbook)

Public observatory: <https://heliograph-gamma.vercel.app/>. This runbook is for operators; browsing the observatory or testing a local UI does not require publishing anything.

Two independent releases: **`main` builds a static frontend; `live-data` publishes only a replaceable data tree.** A new bulletin must not rebuild the site. No public repository, URL, hosted result, Actions run or working schedule is established by a local test. The commands below create public side effects only when the owner chooses to run them. No API keys belong in the frontend.

## 1. Publish reviewed source to a blank GitHub repository

Review the files **and history** you intend to make public (including evidence, model redistribution and [asset terms](../ATTRIBUTION.md)). Do not upload `.env.local`, tokens, private datasets, caches or the contents of your working directory indiscriminately. Use an authenticated GitHub CLI and Git, a reviewed **committed** `main`, and an account/organization that allows public repos and Actions. Review plan eligibility, quotas and budget controls before enabling anything. If you need to stage an approval before any schedule can run, disable Actions in the empty repository before pushing; re-enable only when authorized.

```sh
# From the project root. Replace this value first.
REPO=YOUR-GITHUB-OWNER/YOUR-BLANK-REPO
gh auth status
git switch main
git status --short                         # review; commit the intended release first
git remote -v                              # stop if origin already points elsewhere
gh repo create "$REPO" --public            # empty: no README, license or .gitignore initializer
git remote add origin "https://github.com/$REPO.git"
git push -u origin main                    # normal push; never force, --all or --mirror
```

If the owner already created a genuinely empty public repository, skip `gh repo create`; if `origin` already identifies exactly that repository, skip `git remote add`. Confirm `main` is its default branch and the source SHA matches `git rev-parse HEAD`. Do **not** create `live-data` by copying `main`. [GitHub: importing local code](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github).

## 2. Enable, run and inspect the publisher

In **Settings → Actions → General**, allow the actions referenced in `.github/workflows/`. Keep token defaults read-only where possible: the collector needs read and the publisher job explicitly requests `contents: write` for the built-in `GITHUB_TOKEN`. No personal access token, deploy key or repository secret is required by the publisher. Repository/org rules must permit that job's lease-protected replacement of **`live-data` only**; protect `main`. If policy disallows this layout, stop instead of weakening organization-wide protections. The default-branch workflow includes schedules: enabling it is not a manual-only dry run.

```sh
gh workflow list -R "$REPO" --all
# Only if intentionally disabled and ready to enable its schedules:
# gh workflow enable ingest-live.yml -R "$REPO"
gh workflow run ingest-live.yml --ref main -R "$REPO"
gh run list -R "$REPO" --workflow ingest-live.yml --event workflow_dispatch --branch main \
  --limit 5 --json databaseId,createdAt,headSha,status,url
# Use the ID of YOUR dispatch (see its returned URL, time and main SHA).
# If it hasn't appeared, wait and list again. Don't watch an older scheduled run.
RUN_ID=REPLACE_WITH_DISPATCH_ID
gh run watch "$RUN_ID" -R "$REPO" --exit-status
gh run view "$RUN_ID" -R "$REPO" --json conclusion,jobs,url
```

Require **both collect and publish** to succeed, not merely an artifact upload. On failure inspect `gh run view "$RUN_ID" -R "$REPO" --log-failed`; never bypass a validation failure or ref lease with a manual force-push. A competing run may legitimately win the lease; inspect the branch before dispatching a new run. A manual dispatch uses the same eligibility checks as a scheduled run. An unavailable forecast is a valid scientific outcome, not a reason to backdate one.

**Read one edition.** `latest.json` contains `schema_version: 1` and a generation ID: the lowercase SHA-256 of the exact bytes of `gen/<id>/manifest.json`. Resolve the four JSON products and each available raster under that same directory; the manifest binds their filenames and SHA-256 digests to the snapshot clock. A failed 195, 131 or 304 Å acquisition has no image member in this edition. Its snapshot row supplies the unavailable status and reason. An older photograph is not evidence of a new observation.

The lease-protected branch update keeps the current and preceding editions reachable; it does **not** promise permanent archival URLs. An already-fetched old pointer can finish reading its original edition across the next successful publication. Never repair an incomplete read with member files from another generation or the compatibility root. Before migration, the published root consisted of four JSON files and three images, **without a manifest**. Only an absent pointer permits a remote legacy read; an invalid edition is not a legacy edition. The bundled historical bulletin is labeled separately. The calculated Solar System does not need either bulletin origin.

Forecast and Science read only the four core JSON products. The Observatory verifies the selected image against its own edition before displaying it; a failed image does not change the telemetry, ledger, or issue clock. An issue becomes current only after both its issuance and target start, and ceases to be current at expiry.

The only supported remote legacy capture is `746881e78ee09249806e0e5d03bbcca5b0d5935b`. The application pins its four JSON products and the expected bytes at each wavelength; the Observatory identifies it as a verified legacy capture, not as a new edition. Missing history on an existing bulletin ref is damage, not permission to regenerate its ledger.

```sh
# Inspect one commit, even if another run publishes while you are checking.
git fetch --no-tags origin refs/heads/live-data
SHA=$(git rev-parse FETCH_HEAD)
git rev-list --parents -n1 "$SHA"           # exactly one field: the root commit
git ls-tree -r --name-only "$SHA"           # only public JSON and provenance-backed images
git show "$SHA:snapshot.json" | jq '{generated_at_utc,forecast:.forecast.status,images:[.suvi[].path]}'
RAW="https://raw.githubusercontent.com/$REPO/$SHA"
for f in snapshot.json forecast-ledger.json xrays_1m_24h.json model_card.json; do
  curl -fsS "$RAW/$f" | cmp - <(git show "$SHA:$f") || exit 1   # Bash
 done
```

After deploying the reviewed candidate, expect one off-peak UTC expression, `7,22,37,52 * * * *`, and a manual trigger. Both may issue at actual completion, never at a missed nominal hour. Require fresh pre-issue retrieval, ≥48/60 and ≥1,008/1,440 valid B minutes, and at most one prospective entry per UTC hour. Check observed, fetched and issued clocks, source availability, branch and ledger mode; HTTP 200 is not proof of freshness or issuance. Off-hour forecast skill has not been measured. Default-branch schedules may queue, arrive late, be dropped or be disabled after inactivity. Inspect the deployed workflow and actual runs separately: a local test proves neither delivery nor activation. [Dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [Schedule events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Actions billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage).

## 3. Build the shell on one static host

| Setting | Vercel | Cloudflare **Pages** (not Workers) |
|---|---|---|
| Source and production branch | Repository above; `main` | Same; `main` |
| Project root / preset | `frontend` / Vite | `frontend` / React (Vite) |
| Runtime and install | Node 24.x, `npm ci` | Node 24.x (e.g. `NODE_VERSION=24`), use the committed npm lockfile |
| Build → output (relative to root) | `npm run build` → `dist` | `npm run build` → `dist` |
| Production build variable | `VITE_LIVE_DATA_BASE_URL=https://raw.githubusercontent.com/OWNER/REPO/live-data/` | Same; set it in Production before building |

The variable is public and substituted at **build time**; use the real public owner and repo, not these placeholders, a `github.com/.../blob/...` page, a token or an API URL. The raw branch follows publications without rebuilding. A raw commit SHA pins a single tree for diagnosis or a reproducible demonstration; it will not advance automatically and Git history retention is not guaranteed. If the variable is absent, the app uses its bundled, dated archive. Use [the example](../frontend/.env.example) for a local build. Changing the variable requires a new shell build. Raw branch URLs may be cached, reordered between requests or rate limited: this is not a transactional multiget, a guaranteed CDN, or an availability/freshness SLA.

- **Vercel:** the [manifest](../frontend/vercel.json) lives under the chosen project root. Set the production branch to `main`. In project **Build and Deployment → Ignored Build Step**, set the project-level command `test "$VERCEL_GIT_COMMIT_REF" != main` (exit **0** skips, **1** builds); expose system environment variables to builds. This rejects previews including `live-data` even though that orphan tree does not contain `frontend/vercel.json`. Its `git.deploymentEnabled.live-data=false` is a second guard, not the sole control. Check deployment activity after a data update: no preview URL or completed build for the data SHA. A skipped/canceled attempt can still appear in activity. If the integration attempts to build a missing root despite the filter, disconnect Git integration and deploy only reviewed `main` releases from the owner checkout; do not rely on a missing project file to suppress previews. [Build settings](https://vercel.com/docs/builds/configure-a-build) · [Ignored Build Step examples](https://vercel.com/kb/guide/how-do-i-use-the-ignored-build-step-field-on-vercel) · [Git branch filters](https://vercel.com/docs/project-configuration/git-configuration) · [configuration](https://vercel.com/docs/project-configuration/vercel-json) · [plan terms/limits](https://vercel.com/docs/plans/hobby).
- **Cloudflare Pages:** under **Settings → Builds & deployments → Branch control**, keep production deployments on for `main`; set preview branches to **None**. If previews of feature branches are required later, use **Custom branches**, explicitly exclude `live-data` and only include approved branches. Publish the generated `dist`, including `_headers`. This is a static Pages deployment; Functions do not inherit `_headers`. Confirm a subsequent data publish did not make a preview or increment completed builds. [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/) · [Static response headers](https://developers.cloudflare.com/pages/configuration/headers/) · [limits](https://developers.cloudflare.com/pages/platform/limits/).

Neither provider's terms, prices, quotas nor capacity are fixed by this repository. Do not activate a paid feature just to perform these checks.

**Alternative data host:** mirror one validated tree (JSON and the referenced relative `images/` paths) to an HTTPS directory. Serve JSON and WebP as the correct content types, with no redirects or credentials; allow the shell's origin with `Access-Control-Allow-Origin` (or `*` for intentionally public, credentialless data). If origins vary, send `Vary: Origin`. Revalidate mutable paths and do not treat same-name images as immutable. Update **both** `connect-src` (JSON) and `img-src` (images) in `frontend/vercel.json` and `frontend/public/_headers` to allow the exact new origin, set `VITE_LIVE_DATA_BASE_URL`, rebuild and test both fetch and image display. Do not add `https:` or `*` as a shortcut. The shell host cannot set the remote data server's CORS/cache headers.

## 4. Smoke the actual HTTPS deployment

**Before publication**, the integration smoke needs no public URL or running schedule. From the repository root, use an active Conda environment with `requirements-ci.txt`, Node ≥24.6, frontend dependencies installed via `npm ci` (including dev dependencies), OpenSSL and system Chromium. It builds and serves the UI and a separate HTTPS fixture on loopback; this does not test either provider's deployed infrastructure.

```sh
CHROMIUM=/usr/bin/chromium node scripts/smoke_public_deploy.mjs --receipt /tmp/solarwatch-smoke.json
```

**After an authorized release**, run the public verifier against the actual shell and data origin in addition to the header checks below. Replace both URLs; a saved bulletin is not a successful public-data smoke.

```sh
APP_URL=https://YOUR-PRODUCTION-HOST
DATA_URL="https://raw.githubusercontent.com/$REPO/live-data/"
CHROMIUM=/usr/bin/chromium node scripts/verify_public_deploy.mjs --app-url "$APP_URL" --data-url "$DATA_URL"
```

```sh
SITE=https://YOUR-PRODUCTION-HOST
BASE="https://raw.githubusercontent.com/$REPO/live-data"
curl -fsSI "$SITE/"
curl -fsSI "$SITE/index.html"
curl -fsSI "$SITE/fallback-live/snapshot.json"
curl -fsSI "$SITE/archive/img/svs-3851.webp"
# Extract a real generated bundle path; check its response, not a guessed path/SPA fallback.
JS=$(curl -fsS "$SITE/" | grep -Eo '/assets/[^" ]+\.js' | head -1)
test -n "$JS" && curl -fsSI "$SITE$JS"
curl -fsS -D - -o /dev/null -H "Origin: $SITE" "$BASE/snapshot.json"
curl -fsS "$BASE/snapshot.json" | jq '{generated_at_utc,forecast:.forecast.status,images:[.suvi[].path]}'
```

The shell, stable JSON and nonfingerprinted images must revalidate (`Cache-Control: no-cache`); only fingerprint-named production JS/CSS receives `public, max-age=31536000, immutable`. Responses should include the intended `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`; verify the document itself. The data response must allow the site's origin (or `*`). Verify that a real browser parsed the data: inspect the Network and Console tabs for blocked CSP, CORS, MIME or mixed-content requests, and confirm a relative plate resolves on the **data** host. A successful `curl` proves none of these browser checks. Repeat after a second publication; the shell deployment SHA should not change. Block just the remote data origin in DevTools and reload with the shell online: confirm a **dated, saved** bulletin, not fake live data; unblock, reload and confirm recovery. This is not a promise of offline navigation with the shell unavailable.

On **physical iOS Safari and Android Chrome**, open the same production HTTPS link (a phone's `localhost` is the phone). Record OS/browser version, device, URL, UTC test time, publication SHA and observed issue/fetch times. In portrait, switch views, select SUVI bands, rotate the archive globe and interact with the orbit view. Open a shared forecast/case URL directly in a fresh tab; reload, rotate to landscape, and use Back/Forward. Check for clipped controls, horizontal scrolling, zoom/scroll traps, broken plates and hidden selected content; verify text size, keyboard/focus where available and reduced motion. Test Wi-Fi and a slower connection, and the saved state separately. Safari Web Inspector via macOS or Android Chrome USB remote inspection can show blocked requests. Mark untested hardware **not tested**; emulation/local HTTP is not physical-device HTTPS evidence.

**Stop or roll back:** disable `ingest-live.yml` in Actions (or `gh workflow disable ingest-live.yml -R "$REPO"`) and cancel any already-running job separately. Revert a bad shell change normally on `main` or restore a known-good host deployment; an archive-only build with the environment variable removed is an explicit fallback. Do not rewrite `main`, quietly replace ledger evidence, or represent an old bundle as current. [GitHub workflow disable/enable](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows).
