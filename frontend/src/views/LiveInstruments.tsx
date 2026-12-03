import { useState } from "react";
import type {Snapshot,Observation} from '../types/solarwatch';
import {healthAt,type ViewProps} from '../lib/workspace';
import {AudioLines} from 'lucide-react';
import {utc} from './liveLogic';
import Telemetry from './Telemetry';
import {IssueEvidence} from './ForecastOutlook';
const groups = [
  ["GOES X-rays", ["xray_1d", "xray_7d"]],
  ["Solar wind", ["plasma", "magnetic"]],
  ["Geomagnetic activity", ["kp", "scales"]],
  ["Numbered regions", ["regions"]],
  ["Flare reports", ["flares"]],
  [
    "SUVI imagery",
    ["index_195", "suvi_195", "index_131", "suvi_131", "index_304", "suvi_304"],
  ],
] as const;
function source(s: Snapshot, name: string | null) {
  return s.sources.find((o) => o.source_name === name);
}
function freshness(
  o: Observation | undefined,
  now: number,
  day?: string | null,
) {
  return o
    ? ({ ok: "Fresh", stale: "Stale", unavailable: "Unavailable" } as const)[
        healthAt(o, now, day)
      ]
    : "Unavailable";
}
function Provenance({ s, now }: { s: Snapshot; now: number }) {
  return (
    <details className="live-provenance panel">
      <summary>
        Source &amp; Verification <span>6 NOAA groups · endpoint clocks</span>
      </summary>
      <p>
        Freshness is checked against the viewing clock. A successful fetch does
        not establish that an observation is current. Bulletin capture:{" "}
        {utc(s.generated_at_utc)}.
      </p>
      {groups.map(([title, names]) => (
        <section key={title}>
          <h3>{title}</h3>
          <div className="scroll-table">
            <table>
              <thead>
                <tr>
                  <th>NOAA endpoint</th>
                  <th>At capture / now</th>
                  <th>Observed / composite start (UTC)</th>
                  <th>Fetched (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {names.map((name) => {
                  const o = source(s, name);
                  return (
                    <tr key={name}>
                      <th>{o ? <a href={o.source_url}>{name}</a> : name}</th>
                      <td>
                        {o?.status ?? "unavailable"} /{" "}
                        {freshness(o, now, s.active_regions.observed_date)}
                      </td>
                      <td>
                        {name === "regions"
                          ? (s.active_regions.observed_date ?? "Unknown") +
                            " · date only"
                          : utc(o?.observed_at_utc)}
                      </td>
                      <td>{utc(o?.fetched_at_utc)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </details>
  );
}
function Readings({s}: {s: Snapshot}) {
  const g = s.geomagnetic, trend = s.xray.trend_15m, kp = g.current;
  return (<section aria-label="Instrument readings">
      <div className="panel live-readings">
        <div>
          <AudioLines size={18} />
          <h3>X-ray activity</h3>
          <strong>{s.xray.noaa_class ?? "Unknown"}</strong>
          <p>
            15-min trend: {trend.direction} · {trend.sample_count} samples
          </p>
          <small>{utc(s.xray.current?.at)}</small>
        </div>
        {["Speed", "Density", "Bz GSM"].map((name) => {
          const m = (
            name === "Bz GSM" ? s.solar_wind.magnetic : s.solar_wind.plasma
          ).find((i) => i.name === name);
          return (
            <div key={name}>
              <h3>{name === "Speed" ? "Wind speed" : name}</h3>
              <strong>
                {m?.latest?.value ?? "—"} <small>{m?.unit}</small>
              </strong>
              <p>{m?.latest?.instrument ?? "No reading"}</p>
              <small>{utc(m?.latest?.at)}</small>
            </div>
          );
        })}
        <div>
          <h3>Planetary Kp</h3>
          <strong>{kp?.value ?? "—"}</strong>
          <p>24h peak {g.peak_24h ?? "—"}</p>
          <small>3h bin start {utc(kp?.at)}</small>
        </div>
      </div>
      {kp && g.auroral_latitude_note && (
        <p className="live-latitude">
          <strong>Magnetic latitude guide</strong> · {g.auroral_latitude_note}
        </p>
      )}
    </section>
  );
}
function Catalogs({ s }: { s: Snapshot }) {
  return (
    <section className="live-catalogs grid2">
      <article className="panel">
        <span className="eyebrow">NOAA region bulletin</span>
        <h2>Numbered active regions</h2>
        <p>
          {s.active_regions.observed_date ?? "Date unavailable"} ·{" "}
          {s.active_regions.regions.length} reported
        </p>
        <div className="scroll-table">
          <table>
            <thead>
              <tr>
                <th>Region</th>
                <th>Location</th>
                <th>Hale</th>
                <th>Area¹</th>
              </tr>
            </thead>
            <tbody>
              {s.active_regions.regions.map((r) => (
                <tr key={r.number}>
                  <th>{r.number}</th>
                  <td>{r.location ?? "—"}</td>
                  <td>{r.hale ?? "—"}</td>
                  <td>{r.area ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>
          ¹ Millionths of the solar hemisphere. A dash means not reported.
        </small>
      </article>
      <article className="panel">
        <span className="eyebrow">GOES event catalogue</span>
        <h2>Flares in the last seven days</h2>
        <p>{s.recent_flares.length} reports in this bulletin · newest first</p>
        <div
          className="scroll-table live-flare-list"
          tabIndex={0}
          aria-label="Scrollable seven-day flare reports"
        >
          <table>
            <thead>
              <tr>
                <th>Peak class</th>
                <th>Start (UTC)</th>
                <th>Peak (UTC)</th>
                <th>Region</th>
              </tr>
            </thead>
            <tbody>
              {s.recent_flares.map((f) => (
                <tr key={`${f.begin}/${f.satellite}/${f.max}`}>
                  <th>{f.max_class ?? "—"}</th>
                  <td>{utc(f.begin)}</td>
                  <td>{utc(f.max)}</td>
                  <td>{f.region ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
export default function LiveInstruments({ data, now }: Pick<ViewProps, "data" | "now">) {
  const [open, setOpen] = useState(false);
  const s = data.snapshot;
  const scales = s.geomagnetic.scales;
  return (
    <details className="panel instruments" id="instrument-record" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Instrument &amp; Telemetry · Technical Details</summary>
      {open && <>
        <h3>NOAA observed scales</h3>
        <p>{scales ? `R${scales.R} · S${scales.S} · G${scales.G}` : "Unavailable"} · observed {utc(source(s, "scales")?.observed_at_utc)}. Not a local impact forecast.</p>
        <h3>SUVI wavelengths</h3>
        <ul>{s.suvi.map(i => <li key={i.wavelength}>
          {i.wavelength} Å · {i.path ? <>
            Composite start {utc(i.observation.observed_at_utc)} · {" "}
            <a href={data.base + i.path}>Full raster ({i.wavelength} Å)</a>
          </> : `Unavailable: ${i.reason ?? "No verified composite"}`}
        </li>)}</ul>
        <p>Telemetry evidence SHA-256 <code>{data.buffer?.evidence_sha256 ?? "unavailable"}</code></p>
        <Readings s={s} />
        <IssueEvidence data={data} />
        <Telemetry data={data} />
        <Catalogs s={s} />
        <Provenance s={s} now={now} />
        {data.card && <details>
          <summary>Model evidence hashes</summary>
          <ul>{data.card.evidence.map(e => <li key={e.file}>{e.file} · <code>{e.sha256}</code></li>)}</ul>
        </details>}
      </>}
    </details>
  );
}
