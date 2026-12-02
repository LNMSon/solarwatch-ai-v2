import type { Forecast, Pair } from "../types/solarwatch";
export const minute = 60000,
  hour = 60 * minute;
export const utc = (at: string | null | undefined) =>
  at ? at.replace("T", " ").replace("Z", " UTC") : "Unknown";
export function isDatedBulletin(capturedAt: string, now: number) {
  const age = now - Date.parse(capturedAt);
  return age < 0 || age > 30 * minute;
}
export const pct = (n: number) => `${(100 * n).toFixed(1)}%`;
export function issuedWindow(f: Forecast, rejected: boolean, now: number) {
  if (rejected || f.status !== "ok" || !f.issue_time || f.probability === null)
    return null;
  const start = Date.parse(f.issue_time),
    end = start + 6 * hour;
  return {
    probability: f.probability,
    end: new Date(end).toISOString().replace(".000", ""),
    state:
      now >= end
        ? "Window ended"
        : now < start
          ? "Not yet open"
          : "Window open",
  };
}
export function glow(sample: Pair | null, now: number, enabled: boolean) {
  if (!enabled || !sample) return 0;
  const age = now - Date.parse(sample.at);
  return age >= 0 && age <= 6 * minute
    ? Math.max(0, Math.min(1, (Math.log10(sample.b) + 8) / 5))
    : 0;
}
export type Sample = { t: number; v: number; id: string };
export function lines(
  points: Sample[],
  gap: number,
  x: (t: number) => number,
  y: (v: number) => number,
) {
  return points
    .map(
      (p, i) =>
        `${i && p.t - points[i - 1].t <= gap && p.id === points[i - 1].id ? "L" : "M"}${+x(p.t).toFixed(2)},${+y(p.v).toFixed(2)}`,
    )
    .join("");
}
export function nearest(points: Sample[], t: number) {
  let lo = 0,
    hi = points.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (points[m].t < t) lo = m + 1;
    else hi = m;
  }
  return lo && t - points[lo - 1].t < points[lo].t - t ? lo - 1 : lo;
}
