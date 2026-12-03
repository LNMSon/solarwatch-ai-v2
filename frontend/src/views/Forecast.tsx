import { useState } from "react";
import type { ViewProps } from "../lib/workspace";
import type {
  ForecastLedger,
  Mode,
  Outcome,
  Summary,
} from "../types/solarwatch";
import {
  windowText,
} from "./forecast-record";
import CaseReader from "./ForecastCases";
import ForecastOutlook from "./ForecastOutlook";
import { driverReading } from "./driver-display";
import "./Forecast.css";

const labels: Record<Outcome, string> = {
  pending: "Pending",
  unscorable: "Unscorable",
  hit: "Hit",
  miss: "Miss",
  false_alarm: "False alarm",
  correct_negative: "Correct negative",
};
const percent = (p: number) => `${(p * 100).toFixed(2)}%`;
const utc = (s: string) => s.replace("T", " ").replace("Z", " UTC");
const modeLabel = { prospective: "Prospective", backfill: "Backfill" };
const counts = [
  ["hits", "Hits"],
  ["misses", "Misses"],
  ["false_alarms", "False alarms"],
  ["correct_negatives", "Correct negatives"],
  ["pending", "Pending"],
  ["unscorable", "Unscorable"],
] as const;

function ModeSummary({ mode, summary }: { mode: Mode; summary?: Summary }) {
  return (
    <section className={`panel fc-summary fc-${mode}`}>
      <div className="eyebrow">
        {mode === "prospective" ? "01 / As issued" : "02 / Retrospective"}
      </div>
      <h2>
        {mode === "prospective" ? "Prospective issues" : "Operational backfill"}
      </h2>
      <p className="muted">
        {mode === "prospective"
          ? "Issued on time, before the outcome was known."
          : "Reconstructed after the issue time. Not evidence of prospective skill."}
      </p>
      {!summary ? (
        <p>Summary unavailable</p>
      ) : (
        <dl>
          {counts.map(([k, label]) => (
            <div key={k}>
              <dt>{label}</dt>
              <dd>{summary[k]}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Issues({ ledger, now }: { ledger: ForecastLedger; now: number }) {
  const [mode, setMode] = useState<Mode | "all">("all"),
    [outcome, setOutcome] = useState<Outcome | "all">("all"),
    [page, setPage] = useState(0);
  const matches = ledger.entries
    .filter(
      (e) =>
        (mode === "all" || mode === e.mode) &&
        (outcome === "all" || outcome === e.outcome),
    )
    .sort((a, b) =>
      b.forecast.issue_time!.localeCompare(a.forecast.issue_time!),
    );
  const pages = Math.ceil(matches.length / 8),
    active = Math.min(page, Math.max(0, pages - 1));
  return (
    <section className="panel fc-issues">
      <div className="section-head">
        <div>
          <div className="eyebrow">Issue history</div>
          <h2>Forecast ledger</h2>
        </div>
        <div className="fc-filters controls">
          <label>
            Mode
            <select
              aria-label="Mode"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as typeof mode);
                setPage(0);
              }}
            >
              <option value="all">All modes</option>
              <option value="prospective">Prospective</option>
              <option value="backfill">Backfill</option>
            </select>
          </label>
          <label>
            Outcome
            <select
              aria-label="Outcome"
              value={outcome}
              onChange={(e) => {
                setOutcome(e.target.value as typeof outcome);
                setPage(0);
              }}
            >
              <option value="all">All outcomes</option>
              {Object.entries(labels).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <p className="muted">
        Probability is compared with the threshold stored at issue time. Drivers
        are recorded feature values, not causes.
      </p>
      {matches.length ? (
        <>
          <div
            className="scroll-table fc-scroll"
            role="region"
            aria-label="Forecast issue records"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {[
                    "Issue time · UTC",
                    "Probability / threshold",
                    "Recorded drivers",
                    "Mode",
                    "Outcome / window",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matches.slice(active * 8, active * 8 + 8).map((e) => {
                  const f = e.forecast;
                  return (
                    <tr key={`${e.mode}/${f.issue_time}`}>
                      <th scope="row">
                        <time dateTime={f.issue_time!}>
                          {utc(f.issue_time!)}
                        </time>
                      </th>
                      <td>
                        <strong>{percent(f.probability!)}</strong> /{" "}
                        {percent(f.threshold!)}
                        <small>
                          {f.classification === "alert" ? "Alert" : "No alert"}
                        </small>
                      </td>
                      <td>
                        {f.drivers.map((d) => (
                          <small key={d.feature} title={`${d.feature}: ${d.value}`}>
                            {driverReading(d.feature,d.value)}
                          </small>
                        ))}
                        {f.drivers.length>0 && <details><summary>Raw drivers</summary>{f.drivers.map(d=><small key={d.feature}><code>{d.feature}: {d.value}</code></small>)}</details>}
                      </td>
                      <td>{modeLabel[e.mode]}</td>
                      <td>
                        {labels[e.outcome]}
                        <small>
                          {windowText(f.issue_time!, now, e.outcome)}
                        </small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="fc-pages">
            <span>
              {active * 8 + 1}–{Math.min(matches.length, active * 8 + 8)} of{" "}
              {matches.length} issues
            </span>
            <button
              type="button"
              disabled={active === 0}
              onClick={() => setPage(active - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={active >= pages - 1}
              onClick={() => setPage(active + 1)}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <p role="status">No issues match these filters.</p>
      )}
    </section>
  );
}

export default function Forecast({ data, route, update, now }: ViewProps) {
  const ledger = data.rejected ? null : data.ledger;
  const prospective=ledger?.summaries.find(s=>s.mode==='prospective');
  const scored=prospective ? prospective.hits+prospective.misses+prospective.false_alarms+prospective.correct_negatives : null;
  return (
    <div className="fc-view">
      <header>
        <div className="eyebrow">Forecast / verification</div>
        <h1 id="track-record" tabIndex={-1}>
          Forecast record
        </h1>
        {prospective && <p className="fc-tally"><strong>Prospective</strong> · {scored!+prospective.pending+prospective.unscorable} issued / {prospective.pending} pending / {scored} scored</p>}
      </header>
      <ForecastOutlook data={data} now={now} full/>
      {ledger ? (
        <details className="panel"><summary>Technical Details · outcomes and retrospective backfill</summary>
          <p>Scored counts include only hits, misses, false alarms and correct negatives. Pending and unscorable hours are not negatives.</p>
          {ledger.summaries.map(s=><ModeSummary key={s.mode} mode={s.mode} summary={s}/>)}
          <Issues ledger={ledger} now={now}/>
        </details>
      ) : (
        <section className="panel">
          <h2>Forecast ledger unavailable</h2>
          <p>
            {data.rejected
              ? "Origin evidence did not validate. Issue probabilities are withheld."
              : "No verified issue record is available."}
          </p>
        </section>
      )}
      <section className="panel fc-archive">
        <div className="eyebrow">Training archive / April 2024</div>
        <h2 id="recorded-cases" tabIndex={-1}>
          Recorded cases
        </h2>
        <p className="muted">
          Six historical v1 decisions. These replays are separate from the
          operational ledger.
        </p>
        <div className="fc-case-nav" role="group" aria-label="Recorded case">
          {Array.from({ length: 6 }, (_, i) => (
            <button
              key={i}
              aria-pressed={route.case === i}
              onClick={() => update({ case: i })}
            >
              Case {String(i + 1).padStart(2, "0")}
            </button>
          ))}
        </div>
        <CaseReader key={route.case} id={route.case} />
      </section>
    </div>
  );
}
