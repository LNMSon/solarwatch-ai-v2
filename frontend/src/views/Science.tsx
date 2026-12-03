import { useState } from "react";
import type { ViewProps } from "../lib/workspace";
import type { ModelCard } from "../types/solarwatch";
import "./science.css";

import { Comparisons, ReliabilityPlot, count, name, num, signed, pct } from "./ScienceMethods";
import { utc } from "./liveLogic";
function Stress({ card }: { card: ModelCard }) {
  const [b, setB] = useState(0.98),
    [drop, setDrop] = useState(false);
  const rows = card.stress.filter(
    (s) =>
      s.subset === "available" &&
      s.b_scale === b &&
      s.dropout === (drop ? "yes" : "no") &&
      (s.model === "v1_frozen" || s.model === card.candidate),
  );
  return (
    <section className="panel">
      <div className="eyebrow">03 / Channel stress test</div>
      <h2>What happens when channel A goes missing?</h2>
      <p>
        Frozen v1 needs 60 consecutive paired A/B minutes. The candidate reads B
        alone. Hold the B scale fixed and compare the two signed A shifts; only
        the B change affects the candidate.
      </p>
      <div className="sci-tools">
        <label>
          B scale{" "}
          <select value={b} onChange={(e) => setB(Number(e.target.value))}>
            <option value="0.98">−2% (×0.98)</option>
            <option value="1.02">+2% (×1.02)</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={drop}
            onChange={(e) => setDrop(e.target.checked)}
          />{" "}
          Seeded 50% A-minute dropout
        </label>
      </div>
      <div
        className="scroll-table"
        tabIndex={0}
        role="region"
        aria-label="Scrollable stress comparison"
      >
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>A shift</th>
              <th>Coverage-eligible / scheduled</th>
              <th>Scored hours</th>
              <th>Δ Brier</th>
              <th>Δ bias</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.model}${r.a_scale}`}>
                <th scope="row">{name(r.model)}</th>
                <td>{signed((r.a_scale - 1) * 100, 2)}%</td>
                <td>
                  {count(r.issued)} / {count(r.input_eligible)}
                </td>
                <td>{count(r.scored)}</td>
                <td>
                  {r.brier_delta === null ? "Undefined" : signed(r.brier_delta)}
                </td>
                <td>
                  {r.bias_delta === null ? "Undefined" : signed(r.bias_delta)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No matching stress rows in this card.</p>}
      <p className="muted">
        In the 2 Dec 2026 supplement, dropout left v1 eligible for 0 / 5,058
        hours versus 4,839 / 5,058 for the blend. No scored v1 hours means
        undefined error, not zero error. This is a seeded simulation with fixed
        labels, not measured service uptime.
      </p>
    </section>
  );
}
export default function Science({ data }: ViewProps) {
  const { card, snapshot, saved } = data;
  const row = card?.metrics.find(s => s.model === card.candidate && s.subset === "matched");
  const reference = card?.metrics.find(s => s.model === "climatology" && s.subset === "matched");
  const dropout=card?.stress.find(r=>r.model===card.candidate && r.subset==="available" && r.dropout==="yes" && r.a_scale<1 && r.b_scale<1);
  return (
    <div className="sci-view">
      <header className="sci-header">
        <h1>Forecast science</h1>
        {row && reference && <>
          <p>On {count(row.n)} matched holdout hours, the blend had lower probability error than climatology.</p>
          <div className="score-line">{[[num(row.brier), 'Blend Brier score'], [num(reference.brier), 'Climatology']].map(([v,k])=><div key={k}><strong>{v}</strong><span>{k}</span></div>)}</div>
          <p>At the {card?.threshold == null ? 'unreported' : (100*card.threshold).toFixed(2)+'%'} threshold: <strong>{pct(row.precision)} precision</strong> and <strong>{pct(row.recall)} recall</strong>. The alert caught {count(row.tp)} of {count(row.positive)} positive issue hours.</p>
          <small>Retrospective evaluation, not prospective performance.</small>
        </>}
      </header>
      {card ? (
        <details className="sci-evidence panel"><summary>Technical Details · methods, reliability and simulated dropout</summary>
          {row && <p>Matched holdout: AP {num(row.pr_auc,3)}, ROC-AUC {num(row.roc_auc,3)}, Brier skill vs climatology {row.bss_climatology===null?"unavailable":signed(100*row.bss_climatology,1)+"%"}.</p>}
          <Comparisons card={card} />
          <ReliabilityPlot card={card} />
          {dropout && <p>Simulated A dropout: {pct(dropout.issued/dropout.input_eligible)} eligible ({count(dropout.issued)} / {count(dropout.input_eligible)} scheduled hours), not accuracy or uptime.</p>}
          <Stress card={card} />
        </details>
      ) : (
        <p className="panel">
          No validated model card accompanies this bulletin. Holdout scores,
          calibration and stress rows are unavailable.
        </p>
      )}
      <section className="panel">
        <div className="eyebrow">Interpretation / Limits</div>
        <h2>Retrospective skill is not operational proof.</h2>
        <p>
          The prediction concerns a reported M1+ onset anywhere on the Sun—not a
          localized flare, personal radiation dose or site-specific impact.
          Edited reports can miss events. Three-seed spread is not a predictive
          interval.
        </p>
        <p>
          Reconstructed forecasts are not prospective evidence.
          Validation was reused for model selection and calibration;
          aggregate bias cannot guarantee calibration within individual bins.
        </p>
        <div className="sci-links">
          <a href="./study/results.json">Original v1 study ↗</a>
          <a href="./archive/model_card.json">Frozen v2 model card ↗</a>
          <a href="./archive/sprint2-supplement.json">
            2 Dec 2026 supplement ↗
          </a>
        </div>
      </section>
      <details className="panel sci-provenance">
        <summary>Model and bulletin provenance · {card ? card.status.replaceAll("_"," ") : "Model card unavailable"}</summary>
        <p>{saved ? "Archived" : "Published"} bulletin: <time>{utc(snapshot.generated_at_utc)}</time> · Active version: {card?.active_version ?? "none"}.</p>
        {card && <p>Target: {card.target}</p>}
        <p><a href="./archive/sprint2-export.json">2 Dec 2026 export receipt</a>: 0.391 ms median warm CPU inference; p95 {card?.cpu_p95_ms == null ? "unavailable" : `${num(card.cpu_p95_ms,3)} ms`}. These times exclude data fetching, feature extraction and rendering.</p>
      </details>
    </div>
  );
}
