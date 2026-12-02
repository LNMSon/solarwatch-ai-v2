import type { Outcome } from "../types/solarwatch";
export interface RecordedTrace {
  utc: string;
  start: string;
  last: string;
  end: string;
  p: number | null;
  bands: [number | null, number | null][];
}
export interface RecordedOutcome {
  events: [string, string][] | null;
  sources: { url: string; product: string; date: string }[];
}
const object = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null;
const stamp = (x: unknown) =>
  typeof x === "string" && /^2024-04-\d\d \d\d:\d\d$/.test(x);
export function parseTrace(x: unknown): RecordedTrace {
  if (
    !object(x) ||
    ![x.utc, x.start, x.last, x.end].every(stamp) ||
    !(x.p === null || (typeof x.p === "number" && x.p >= 0 && x.p <= 1)) ||
    !Array.isArray(x.bands) ||
    x.bands.length !== 60 ||
    !x.bands.every(
      (b) =>
        Array.isArray(b) &&
        b.length === 2 &&
        b.every(
          (v) =>
            v === null ||
            (typeof v === "number" && Number.isFinite(v) && v > 0),
        ),
    )
  )
    throw Error("Invalid trace");
  return x as unknown as RecordedTrace;
}
export function parseOutcome(x: unknown): RecordedOutcome {
  if (
    !object(x) ||
    !(
      x.events === null ||
      (Array.isArray(x.events) &&
        x.events.every(
          (e) =>
            Array.isArray(e) &&
            e.length === 2 &&
            stamp(e[0]) &&
            typeof e[1] === "string",
        ))
    ) ||
    !Array.isArray(x.sources) ||
    !x.sources.every(
      (s) =>
        object(s) &&
        typeof s.url === "string" &&
        s.url.startsWith("https://") &&
        typeof s.product === "string" &&
        typeof s.date === "string",
    )
  )
    throw Error("Invalid outcome");
  return x as unknown as RecordedOutcome;
}
export function verdict(
  p: number | null,
  t: number,
  events: RecordedOutcome["events"],
) {
  if (p === null) return "Abstained";
  if (!events) return "Unknown";
  return events.length
    ? p >= t
      ? "Hit"
      : "Miss"
    : p >= t
      ? "False alarm"
      : "Correct negative";
}
const duration = (ms: number) => {
  const mins = Math.floor(ms / 60000);
  return [
    Math.floor(mins / 60) > 0 ? `${Math.floor(mins / 60)}h` : "",
    mins % 60 || !mins ? `${mins % 60}m` : "",
  ]
    .filter(Boolean)
    .join(" ");
};
export function windowText(issue: string, now: number, outcome: Outcome) {
  if (outcome !== "pending") return "Closed · reconciled";
  const elapsed = now - Date.parse(issue),
    left = 21600000 - elapsed;
  if (elapsed < 0) return "Not yet open";
  return left <= 0
    ? "Closed · awaiting reconciliation"
    : `${duration(elapsed)} elapsed · ${left < 60000 ? "<1m" : duration(left)} to close`;
}
