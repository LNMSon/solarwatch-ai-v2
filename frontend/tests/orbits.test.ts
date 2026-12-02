import assert from "node:assert/strict";
import { positions, sunlight } from "../src/lib/geometry.ts";
import { duration, lightJourney } from "../src/views/orbit-light.ts";

const p = positions("2026-12-31")!;
const mars = lightJourney(p, 3);
assert.deepEqual(
  mars.stops.map((s) => [s.name, duration(s.seconds)]),
  [
    ["Earth", "8m 11s"],
    ["Mars", "13m 41s"],
  ],
);
assert.equal(
  duration(mars.difference),
  "5m 31s",
  "subtract the original arrival times, not rounded labels",
);
assert.equal(sunlight(p, 3).toFixed(2), "0.36");
assert.deepEqual(
  lightJourney(p, 2).stops.map((s) => s.name),
  ["Earth"],
);
assert.equal(lightJourney(p, 2).difference, 0);
assert.deepEqual(
  lightJourney(p, 0).stops.map((s) => s.name),
  ["Mercury", "Earth"],
);
assert.ok(lightJourney(p, 0).difference > 0);
for (let i = 0; i < 8; i++) {
  const { stops } = lightJourney(p, i);
  assert.equal(stops.at(-1)!.seconds, Math.max(...stops.map((s) => s.seconds)));
  assert.ok(stops.every((s) => s.seconds > 0));
}
console.log(
  "PASS: all eight destinations, Mars sunlight, unrounded arrival difference, inner-planet order, Earth-only arrival",
);
