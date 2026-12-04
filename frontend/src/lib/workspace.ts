import { dateWindow, names, positions } from "./geometry.ts";
import { bindsObservation } from "./observation-receipt.ts";
import { readEdition, sha256 } from "./edition.ts";
import {
  bindsIssue,
  isSnapshot,
  isModelCard,
  isForecastLedger,
  isBuffer,
} from "./snapshot.ts";
import type {
  Snapshot,
  ModelCard,
  ForecastLedger,
  Buffer,
  Observation,
  Health,
} from "../types/solarwatch";
export type Route = {
  view: "live" | "forecast" | "orbits" | "science";
  band: "195" | "131" | "304" | "archive";
  planet: string;
  date: string;
  case: number;
};
export type Bulletin = {
  snapshot: Snapshot;
  card: ModelCard | null;
  ledger: ForecastLedger | null;
  buffer: Buffer | null;
  base: string;
  legacy?: boolean;
  loadRaster?: (band: number, signal: AbortSignal) => Promise<Blob>;
  saved: boolean;
  rejected: boolean;
  notice: string;
};
export type ViewProps = {
  route: Route;
  data: Bulletin;
  now: number;
  update: (patch: Partial<Route>) => void;
};
const planets = names.map((x) => x.toLowerCase());
export function parseRoute(query: string, now = Date.now()): Route {
  const q = new URLSearchParams(query),
    { min, max, today } = dateWindow(now),
    day = q.get("date") ?? "";
  function choice<T extends string>(
    key: string,
    options: readonly T[],
    fallback: T,
  ) {
    const v = q.get(key) as T;
    return options.includes(v) ? v : fallback;
  }
  return {
    view: choice(
      "view",
      ["live", "forecast", "orbits", "science"] as const,
      "live",
    ),
    band: choice("band", ["195", "131", "304", "archive"] as const, "195"),
    planet: choice("planet", planets, "mars"),
    date:
      day >= min && day <= max && positions(day)
        ? day
        : today < "2025-01-01"
          ? "2025-01-01"
          : today > "2028-12-31"
            ? "2028-12-31"
            : today,
    case: /^[0-5]$/.test(q.get("case") ?? "") ? Number(q.get("case")) : 0,
  };
}
export function routeQuery(r: Route) {
  return new URLSearchParams({ ...r, case: String(r.case) }).toString();
}
const limits: Record<string, number> = {
  xray_1d: 10,
  xray_7d: 10,
  plasma: 20,
  magnetic: 20,
  flares: 1440,
  regions: 2160,
  kp: 390,
  scales: 30,
};
export function healthAt(
  o: Observation,
  now: number,
  regionDay?: string | null,
): Health {
  if (o.status !== "ok") return o.status;
  const t =
    o.observed_at_utc ??
    (o.source_name === "regions" && regionDay
      ? `${regionDay}T00:00:00Z`
      : null);
  if (!t) return "unavailable";
  const age = (now - Date.parse(t)) / 60000;
  return age < 0 || !Number.isFinite(age)
    ? "unavailable"
    : age <= (limits[o.source_name] ?? 30)
      ? "ok"
      : "stale";
}
function safeBase(value: string) {
  try {
    const u = new URL(value);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    )
      return u.href.replace(/\/?$/, "/");
  } catch {}
  return null;
}
export async function loadBulletin(
  config: string | undefined,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Bulletin> {
  const remote = config ? safeBase(config) : null;
  let rejected = false,
    notice =
      config && !remote ? "Configured observation origin is invalid." : "";
  for (const [base, saved] of [
    ...(remote ? [[remote, false] as const] : []),
    ["/fallback-live/", true] as const,
  ]) {
    signal.throwIfAborted();
    try {
      const attempt = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
      const get = (path: string, rasterSignal?: AbortSignal) => request(base + path, {
          signal: rasterSignal ? AbortSignal.any([rasterSignal, AbortSignal.timeout(8000)]) : attempt,
          cache: "no-cache",
          redirect: "error",
          credentials: "omit",
      });
      const edition = saved ? null : await readEdition(base, get);
      async function response(name: string) {
        const r = await get(name + ".json");
        if (!r.ok) throw Error("Observation file unavailable");
        return r;
      }
      const json=(name:string)=>response(name).then(r=>r.json());
      const [s,l,c,raw]=edition ? [edition.s, edition.l, edition.c, null] as const : await Promise.all([
        json("snapshot"),json("forecast-ledger").catch(()=>null),json("model_card").catch(()=>null),
        response("xrays_1m_24h").then(r=>r.arrayBuffer()).catch(()=>null),
      ]);
      let b:unknown=edition?.b ?? null;
      if(raw){try{b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{/* Unusable telemetry cannot authorize an outlook. */}}
      signal.throwIfAborted();
      if (!isSnapshot(s, !!edition && !edition.legacy)) {
        if(s?.forecast?.status==="ok")rejected=true;
        throw Error("Invalid snapshot");
      }
      const card = isModelCard(c) ? c : null;
      const ledger =
        card?.status === "qualified" &&
        isForecastLedger(l) &&
        l.generated_at_utc >= s.generated_at_utc &&
        l.entries.every((e) => e.forecast.model_version === card.active_version)
          ? l
          : null;
      const buffer =
        isBuffer(b) &&
        b.generated_at_utc === s.generated_at_utc &&
        b.source === s.xray.source
          ? b
          : null;
      const digest=edition?.bufferDigest ?? (s.forecast.status==="ok" && raw && buffer ? await sha256(raw) : null);
      attempt.throwIfAborted();
      if (s.forecast.status === "ok" && (!bindsIssue(s,ledger,card) || !bindsObservation(s,buffer,digest))) {
        rejected = true;
        notice =
          "Forecast withheld: observations, forecast ledger and qualified model card could not be bound.";
        if (!saved) continue;
      }
      if (edition && (!buffer || !ledger || !card)) throw Error("Invalid edition receipt");
      const snapshot = rejected
        ? {
            ...s,
            forecast: {
              ...s.forecast,
              status: "unavailable" as const,
              reason: notice,
              probability: null,
              threshold: null,
              lower: null,
              upper: null,
              classification: null,
              risk: null,
              drivers: [],
            },
          }
        : s;
      return {
        base: edition?.base ?? base,
        ...(edition && {legacy: edition.legacy, loadRaster: edition.loadRaster}),
        saved,
        snapshot,
        ledger:
          rejected || !card || card.status !== "qualified" ? null : ledger,
        card,
        buffer,
        rejected,
        notice,
      };
    } catch (error) {
      signal.throwIfAborted();
      if (saved) throw error;
      notice = "Published observations unavailable or invalid.";
    }
  }
  throw Error("No usable bulletin");
}
