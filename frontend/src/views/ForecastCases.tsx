import {useEffect,useState} from 'react';
import {parseOutcome,parseTrace,verdict} from './forecast-record';
import type {RecordedTrace,RecordedOutcome} from './forecast-record';
const percent=(p:number)=>`${(p*100).toFixed(2)}%`;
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
export default function CaseReader({ id }: { id: number }) {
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
