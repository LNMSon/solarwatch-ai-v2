import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDatedBulletin, issuedWindow, lines, nearest } from "../src/views/liveLogic.ts";
const s = JSON.parse(
  readFileSync(
    new URL("../public/fallback-live/snapshot.json", import.meta.url),
    "utf8",
  ),
);
const f = s.forecast,
  start = Date.parse(f.issue_time);
const capture = Date.parse(s.generated_at_utc);
for (const age of [0, 1800000]) assert(!isDatedBulletin(s.generated_at_utc, capture + age));
for (const age of [-1, 1800001]) assert(isDatedBulletin(s.generated_at_utc, capture + age));
assert.equal(issuedWindow(f, true, start), null);
for (const status of ["abstained", "unavailable"])
  assert.equal(issuedWindow({ ...f, status }, false, start), null);
assert.equal(issuedWindow(f, false, start + 21600000)?.state, "Window ended");
assert.equal(issuedWindow(f, false, start + 21599999)?.state, "Window open");
// Both gates are inclusive at opening, but the six-hour end is exclusive.
for (const offset of [-1000, 1000]) {
  const split = { ...f, issued_at: new Date(start + offset).toISOString() };
  const opens = start + Math.max(0, offset);
  for (const [at, expected] of [[opens - 1, "Not yet open"], [opens, "Window open"],
    [start + 21600000 - 1, "Window open"], [start + 21600000, "Window ended"]] as const)
    assert.equal(issuedWindow(split, false, at)?.state, expected);
}
const a = [
  { t: 1, v: 1, id: "A" },
  { t: 2, v: 2, id: "A" },
  { t: 7, v: 3, id: "A" },
  { t: 8, v: 4, id: "B" },
];
assert.equal(
  lines(
    a,
    1,
    (x) => x,
    (x) => x,
  ),
  "M1,1L2,2M7,3M8,4",
);
assert.equal(nearest(a, 6), 2);
assert.equal(nearest(a, 0), 0);
assert.equal(nearest(a, 10), 3);
console.log(
  "PASS: stale capture boundary, withheld and expired issuance, gap/instrument breaks, nearest observed sample",
);
