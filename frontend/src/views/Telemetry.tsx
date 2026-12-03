import {useMemo,useState} from 'react';
import type {ViewProps} from '../lib/workspace';
import {hour, minute, utc} from './liveLogic';
import Chart from './TelemetryChart';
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
