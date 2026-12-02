import { useEffect, useMemo, useRef, useState } from "react";
import type { ViewProps } from "../lib/workspace";
import { hour, lines, minute, nearest, utc, type Sample } from "./liveLogic";
type Kind = "xrs" | "speed" | "bz" | "kp";
const meta = {
  xrs: ["GOES XRS-B", "W/m²", "var(--live-amber)"],
  speed: ["Wind speed", "km/s", "var(--live-cyan)"],
  bz: ["Bz GSM", "nT", "var(--live-green)"],
  kp: ["Planetary Kp", "Kp index", "var(--live-amber)"],
} as const;
function Chart({
  kind,
  points,
  end,
  gap,
}: {
  kind: Kind;
  points: Sample[];
  end: number;
  gap: number;
}) {
  const [name, unit, color] = meta[kind],
    log = kind === "xrs",
    bars = kind === "kp",
    start = end - 24 * hour;
  const svg = useRef<SVGSVGElement>(null),
    [width, setWidth] = useState(540),
    [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!svg.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  const left = log ? 60 : 44,
    right = width - 14,
    top = 18,
    bottom = 142;
  const chart = useMemo(() => {
    const visible = points.filter((p) => p.t >= start && p.t <= end),
      values = visible.map((p) => p.v);
    let min = Math.min(...values),
      max = Math.max(...values);
    if (log) {
      min = Math.min(-7, Math.floor(Math.log10(min)));
      max = Math.max(-4, Math.ceil(Math.log10(max || 1e-4)));
      if (!values.length) max = -4;
    } else if (bars) {
      min = 0;
      max = 9;
    } else if (!values.length) {
      min = 0;
      max = 1;
    } else {
      if (kind === "bz") {
        min = Math.min(0, min);
        max = Math.max(0, max);
      }
      const pad = (max - min) * 0.08 || 1;
      min = Math.floor(min - pad);
      max = Math.ceil(max + pad);
    }
    const x = (t: number) =>
        left + ((right - left) * (t - start)) / (24 * hour),
      y = (v: number) =>
        bottom -
        ((bottom - top) * ((log ? Math.log10(v) : v) - min)) / (max - min);
    const ticks = log
      ? Array.from({ length: max - min + 1 }, (_, i) => 10 ** (min + i))
      : bars
        ? [0, 3, 6, 9]
        : [min, (min + max) / 2, max];
    return {
      visible,
      x,
      y,
      ticks,
      path: bars ? "" : lines(visible, gap, x, y),
    };
  }, [points, start, end, log, bars, kind, left, right, gap]);
  const { visible, x, y, ticks, path } = chart,
    idx = active === null ? null : Math.min(active, visible.length - 1),
    p = idx !== null ? visible[idx] : null;
  const value = (v: number) =>
    log ? v.toExponential(2) : String(+v.toFixed(2));
  function pick(clientX: number) {
    const el = svg.current;
    if (!el || !visible.length) return;
    const x0 = clientX - el.getBoundingClientRect().left;
    setActive(
      nearest(visible, start + ((x0 - left) / (right - left)) * 24 * hour),
    );
  }
  return (
    <figure className="live-chart">
      <figcaption>
        <i style={{ background: color }} />
        {name}{" "}
        <span>
          {" "}
          / {unit}
          {log ? " · log scale" : ""}
        </span>
      </figcaption>
      {!visible.length ? (
        <p className="muted">No observations in this 24-hour window.</p>
      ) : (
        <>
          <svg
            ref={svg}
            viewBox={`0 0 ${width} 174`}
            width="100%"
            height="174"
            tabIndex={0}
            role="slider"
            aria-label={`${name} observations; left and right arrows change sample`}
            aria-valuemin={1}
            aria-valuemax={visible.length}
            aria-valuenow={(idx ?? visible.length - 1) + 1}
            aria-valuetext={`${utc(new Date((p ?? visible[visible.length - 1]).t).toISOString())}, ${value((p ?? visible[visible.length - 1]).v)} ${unit}`}
            onFocus={() => setActive((i) => i ?? visible.length - 1)}
            onPointerDown={(e) => pick(e.clientX)}
            onPointerMove={(e) => pick(e.clientX)}
            onKeyDown={(e) => {
              if (!["Home", "End", "ArrowLeft", "ArrowRight"].includes(e.key))
                return;
              e.preventDefault();
              setActive(
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? visible.length - 1
                    : Math.max(
                        0,
                        Math.min(
                          visible.length - 1,
                          (idx ?? visible.length - 1) +
                            (e.key === "ArrowLeft" ? -1 : 1),
                        ),
                      ),
              );
            }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  className="live-chart-rule"
                  x1={left}
                  x2={right}
                  y1={y(t)}
                  y2={y(t)}
                />
                <text x={left - 5} y={y(t) + 3} textAnchor="end">
                  {log
                    ? ((
                        {
                          "1e-7": "B1",
                          "1e-6": "C1",
                          "1e-5": "M1",
                          "1e-4": "X1",
                        } as Record<string, string>
                      )[t.toExponential()] ?? t.toExponential())
                    : value(t)}
                </text>
              </g>
            ))}
            {[0, 0.25, 0.5, 0.75, 1]
              .filter((_, i) => width > 360 || i % 2 === 0)
              .map((f) => (
                <text
                  key={f}
                  x={left + f * (right - left)}
                  y="164"
                  textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}
                >
                  {new Date(start + f * 24 * hour).toISOString().slice(11, 16)}
                </text>
              ))}
            {bars ? (
              visible.map((d) => (
                <rect
                  key={d.t}
                  x={x(d.t)}
                  y={y(d.v)}
                  width={Math.max(
                    1,
                    Math.min(right - x(d.t), (3 / 24) * (right - left)) - 2,
                  )}
                  height={Math.max(1, bottom - y(d.v))}
                  fill={color}
                />
              ))
            ) : (
              <>
                <path d={path} stroke={color} fill="none" strokeWidth="1.7" />
                {visible.map((d, i) =>
                  (i === 0 ||
                    d.t - visible[i - 1].t > gap ||
                    d.id !== visible[i - 1].id) &&
                  (i === visible.length - 1 ||
                    visible[i + 1].t - d.t > gap ||
                    d.id !== visible[i + 1].id) ? (
                    <circle
                      key={d.t}
                      cx={x(d.t)}
                      cy={y(d.v)}
                      r="2"
                      fill={color}
                    />
                  ) : null,
                )}
              </>
            )}
            {p && (
              <g>
                <line
                  x1={x(p.t)}
                  x2={x(p.t)}
                  y1={top}
                  y2={bottom}
                  stroke="currentColor"
                  strokeDasharray="3 4"
                />
                <circle
                  cx={x(p.t)}
                  cy={y(p.v)}
                  r="4"
                  fill={color}
                  stroke="#060912"
                />
              </g>
            )}
          </svg>
          <div className="live-tip" role="status">
            {p
              ? `${utc(new Date(p.t).toISOString().replace(".000", ""))} · ${value(p.v)} ${unit} · ${p.id}`
              : "Time (UTC) · Touch, hover or use arrow keys to inspect."}
          </div>
        </>
      )}
    </figure>
  );
}
export default function Telemetry({ data }: { data: ViewProps["data"] }) {
  const [selected, select] = useState<"X-rays" | "Solar wind" | "Kp">("X-rays"),
    s = data.snapshot,
    end = Date.parse(s.generated_at_utc);
  const series = useMemo(() => {
    const points = (name: string) =>
      [...s.solar_wind.plasma, ...s.solar_wind.magnetic]
        .find((m) => m.name === name)
        ?.trace_15m.map((p) => ({
          t: Date.parse(p.at),
          v: p.value,
          id: p.instrument,
        })) ?? [];
    return {
      xrs: (data.buffer?.samples ?? s.xray.trace_5m).map((p) => ({
        t: Date.parse(p.at),
        v: p.b,
        id: `GOES-${p.satellite}`,
      })),
      speed: points("Speed"),
      bz: points("Bz GSM"),
      kp: s.geomagnetic.series.map((p) => ({
        t: Date.parse(p.at),
        v: p.value,
        id: p.instrument,
      })),
    };
  }, [s, data.buffer]);
  return (
    <section className="panel live-telemetry">
      <div className="section-head">
        <div>
          <span className="eyebrow">Instrument telemetry</span>
          <h2>Last 24 hours</h2>
        </div>
        <div className="controls" aria-label="Telemetry series">
          {(["X-rays", "Solar wind", "Kp"] as const).map((k) => (
            <button
              key={k}
              aria-pressed={selected === k}
              onClick={() => select(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        Window ends {utc(s.generated_at_utc)}. Missing observations are left
        blank.
      </p>
      {selected === "X-rays" ? (
        <Chart
          key="xrs"
          kind="xrs"
          points={series.xrs}
          end={end}
          gap={(data.buffer ? 1 : 5) * minute}
        />
      ) : selected === "Kp" ? (
        <Chart key="kp" kind="kp" points={series.kp} end={end} gap={3 * hour} />
      ) : (
        <div className="grid2">
          <Chart
            kind="speed"
            points={series.speed}
            end={end}
            gap={15 * minute}
          />
          <Chart kind="bz" points={series.bz} end={end} gap={15 * minute} />
        </div>
      )}
      <small>
        {selected === "X-rays"
          ? "Long-channel X-ray flux · 0.1–0.8 nm"
          : selected === "Kp"
            ? "Each bar represents a three-hour geomagnetic interval."
            : "Upstream speed and north–south magnetic field use separate vertical scales."}
      </small>
    </section>
  );
}
