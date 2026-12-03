import { routeQuery, type ViewProps } from "../lib/workspace";
import LiveDisk from "./LiveDisk";
import LiveInstruments from "./LiveInstruments";
import ForecastOutlook from "./ForecastOutlook";
import SystemPlate from "./SystemPlate";
import { minute, utc } from "./liveLogic";
import "./live.css";

export default function Live(props: ViewProps & { generation: number }) {
  const { data, now, route, update, generation } = props;
  const { snapshot, saved } = data;
  const { xray, generated_at_utc: capture } = snapshot;
  const captureAge = Math.floor((now - Date.parse(capture)) / minute);
  const ageLabel = captureAge >= 1_440 ? `${Math.floor(captureAge / 1_440)}d ${Math.floor(captureAge / 60) % 24}h ago`
    : captureAge >= 60 ? `${Math.floor(captureAge / 60)}h ${captureAge % 60}m ago`
    : captureAge >= 0 ? `${captureAge}m ago` : null;
  const sampleAge = xray.current ? now - Date.parse(xray.current.at) : Infinity;
  const active = !saved && sampleAge >= 0 && sampleAge <= 10 * minute && (xray.current?.b ?? 0) >= 1e-5;
  const forecast = `?${routeQuery({ ...route, view: "forecast" })}`;
  return (
    <div className="live-view">
      <div className="atlas hero-spread">
        <LiveDisk key={`${capture}/${generation}`} {...props} />
        <div className="bulletin-column">
          <header className="live-status">
            <h2 className={active ? "live-severe" : undefined}>{xray.noaa_class ?? "Unavailable"} <span>GOES X-ray class</span></h2>
            <p className="impact-note">
              {xray.current ? "Solar X-ray flux only." : "No X-ray measurement accompanies this bulletin."}
            </p>
            <small>Observed {utc(xray.current?.at)}<br />{saved ? "Saved" : "PUBLISHED"} · Captured {utc(capture)}{ageLabel && ` · ${ageLabel}`}</small>
          </header>
          <ForecastOutlook data={data} now={now} />
          <div className="live-links">
            <a className="live-link" href={`${forecast}#track-record`}>Forecast track record</a>
            <a className="live-link" href={`${forecast}#recorded-cases`}>Recorded cases</a>
          </div>
        </div>
      </div>
      <LiveInstruments data={data} now={now} />
      <div className="atlas system-spread"><SystemPlate route={route} update={update} /></div>
    </div>
  );
}
