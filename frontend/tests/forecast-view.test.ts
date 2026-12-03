import {outlookTakeaway} from "../src/domain/plainLanguage.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseTrace,
  parseOutcome,
  verdict,
  windowText,
} from "../src/views/forecast-record.ts";
const load = (file: string) =>
  JSON.parse(
    readFileSync(new URL(`../public/${file}.json`, import.meta.url), "utf8"),
  );
const threshold = load("study/results").threshold;
for (const [i, expected] of [
  "Hit",
  "Miss",
  "Correct negative",
  "False alarm",
  "Abstained",
  "Unknown",
].entries()) {
  const trace = parseTrace(load(`archive/trace-${i}`));
  const outcome = parseOutcome(load(`archive/outcome-${i}`));
  assert.equal(verdict(trace.p, threshold, outcome.events), expected);
  if (i < 2) assert.equal(outcome.events![0][1], i === 0 ? "M1.7" : "M2.4");
  if (i === 4) assert(trace.bands.some((pair) => pair[1] === null));
}
const issue = "2026-12-02T10:00:00Z";
assert.equal(
  windowText(issue, Date.parse(issue) + 3600000, "pending"),
  "1h elapsed · 5h to close",
);
assert.equal(
  windowText(issue, Date.parse(issue) + 21600000, "pending"),
  "Closed · awaiting reconciliation",
);
assert.equal(
  windowText(issue, Date.parse(issue) + 21600000, "miss"),
  "Closed · reconciled",
);
assert.throws(() => parseOutcome({ events: [], sources: null }));
assert.throws(() => parseTrace({ ...load("archive/trace-0"), bands: [] }));
const low = load("fallback-live/snapshot").forecast;
assert.match(outlookTakeaway(low, true), /low chance of a strong flare/i);
assert.doesNotMatch(outlookTakeaway(low, false), /low chance/i);
assert.doesNotMatch(outlookTakeaway({...low, status:"abstained"}, true), /low chance/i);
assert.doesNotMatch(outlookTakeaway({...low, risk:"Elevated"}, true), /low chance/i);
console.log(
  "Six archived cases, missing evidence, clock boundaries and artifact errors passed",
);
