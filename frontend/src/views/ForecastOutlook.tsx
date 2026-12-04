import { useMemo } from "react";
import { outlookTakeaway } from "../domain/plainLanguage";
import type { ViewProps } from "../lib/workspace";
import { hour, minute, issuedWindow, isDatedBulletin, pct, utc } from "./liveLogic";
import { driverReading, reasonText } from "./driver-display";
import Chart from "./TelemetryChart";

type Props = Pick<ViewProps, "data" | "now">;
export function IssueEvidence({ data }: Pick<Props, "data">) {
  const f = data.snapshot.forecast;
  return (
    <section>
      <h3>Original issue inputs</h3>
      <p>Latest XRS-B input {utc(f.latest_input)} · fetched {utc(f.input_fetched_at)}. Valid minutes: {f.count_1h}/60 and {f.count_24h}/1,440.</p>
      {f.status === "ok" && !data.rejected && <>
        <p>75% temporal convolutional network (TCN) / 25% LightGBM: blend weights before calibration, not attribution.</p>
        <p>Three-seed spread {pct(f.lower!)}–{pct(f.upper!)}; not a confidence interval. Off-hour forecast skill has not been evaluated.</p>
        {f.drivers.length > 0 && <details>
          <summary>Raw feature readings</summary>
          <p>Recorded feature values, not causes.</p>
          <ul>{f.drivers.map(d => <li key={d.feature}>{driverReading(d.feature, d.value)} · <code>{d.feature}: {d.value}</code></li>)}</ul>
        </details>}
      </>}
      {f.reason && <p>{reasonText(f.reason)} · {f.reason}</p>}
      <p>Model {f.model_version ?? "unavailable"} · Input SHA-256 <code>{f.input_sha256 ?? "unavailable"}</code></p>
    </section>
  );
}

function Waveform({ data }: Pick<Props, "data">) {
  const buffer = data.buffer;
  const points = useMemo(() => buffer?.samples.map(p => ({ t: Date.parse(p.at), v: p.b, id: `GOES-${p.satellite}` })) ?? [], [buffer]);
  return (
    <section className="forecast-wave">
      <h3>Last 24 hours · GOES XRS-B</h3>
      <p>Recent observations through bulletin capture {utc(data.snapshot.generated_at_utc)}. This series is not necessarily the original issue input.</p>
      <Chart kind="xrs" points={points} end={Date.parse(data.snapshot.generated_at_utc)} gap={minute} />
    </section>
  );
}

export default function ForecastOutlook({ data, now, full = false }: Props & { full?: boolean }) {
  const { snapshot, rejected, saved } = data;
  const f = snapshot.forecast;
  const w = issuedWindow(f, rejected, now);
  const current = !saved && !isDatedBulletin(snapshot.generated_at_utc, now) && w?.state === "Window open";
  const decision = w && (saved || current) ? w : null;
  const over = f.classification === "alert";
  return (
    <section className="panel live-outlook">
      <h2>Six-hour M1+ flare outlook</h2>
      {decision ? <>
        <div className="live-prob"><strong>{pct(decision.probability)}</strong><span>{saved ? "Historical issue" : "Issued probability"}</span></div>
        <div className="live-meter" aria-hidden="true">
          <i style={{ width: pct(decision.probability), background: current && over ? "var(--danger)" : "var(--amber)" }} />
          <b style={{ left: `${100 * f.threshold!}%` }} />
        </div>
        <p className="live-meter-key">{over ? "At or above" : "Below"} the {(100 * f.threshold!).toFixed(2)}% alert threshold.</p>
        <small>{saved ? (decision.state === "Window ended" ? "Expired" : "Not current") : decision.state} · {outlookTakeaway(f, current)}</small>
      </> : (
        <div role="status">
          <strong>{rejected ? "Forecast withheld" : w ? "No current forecast" : f.status === "abstained" ? "No forecast issued" : "Forecast unavailable"}</strong>
          <p>{rejected ? "The receipt could not be verified." : w ? (w.state === "Window ended" ? "The six-hour issue window has ended." : w.state === "Not yet open" ? "The outlook is not active before both issuance and the target start." : "This bulletin does not support a current outlook.") : reasonText(f.reason)}</p>
        </div>
      )}
      {f.issue_time && (
        <p className="live-window">
          Issued {utc(f.issued_at)}{f.issue_time !== f.issued_at && <> · Target starts {utc(f.issue_time)}</>}
          <br />Expires {utc(new Date(Date.parse(f.issue_time) + 6 * hour).toISOString().replace(".000", ""))}
        </p>
      )}
      {full && <><Waveform data={data} /><details><summary>Technical Details · issue evidence</summary><IssueEvidence data={data} /></details></>}
    </section>
  );
}
