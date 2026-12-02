#!/usr/bin/env bash
# Run from any directory. Existing active Node installation and Chromium required.
# Anchor regression uses the bundled archive; cross-origin release smoke is separate.
set -euo pipefail
export CHROMIUM="${CHROMIUM:-$(command -v chromium)}"
cd "$(dirname "$0")/../frontend"
npx --no-install tsc --noEmit
npm run geometry
for test in tests/*.test.ts tests/*.test.mjs; do
  case "$test" in
    tests/geometry.test.ts|tests/forecast-anchor.test.mjs|tests/system-plate.test.mjs) continue ;;
  esac
  printf '\n== %s ==\n' "$test"
  node "$test"
done
work=$(mktemp -d)
trap 'if test -n "${server_pid:-}"; then kill "$server_pid" 2>/dev/null || :; wait "$server_pid" 2>/dev/null || :; fi; rm -rf -- "$work"' EXIT
DIST_DIR="$work/dist" VITE_LIVE_DATA_BASE_URL= npm run build -- --outDir "$work/dist"
python -u -m http.server 0 --bind 127.0.0.1 --directory "$work/dist" > "$work/server.log" 2>&1 &
server_pid=$!
port=
for ((n=0; n<100; n++)); do
  port=$(sed -nE 's/.* port ([0-9]+) .*/\1/p' "$work/server.log" | head -1)
  test -z "$port" || break
  kill -0 "$server_pid" && sleep .05
done
test -n "$port" || { echo 'Could not start loopback preview' >&2; exit 1; }
export PREVIEW_URL="http://127.0.0.1:$port"
export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$(node --input-type=module -e "console.log(import.meta.resolve('playwright-core'))")}"
node tests/forecast-anchor.test.mjs
node tests/system-plate.test.mjs
