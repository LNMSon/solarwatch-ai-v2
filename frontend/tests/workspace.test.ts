import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseRoute,
  routeQuery,
  loadBulletin,
  healthAt,
} from "../src/lib/workspace.ts";
const now = Date.parse("2026-12-02T10:00Z");
const valid = "view=orbits&band=archive&planet=mars&date=2026-12-31&case=5";
assert.equal(routeQuery(parseRoute(valid, now)), valid);
const defaults = parseRoute("", now);
for (const date of ["2026-02-31", "2028-12-31", "oops"])
  assert.deepEqual(
    parseRoute(`extra=1&view=b&planet=pluto&band=x&case=-1&date=${date}`, now),
    defaults,
  );
const remote = "https://raw.githubusercontent.com/example/weather/live-data/";
const files = Object.fromEntries(
  ["snapshot", "forecast-ledger", "model_card", "xrays_1m_24h"].map((n) => [
    n + ".json",
    JSON.parse(
      readFileSync(
        new URL(`../public/fallback-live/${n}.json`, import.meta.url),
        "utf8",
      ),
    ),
  ]),
);
const obs = files["snapshot.json"].sources[0];
assert.equal(healthAt(obs, now), "ok");
assert.equal(healthAt(obs, now + 86400000), "stale");
async function run(base: string, modify: (name: string, obj: any) => any) {
  const calls: string[] = [];
  const data = await loadBulletin(
    base,
    new AbortController().signal,
    async (input) => {
      const url = String(input);
      calls.push(url);
      const name = url.split("/").pop()!;
      if (name === 'latest.json') return new Response(null, {status: 404});
      const obj=files[name], value=(!base || url.startsWith(remote))?modify(name,structuredClone(obj)):obj;
      return name==='xrays_1m_24h.json' && JSON.stringify(value)===JSON.stringify(obj)
        ? new Response(readFileSync(new URL(`../public/fallback-live/${name}`,import.meta.url)))
        : Response.json(value);
    },
  );
  return { calls, data };
}
assert((await run("", (_, v) => v)).data.saved);
for (const base of [
  "javascript:alert(1)",
  "http://untrusted.test",
  "//evil.test",
])
  assert(
    (await run(base, (_, v) => v)).calls.every((x) =>
      x.startsWith("/fallback-live/"),
    ),
  );
assert((await run(remote, (_, v) => v)).data.saved, "bundled archive cannot impersonate remote legacy");
assert((await run(remote, () => null)).data.saved);
const rejected = await run("", (n, v) =>
  n === "model_card.json"
    ? { ...v, status: "not_evaluated", active_version: null }
    : v,
);
assert(
  rejected.data.rejected &&
    rejected.data.ledger === null &&
    rejected.data.saved &&
    rejected.data.snapshot.forecast.probability === null,
);
const abstained = await run("", (n, v) =>
  n === "snapshot.json"
    ? {
        ...v,
        forecast: {
          ...v.forecast,
          status: "abstained",
          reason: "Insufficient coverage",
          probability: null,
          threshold: null,
          classification: null,
          risk: null,
          lower: null,
          upper: null,
          drivers: [],
        },
      }
    : v,
);
assert.equal(abstained.data.saved, true);
assert.equal(abstained.data.snapshot.forecast.probability, null);
for (const kind of ["version", "generation"]) {
  const badLedger = await run("", (n, v) => {
    if (n === "snapshot.json")
      return {
        ...abstained.data.snapshot,
        generated_at_utc:
          kind === "generation" ? "2026-12-03T10:00:00Z" : v.generated_at_utc,
      };
    if (n === "forecast-ledger.json" && kind === "version")
      v.entries[0].forecast.model_version = "other-model";
    return v;
  });
  assert(badLedger.data.saved && badLedger.data.ledger === null, kind);
}
await assert.rejects(
  loadBulletin(remote, AbortSignal.abort(), async () => Response.json(null)),
  { name: "AbortError" },
);
console.log(
  "URL normalization, source clocks, origin isolation, rejection, abstention and abort passed",
);
