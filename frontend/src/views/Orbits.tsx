import { useEffect, useMemo, useRef, useState } from "react";
import { dateWindow, names, positions, sunlight } from "../lib/geometry";
import type { ViewProps } from "../lib/workspace";
import { duration, lightJourney, type LightJourney } from "./orbit-light";
import "./Orbits.css";

type System = { xyz: number[]; distance: number }[];
const example = "2026-12-31";

function Bearings({ p, selected }: { p: System; selected: number }) {
  return (
    <figure className="panel orb-map">
      <figcaption>
        <span className="eyebrow">Orbital plot</span>
        <h2>Planetary bearings</h2>
        <p className="muted">Looking down on the ecliptic · not to scale</p>
      </figcaption>
      <svg
        viewBox="0 0 460 350"
        role="img"
        aria-label={`Sun-centred orbital bearings for eight planets. Earth${selected === 2 ? "" : ` and ${names[selected]}`} highlighted. Ring spacing is not to scale.`}
      >
        <defs>
          <radialGradient id="orb-sun-halo">
            <stop stopColor="#ffc267" stopOpacity=".60" />
            <stop offset=".25" stopColor="#ffb84c" stopOpacity=".27" />
            <stop offset="1" stopColor="#ffb84c" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform="translate(230 176)">
          <path
            className="orb-axes"
            d="M-164 0H164 M0 -164V164 M-116 -116L116 116 M-116 116L116 -116"
          />
          {p.map((_, i) => (
            <circle key={i} r={29 + i * 17} className="orb-track" />
          ))}
          <circle r="38" fill="url(#orb-sun-halo)" />
          <circle r="8" fill="#ffbe57" />
          <text className="orb-sun-label" textAnchor="middle" y="22">
            SUN
          </text>
          {p.map(({ xyz: [x, y] }, i) => {
            const a = Math.atan2(y, x),
              r = 29 + i * 17,
              cx = r * Math.cos(a),
              cy = -r * Math.sin(a),
              active = i === selected || i === 2;
            return (
              <g
                key={i}
                className={
                  i === 2
                    ? "orb-earth"
                    : i === selected
                      ? "orb-dest"
                      : "orb-other"
                }
              >
                <title>{names[i]}</title>
                {active && (
                  <>
                    <line
                      x1={cx * 0.17}
                      y1={cy * 0.17}
                      x2={cx}
                      y2={cy}
                      stroke="currentColor"
                      strokeDasharray="2 4"
                      opacity=".6"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r="8"
                      fill="none"
                      stroke="currentColor"
                      opacity=".5"
                    />
                  </>
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={active ? 4.5 : 3.4}
                  fill="currentColor"
                />
                {active && (
                  <text
                    x={cx + (cx < 0 ? -11 : 11)}
                    y={cy + (i === 2 ? -8 : 12)}
                    textAnchor={cx < 0 ? "end" : "start"}
                  >
                    {names[i]}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <p className="orb-map-note">
        <span>J2000 ecliptic</span>
        <span>00:00 UTC</span>
      </p>
    </figure>
  );
}

function Readout({ p, index }: { p: System; index: number }) {
  return (
    <article
      className={`panel orb-readout ${index === 2 ? "orb-earth" : "orb-dest"}`}
    >
      <span className="eyebrow">
        {index === 2 ? "Reference" : "Destination"}
      </span>
      <h3>
        <i />
        {names[index]}
      </h3>
      <strong>{sunlight(p, index).toFixed(2)}×</strong>
      <small>Earth sunlight</small>
      <div className="orb-readout-end">
        <b>{p[index].distance.toFixed(3)} AU</b>
        <small>from the Sun</small>
      </div>
    </article>
  );
}

function Pulse({ journey }: { journey: LightJourney }) {
  const { stops, difference } = journey,
    last = stops[stops.length - 1];
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [progress, setProgress] = useState(0),
    [running, setRunning] = useState(false),
    [speed, setSpeed] = useState(1);
  const fraction = useRef(0);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function change() {
      setReduced(motion.matches);
      if (motion.matches) {
        setRunning(false);
        fraction.current = 0;
        setProgress(0);
      }
    }
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!running || reduced) return;
    const start = performance.now(),
      from = fraction.current;
    const interval = window.setInterval(() => {
      const next = Math.min(
        1,
        from + ((performance.now() - start) * speed) / 8000,
      );
      fraction.current = next;
      setProgress(next);
      if (next === 1) setRunning(false);
    }, 40);
    return () => window.clearInterval(interval);
  }, [running, reduced, speed]);
  function reset() {
    setRunning(false);
    fraction.current = 0;
    setProgress(0);
  }
  function toggle() {
    if (progress === 1) {
      fraction.current = 0;
      setProgress(0);
    }
    setRunning(!running);
  }
  return (
    <section className="panel orb-pulse">
      <span className="eyebrow">Light travel time</span>
      <h2>Follow the Light</h2>
      <p className="muted">
        One electromagnetic pulse leaves the Sun. Compare when the same light
        reaches each orbit.
      </p>
      {!reduced && (
        <div className="orb-playback">
          <button type="button" className="orb-play" onClick={toggle}>
            <span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span>{" "}
            {running
              ? "Pause"
              : progress === 1
                ? "Replay"
                : progress > 0
                  ? "Resume"
                  : "Play"}
          </button>
          <button type="button" onClick={reset}>
            Reset
          </button>
          <label>
            Speed{" "}
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              <option value={0.5}>0.5×</option>
              <option value={1}>1×</option>
              <option value={2}>2×</option>
            </select>
          </label>
        </div>
      )}
      <div className="orb-pulse-track" aria-hidden="true">
        <div style={{ width: `${(reduced ? 1 : progress) * 100}%` }} />
        {stops.map((s) => (
          <i
            key={s.name}
            style={{ left: `${(s.seconds / last.seconds) * 100}%` }}
            className={
              reduced || progress >= s.seconds / last.seconds ? "arrived" : ""
            }
          />
        ))}
      </div>
      <p className="orb-clock">
        {reduced
          ? "Static arrival sequence"
          : `Compressed time · ${duration(progress * last.seconds)} elapsed`}
      </p>
      <ol>
        {stops.map((s) => (
          <li key={s.name}>
            <span>{s.name}</span>
            <b>{duration(s.seconds)}</b>
          </li>
        ))}
      </ol>
      <p className="orb-delta">
        {stops.length === 1
          ? "Earth only · one arrival"
          : `${last.name} receives the pulse ${duration(difference)} after ${stops[0].name}.`}
      </p>
    </section>
  );
}

export default function Orbits({ route, update, now }: ViewProps) {
  const w = dateWindow(now),
    p = useMemo(() => positions(route.date), [route.date]);
  const selected = names.findIndex((n) => n.toLowerCase() === route.planet);
  return (
    <div className="orb-view">
      <header className="orb-heading">
        <span className="eyebrow">Solar system / Orbital geometry</span>
        <h1>Orbits</h1>
        <p className="muted">
          Compare sunlight and light travel time across the solar system.
        </p>
      </header>
      <section
        aria-label="Orbital comparison controls"
        className="orb-settings panel"
      >
        <div className="orb-date">
          <label>
            UTC date{" "}
            <input
              type="date"
              min={w.min}
              max={w.max}
              value={route.date}
              onChange={(e) => {
                const v = e.target.value;
                if (v >= w.min && v <= w.max && positions(v))
                  update({ date: v });
              }}
            />
          </label>
          <button
            type="button"
            disabled={w.today < w.min || w.today > w.max}
            onClick={() => update({ date: w.today })}
          >
            Today
          </button>
          <button
            type="button"
            disabled={example < w.min || example > w.max}
            onClick={() => update({ date: example })}
          >
            {example}
          </button>
        </div>
        <div
          className="orb-planets"
          role="group"
          aria-label="Compare Earth with a planet"
        >
          {names.map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={selected === i}
              onClick={() => update({ planet: name.toLowerCase() })}
            >
              {name}
            </button>
          ))}
        </div>
      </section>
      {p && selected >= 0 ? (
        <div className="orb-layout">
          <Bearings p={p} selected={selected} />
          <div className="orb-compare">
            <div className="orb-readouts">
              <Readout p={p} index={2} />
              {selected !== 2 && <Readout p={p} index={selected} />}
            </div>
            <Pulse
              key={`${route.view}/${route.date}/${route.planet}`}
              journey={lightJourney(p, selected)}
            />
          </div>
        </div>
      ) : (
        <p role="status">No orbital geometry for this date or planet.</p>
      )}
      <aside className="orb-method">
        <b>What this measures</b>
        <p>
          Sunlight is the inverse-square irradiance relative to Earth on the
          same UTC date, above any atmosphere. Light time uses heliocentric
          distance divided by the speed of light. Neither is a surface dose or a
          forecast of energetic particle arrival.
        </p>
        <small>
          Approximate positions: JPL planetary elements · schematic rings
          preserve bearings, not distances.
        </small>
      </aside>
    </div>
  );
}
