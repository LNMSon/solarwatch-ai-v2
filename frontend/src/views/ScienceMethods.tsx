import { useState } from "react";

import type { ModelCard, Reliability, Score } from "../types/solarwatch";


const names: Record<string, string> = {
  climatology: "Climatology",
  persistence: "Fitted persistence",
  v1_frozen: "Frozen v1",
  v1_refit: "Refit v1",
  tree: "Gradient-boosted tree",
  tcn: "Temporal convolutional network",
  blend75: "75% TCN blend",
};
export const name = (id: string) => names[id] ?? id;
export const count = (n: number) => n.toLocaleString("en-US");
export const num = (n: number | null | undefined, digits = 4) =>
  n == null ? "—" : n.toFixed(digits);
export const signed = (n: number | null | undefined, digits = 6) =>
  n == null ? "—" : (n > 0 ? "+" : "") + num(n, digits);
export const pct = (n: number | null) =>
  n === null ? "—" : `${(100 * n).toFixed(1)}%`;
const metrics = {
  brier: "Brier score",
  pr_auc: "PR-AUC (AP)",
  roc_auc: "ROC-AUC",
  ece: "Calibration error (ECE)",
  bias: "Signed bias",
  bss_climatology: "Brier skill vs climatology",
  bss_persistence: "Brier skill vs persistence",
  precision: "Precision",
  recall: "Recall",
  f1: "F1",
} satisfies Partial<Record<keyof Score, string>>;
type Metric = keyof typeof metrics;
export function Comparisons({ card }: { card: ModelCard }) {
  const [subset, setSubset] = useState("matched");
  const [metric, setMetric] = useState<Metric>("brier");
  const ids = new Set([
    "climatology",
    "persistence",
    "v1_frozen",
    "v1_refit",
    "tree",
    "tcn",
    card.candidate,
  ]);
  const rows = card.metrics.filter(
    (r) => r.subset === subset && ids.has(r.model),
  );
  function interval(id: string, key: string) {
    const ci = card.intervals.find(
      (i) => i.model === id && i.metric === `${subset}/${key}`,
    );
    return ci && ci.low !== null && ci.high !== null
      ? `${signed(ci.low)} to ${signed(ci.high)}`
      : "—";
  }
  return (
    <section className="panel">
      <div className="eyebrow">01 / Holdout comparison</div>
      <h2>Which models did the blend beat?</h2>
      <p>
        Compare probability errors on the same hours first. A negative paired
        difference favors the candidate; an interval crossing zero does not
        distinguish the models.
      </p>
      <div className="sci-tools">
        <label>
          Cohort{" "}
          <select value={subset} onChange={(e) => setSubset(e.target.value)}>
            <option value="matched">Matched hours</option>
            <option value="native">Native eligibility</option>
          </select>
        </label>
        <label>
          Metric{" "}
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as Metric)}
          >
            {Object.entries(metrics).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted">
        {subset === "matched"
          ? "Matched: every model sees the same eligible, observable issue hours."
          : "Native: each model uses its own eligible histories; paired differences still use the actual intersection with the candidate."}
      </p>
      <div
        className="scroll-table"
        tabIndex={0}
        role="region"
        aria-label="Scrollable holdout scores"
      >
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Eligible / scored / positive</th>
              <th>{metrics[metric]}</th>
              <th>Metric 95% CI</th>
              <th>Candidate − model Brier, paired 95% CI</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.model}
                className={r.model === card.candidate ? "sci-candidate" : ""}
              >
                <th scope="row">{name(r.model)}</th>
                <td>{[r.issued, r.n, r.positive].map(count).join(" / ")}</td>
                <td>
                  {metric === "bias" ? signed(r[metric]) : num(r[metric], 6)}
                </td>
                <td>{interval(r.model, metric)}</td>
                <td>{interval(r.model, "candidate_minus_model_brier")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No {subset} scores in this card.</p>}
      <p className="muted">
        Brier is mean squared probability error (lower is better). Intervals use
        paired seven-day blocks, not independent hours or episodes. The frozen
        review found an advantage over four references, not over either
        component learner.
      </p>
    </section>
  );
}
export function ReliabilityPlot({ card }: { card: ModelCard }) {
  const [bin, setBin] = useState(0);
  const ids = [
    "v1_frozen",
    ...(card.candidate && card.candidate !== "v1_frozen"
      ? [card.candidate]
      : []),
  ];
  const bins = card.reliability.filter((b) => ids.includes(b.model));
  const index = (b: Reliability) => Math.round(10 * b.lower);
  const x = (p: number) => 46 + 260 * p,
    y = (p: number) => 206 - 180 * p;
  return (
    <section className="panel">
      <div className="eyebrow">02 / Reliability</div>
      <h2>Do the probabilities line up?</h2>
      <p>
        Each point is one populated tenth of the prediction range. Above the
        dashed line, events happened more often than predicted.
      </p>
      <div className="sci-chart-wrap">
        <svg
          viewBox="0 0 336 250"
          role="img"
          aria-label="Matched holdout reliability: predicted probability versus observed event frequency"
        >
          <rect
            x={x(bin / 10)}
            y="26"
            width="26"
            height="180"
            fill="#62d9dd"
            opacity=".09"
          />
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <path
                className="sci-grid"
                d={`M46 ${y(t)}H306 M${x(t)} 26V206`}
              />
              <text x={x(t)} y="221" textAnchor="middle">
                {t * 100}%
              </text>
              <text x="40" y={y(t) + 3} textAnchor="end">
                {t * 100}%
              </text>
            </g>
          ))}
          <text x="46" y="13">
            Observed frequency
          </text>
          <text x="176" y="241" textAnchor="middle">
            Mean predicted probability
          </text>
          <path
            d="M46 206L306 26"
            fill="none"
            stroke="#a1b3c6"
            strokeDasharray="4 4"
          />
          {bins.map((b) =>
            b.n > 0 && b.predicted !== null && b.observed !== null ? (
              <g
                key={`${b.model}${b.lower}`}
                className={b.model === "v1_frozen" ? "sci-v1" : "sci-v2"}
              >
                {b.model === "v1_frozen" ? (
                  <rect
                    x={x(b.predicted) - 3}
                    y={y(b.observed) - 3}
                    width="6"
                    height="6"
                  />
                ) : (
                  <circle cx={x(b.predicted)} cy={y(b.observed)} r="3.7" />
                )}
              </g>
            ) : null,
          )}
          {Array.from({ length: 10 }, (_, i) => (
            <rect
              key={i}
              x={x(i / 10)}
              y="26"
              width="26"
              height="180"
              fill="transparent"
              onPointerMove={() => setBin(i)}
              onClick={() => setBin(i)}
            />
          ))}
        </svg>
        <div className="sci-detail">
          <label htmlFor="sci-bin">Inspect prediction bin</label>
          <select
            id="sci-bin"
            value={bin}
            onChange={(e) => setBin(Number(e.target.value))}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i}>
                {i * 10}–{(i + 1) * 10}%
              </option>
            ))}
          </select>
          <div aria-live="polite">
            {ids.map((id) => {
              const b = bins.find((p) => p.model === id && index(p) === bin);
              return (
                <div key={id} className="sci-readout">
                  <strong>
                    <span
                      aria-hidden="true"
                      className={id === "v1_frozen" ? "sci-key-a" : "sci-key-b"}
                    />
                    {name(id)}
                  </strong>
                  <p>
                    {!b
                      ? "Bin not reported"
                      : b.n === 0
                        ? "0 hours · empty bin"
                        : `${count(b.n)} hours · ${pct(b.predicted)} predicted · ${pct(b.observed)} observed`}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
