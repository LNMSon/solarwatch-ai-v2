import { useEffect, useState, type CSSProperties } from "react";
import { ArrowUpRight, AudioLines } from "lucide-react";
import type { ViewProps } from "../lib/workspace";
import { healthAt, routeQuery } from "../lib/workspace";
import type { Observation, Snapshot } from "../types/solarwatch";
import SolarGlobeCanvas from "./SolarGlobeCanvas";
import Telemetry from "./Telemetry";
import SystemPlate from "./SystemPlate";
import { glow, isDatedBulletin, issuedWindow, pct, utc } from "./liveLogic";
import { driverReading, reasonText } from "./driver-display";
import "./live.css";

const bands = {
  "195": "Corona",
  "131": "Flare plasma",
  "304": "Chromosphere",
  archive: "3D archive",
} as const;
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
        Source provenance <span>6 NOAA groups · endpoint clocks</span>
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
function Outlook({ data, now, route }: ViewProps) {
  const f = data.snapshot.forecast,
    dated = !data.saved && isDatedBulletin(data.snapshot.generated_at_utc, now),
    expired = !data.saved && f.issue_time!==null && now>=Date.parse(f.issue_time)+6*3600000,
    w = dated || expired ? null : issuedWindow(f, data.rejected, now);
  return (
    <section className="live-outlook panel">
      <h2>Six-hour M1+ flare outlook</h2>
      {w ? (
        <>
          <div className="live-prob">
            <strong>{pct(w.probability)}</strong>
            <span className={f.risk === "High" ? "live-severe" : ""}>
              {data.saved ? "Historical issue · " : ""}{f.risk} risk
            </span>
          </div>
          <div className="live-meter" aria-hidden="true">
            <i style={{ width: pct(w.probability) }} />
            <b style={{ left: pct(f.threshold!) }} />
          </div>
          <div className="live-meter-key">
            <span>{f.classification === "alert" ? "Alert" : "No alert"}</span>
            <span>Decision threshold {pct(f.threshold!)}</span>
          </div>
          <p className="issue-drivers">Seed range {pct(f.lower!)}–{pct(f.upper!)} · not a confidence interval.<br/>{f.drivers.slice(0,2).map(d=>driverReading(d.feature,d.value)).join(" · ")}</p>
          <p className="live-window">
            <strong>
              {data.saved
                ? `Historical issue${w.state === "Window ended" ? " · expired" : ""}`
                : w.state}
            </strong>
            <br />
            {utc(f.issue_time)} → {utc(w.end)}
          </p>
          <details>
            <summary>Issuance & model evidence</summary>
            <p>
              New edited-report M1+ onset after the actual issue instant through the
              six-hour end. Off-hour forecast skill has not been evaluated. Three-seed spread:
              {" "}{pct(f.lower!)}–{pct(f.upper!)}; not a confidence interval.
            </p>
            <dl>
              <dt>Issued</dt>
              <dd>{utc(f.issued_at)}</dd>
              <dt>Latest input</dt>
              <dd>{utc(f.latest_input)}</dd>
              <dt>Input fetched</dt>
              <dd>{utc(f.input_fetched_at)}</dd>
              <dt>Valid B minutes</dt>
              <dd>
                {f.count_1h}/60 · {f.count_24h}/1440
              </dd>
              <dt>Model</dt>
              <dd>{f.model_version}</dd>
            </dl>
            <h3>Model drivers</h3>
            <ul>
              {f.drivers.slice(0, 3).map((d) => (
                <li key={d.feature} title={`${d.feature}: ${d.value}`}>
                  {driverReading(d.feature,d.value)}
                </li>
              ))}
            </ul>
            <small>Feature values describe this issue, not causes.</small>
          </details>
        </>
      ) : (
        <div role="status">
          <strong>
            {dated || expired
              ? "No current forecast"
              : data.rejected
                ? "Forecast withheld"
              : f.status === "abstained"
                ? "No forecast issued"
                : "Forecast unavailable"}
          </strong>
          <p>
            {expired ? "The six-hour issue window has ended." : dated
              ? "This dated bulletin is not a current outlook. Historical issues remain in the forecast record."
              : data.rejected
                ? "The observations, forecast ledger and qualified model card could not be verified together."
              : reasonText(f.reason)}
          </p>
          <small>
            Valid B minutes: {f.count_1h}/60 · {f.count_24h}/1440
          </small>
          {f.reason && <details><summary>Issuance provenance</summary><p>{f.reason}</p></details>}
        </div>
      )}
      <a
        className="live-link"
        href={`?${routeQuery({ ...route, view: "forecast" })}#track-record`}
      >
        Forecast track record <ArrowUpRight size={15} />
      </a>
    </section>
  );
}
type LiveProps = ViewProps & { generation: number };
function Disk({ data, route, update, now, generation }: LiveProps) {
  const { band } = route,
    s = data.snapshot,
    archive = band === "archive",
    photo = s.suvi.find((i) => String(i.wavelength) === band),
    health = freshness(photo?.observation, now),
    // An explicit refresh must not reuse the decoded image from this document.
    image = photo?.path
      ? data.base + photo.path + (!data.saved && generation ? `?refresh=${performance.timeOrigin}-${generation}` : "")
      : null;
  const [failed, setFailed] = useState<string | null>(null),
    canShow = !!image && failed !== image;
  const [elapsedAt, setElapsedAt] = useState(0);
  const power = glow(
    s.xray.current,
    Math.max(elapsedAt, now),
    !archive &&
      !data.saved &&
      canShow &&
      health === "Fresh" &&
      freshness(source(s, s.xray.source), now) === "Fresh",
  );
  const sampleAt = s.xray.current?.at;
  useEffect(() => {
    if (!power || !sampleAt) return;
    const cutoff = Date.parse(sampleAt) + 360001;
    const timer = window.setTimeout(
      () => setElapsedAt(cutoff),
      Math.max(0, cutoff - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [power, sampleAt]);
  return (
    <section className="live-disk plate" aria-labelledby="sun-title">
      <h1 id="sun-title">{archive ? "Historical solar map" : "The Sun"}</h1>
      <p className="plate-sub">{archive ? "NASA SVS · April 2011 reconstruction" : `Near-Earth view · GOES SUVI · ${bands[band]}`}</p>
      <div
        className="live-band-controls controls"
        aria-label="Solar viewing mode"
      >
        {(["195", "131", "304", "archive"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={k === band}
            onClick={() => update({ band: k })}
          >
            {k === "archive" ? "3D archive" : <>{k} Å <span>{bands[k]}</span></>}
          </button>
        ))}
      </div>
      <div className="plate-stamp">{archive ? "Historical map · April 2011" : `${data.saved ? "Saved" : health} composite · ${utc(photo?.observation.observed_at_utc)}`}</div>
      <div className="live-disk-stage" data-band={band}>
        {archive ? (
          <SolarGlobeCanvas />
        ) : canShow ? (
          <img
            src={image}
            crossOrigin="anonymous"
            alt={`NOAA near-Earth ultraviolet composite at ${band} angstroms: ${bands[band]}`}
            onError={() => setFailed(image)}
            style={{ "--glow": power } as CSSProperties}
          />
        ) : (
          <p>Composite unavailable for {band} Å.</p>
        )}
      </div>
      <div className="live-disk-caption">
        <div className="plate-clock">
        {archive ? (
          <p>
            April 2011 blended STEREO EUVI / SDO AIA map, not today’s Sun.{" "}
            <a href="https://svs.gsfc.nasa.gov/3851/">NASA/Goddard SVS 3851</a>.
          </p>
        ) : (
          <p>Composite start <time>{utc(photo?.observation.observed_at_utc)}</time>{image && <> · <a href={image}>Full raster</a></>}</p>
        )}
        </div>
        {!archive && (
          <details>
            <summary>Image provenance</summary>
            <small>
              Index fetched {utc(source(s, `index_${band}`)?.fetched_at_utc)} ·
              Image fetched {utc(photo?.observation.fetched_at_utc)}
            </small>
            <p>
              {power > 0
                ? `Illustrated glow from observed XRS-B ${s.xray.current!.b.toExponential(2)} W/m² at ${utc(s.xray.current!.at)}; not a flare location.`
                : "Illustrated X-ray glow off."}
            </p>
          </details>
        )}
        <a className="live-link solar-cases" href={`?${routeQuery({ ...route, view: "forecast" })}#recorded-cases`}>
          Recorded cases <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
function ImpactStrip({s, now}: {s: Snapshot; now: number}) {
  const scales = source(s, "scales");
  return <section className="impact-strip"><h2>At Earth</h2>
    <dl>{([['R','Radio blackouts'],['S','Radiation storms'],['G','Geomagnetic storms']] as const).map(([k,label]) =>
      <div key={k}><dt>{label}</dt><dd className={(s.geomagnetic.scales?.[k] ?? 0)>=3?'live-severe':''}>{k}{s.geomagnetic.scales?.[k] ?? ' —'}</dd></div>)}</dl>
    <p className="impact-wind">{[s.solar_wind.plasma.find(m=>m.name==="Speed"),s.solar_wind.magnetic.find(m=>m.name==="Bz GSM")].map((m,i)=><span key={i}>{i?"Bz":"Wind"} {m?.latest?.value ?? "—"} {m?.unit} · </span>)}Kp {s.geomagnetic.current?.value ?? "—"}</p>
    <p className="impact-note">Aurora depends on magnetic latitude and local observing conditions.</p>
    <details><summary>NOAA scales and timing</summary><p>{utc(scales?.observed_at_utc)} · {freshness(scales, now)}. Zero means no reported scale event.</p>
      <p>{s.plain_english_brief.radio.replace("No current","At capture: no")} {s.plain_english_brief.gps} {s.plain_english_brief.aurora}</p>
    </details></section>;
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
export default function Live(props: LiveProps) {
  const { data, now } = props,
    s = data.snapshot,
    b = s.plain_english_brief;
  return (
    <div className="live-view">
      <div className="atlas hero-spread" onPointerMove={e=>{if(e.pointerType==="mouse"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty("--star-x",`${(e.clientX-r.left)/r.width*6}px`);e.currentTarget.style.setProperty("--star-y",`${(e.clientY-r.top)/r.height*6}px`);}}}>
        <Disk {...props} />
        <div className="bulletin-column">
        <header className="panel live-status">
          <div className="live-kicker">
            <span className="eyebrow">Space weather bulletin</span>
            <span>{data.saved ? "SAVED · NOT LIVE" : "PUBLISHED"}</span>
          </div>
          <h2 className={b.overall_status === "Storm" ? "live-severe" : ""}>
            {b.overall_status}
            <span> at capture</span>
          </h2>
          <p>{b.headline}</p>
          <small>Bulletin captured {utc(s.generated_at_utc)}</small>
        </header>
        <Outlook {...props} />
        <ImpactStrip s={s} now={now}/>
        </div>
        <a className="scroll-cue" href="#instrument-record">↓ Explore instrument records</a>
      </div>
      <div id="instrument-record"><Telemetry data={data} /></div>
      <Readings s={s}/>
      <Catalogs s={s} />
      <Provenance s={s} now={now} />
      <div className="atlas system-spread"><SystemPlate route={props.route} update={props.update} /></div>
    </div>
  );
}
