import { useEffect, useState } from "react";
import type { ViewProps } from "../lib/workspace";
import type {
  ForecastLedger,
  Mode,
  Outcome,
  Summary,
} from "../types/solarwatch";
import {
  parseOutcome,
  parseTrace,
  verdict,
  windowText,
} from "./forecast-record";
import type { RecordedOutcome, RecordedTrace } from "./forecast-record";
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
const utc = (s: string) => s.replace("T", " ").replace("Z", "");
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

async function archiveJSON(
  path: string,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}${path}`, {
    signal,
  });
  if (!response.ok) throw Error(`Archive HTTP ${response.status}`);
  return response.json();
}
function FluxChart({ trace }: { trace: RecordedTrace }) {
  const logs = trace.bands.flatMap((b) =>
    b.flatMap((v) => (v === null ? [] : [Math.log10(v)])),
  );
  if (!logs.length) return <p>No flux samples available.</p>;
  const low = Math.floor(Math.min(...logs)),
    high = Math.max(low + 1, Math.ceil(Math.max(...logs)));
  const ypos = (v: number) => 14 + (100 * (high - v)) / (high - low);
  return (
    <figure className="fc-chart">
      <figcaption>
        <strong>Pre-issue X-ray flux</strong> <span>W/m² · log scale</span>
      </figcaption>
      <svg
        viewBox="0 0 540 135"
        role="img"
        aria-label={
          "Recorded X-ray flux from " +
          trace.start +
          " to " +
          trace.last +
          " UTC. Missing minutes appear as gaps. Exact values follow."
        }
      >
        {Array.from({ length: high - low + 1 }, (_, i) => {
          const v = high - i,
            y = ypos(v);
          return (
            <g key={v}>
              <line x1="45" x2="528" y1={y} y2={y} stroke="#34445b" />
              <text x="3" y={y + 4}>
                1e{v}
              </text>
            </g>
          );
        })}
        {[0, 1].map((band) => {
          let move = true;
          const path = trace.bands
            .map((pair, i) => {
              const v = pair[band];
              if (v === null) {
                move = true;
                return "";
              }
              const cmd = move ? "M" : "L";
              move = false;
              return `${cmd}${45 + (483 * i) / 59},${ypos(Math.log10(v))}`;
            })
            .join(" ");
          return (
            <path
              key={band}
              d={path}
              fill="none"
              stroke={band ? "#f1ba64" : "#68d9e5"}
              strokeWidth="2"
              strokeDasharray={band ? undefined : "4 2"}
            />
          );
        })}
        <text x="45" y="132">
          {trace.start.slice(-5)}
        </text>
        <text x="528" y="132" textAnchor="end">
          {trace.last.slice(-5)} UTC
        </text>
      </svg>
      <div className="fc-legend">
        <span>– – A · short band</span>
        <span>━━ B · long band</span>
      </div>
      <details>
        <summary>Recorded minute values</summary>
        <div
          className="fc-samples"
          tabIndex={0}
          role="region"
          aria-label="Recorded flux values"
        >
          <table>
            <thead>
              <tr>
                <th>Minute from start</th>
                <th>A (W/m²)</th>
                <th>B (W/m²)</th>
              </tr>
            </thead>
            <tbody>
              {trace.bands.map((pair, i) => (
                <tr key={i}>
                  <th scope="row">{i}</th>
                  {pair.map((v, j) => (
                    <td key={j}>{v ?? "Missing"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
declare const __V1_THRESHOLD__: number;
function CaseReader({ id }: { id: number }) {
  const [data, setData] = useState<{ trace: RecordedTrace; t: number } | null>(
      null,
    ),
    [traceError, setTraceError] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [revealed, setRevealed] = useState(false),
    [result, setResult] = useState<RecordedOutcome | null>(null),
    [outcomeError, setOutcomeError] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    archiveJSON(`archive/trace-${id}.json`, ctrl.signal)
      .then((raw) => {
        const trace = parseTrace(raw);
        if (!ctrl.signal.aborted) setData({ trace, t: __V1_THRESHOLD__ });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setTraceError(true);
      });
    return () => ctrl.abort();
  }, [id, attempt]);
  useEffect(() => {
    if (!revealed) return;
    const ctrl = new AbortController();
    archiveJSON(`archive/outcome-${id}.json`, ctrl.signal)
      .then(parseOutcome)
      .then((value) => {
        if (!ctrl.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setOutcomeError(true);
      });
    return () => ctrl.abort();
  }, [id, revealed]);
  if (!data)
    return (
      <div role="status">
        {traceError ? (
          <>
            Trace unavailable.{" "}
            <button
              onClick={() => {
                setTraceError(false);
                setAttempt((a) => a + 1);
              }}
            >
              Retry trace
            </button>
          </>
        ) : (
          "Loading recorded trace…"
        )}
      </div>
    );
  const { trace, t } = data;
  return (
    <>
      <div className="fc-case-layout">
        <FluxChart trace={trace} />
        <section className="fc-decision">
          <div className="eyebrow">Recorded v1 decision</div>
          <h3>
            {trace.p === null
              ? "Abstained"
              : trace.p >= t
                ? "Alert"
                : "No alert"}
          </h3>
          <p>
            {trace.p === null
              ? "Missing input minutes; no probability was issued."
              : `Probability ${percent(trace.p)} · threshold ${percent(t)}`}
          </p>
          <dl>
            <dt>Issued · UTC</dt>
            <dd>{trace.utc}</dd>
            <dt>Window closes · UTC</dt>
            <dd>{trace.end}</dd>
          </dl>
        </section>
      </div>
      <div className="fc-reveal">
        <div className="eyebrow">Edited report / following 6 hours</div>
        {!revealed ? (
          <>
            <p>
              The future report is hidden. Compare the trace and the v1 decision
              before revealing it.
            </p>
            <button onClick={() => setRevealed(true)}>Reveal outcome</button>
          </>
        ) : (
          <>
            <div role="status">
              {outcomeError ? (
                "Outcome unavailable. Reset to try again."
              ) : !result ? (
                "Loading outcome…"
              ) : (
                <>
                  <h3>
                    {verdict(trace.p, t, result.events)}
                    {result.events?.length
                      ? ` · ${result.events.map((e) => e[1]).join(", ")}`
                      : ""}
                  </h3>
                  <p>
                    {result.events === null
                      ? "Outcome evidence is missing. This is not a verified negative."
                      : result.events.length
                        ? result.events
                            .map(([at, cls]) => `${cls} onset at ${at} UTC`)
                            .join("; ")
                        : "No new M1+ onset was recorded in this window."}
                  </p>
                  <div className="fc-sources">
                    {result.sources.map((s) => (
                      <a key={s.url} href={s.url}>
                        {s.product} · {s.date}
                      </a>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button
              onClick={() => {
                setRevealed(false);
                setOutcomeError(false);
                setResult(null);
              }}
            >
              Reset reveal
            </button>
          </>
        )}
      </div>
    </>
  );
}
export default function Forecast({ data, route, update, now }: ViewProps) {
  const ledger = data.rejected ? null : data.ledger;
  return (
    <div className="fc-view">
      <header>
        <div className="eyebrow">Forecast / verification</div>
        <h1 id="track-record" tabIndex={-1}>
          Forecast record
        </h1>
        <p className="muted">
          New M1+ flare onsets in the six hours after issue. Read on-time
          forecasts separately from reconstructed issues.
        </p>
      </header>
      <div className="grid2 fc-summaries">
        {(["prospective", "backfill"] as const).map((mode) => (
          <ModeSummary
            key={mode}
            mode={mode}
            summary={ledger?.summaries.find((s) => s.mode === mode)}
          />
        ))}
      </div>
      {ledger ? (
        <Issues ledger={ledger} now={now} />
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
