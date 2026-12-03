import { useEffect, useMemo, useRef, useState } from "react";
import { dateWindow, names, positions, sunlight } from "../lib/geometry";
import type { ViewProps } from "../lib/workspace";
import { duration, lightJourney } from "./orbit-light";
import SpaceViewport from "./SpaceViewport";
import OrbitalPlate from "./OrbitalPlate";
import "./Orbits.css";
type GeometryProps = Pick<ViewProps, "route" | "update" | "now">;
export default function Orbits({ route, now, update }: GeometryProps) {
  const w = dateWindow(now),
    yearEnd = route.date.slice(0, 4) + "-12-31",
    p = useMemo(() => positions(route.date)!, [route.date]),
    i = names.findIndex((n) => n.toLowerCase() === route.planet),
    journey = useMemo(() => lightJourney(p, i), [p, i]),
    last = journey.stops.at(-1)!;
  const [focus, setFocus] = useState(true),
    [yaw, setYaw] = useState(0.28),
    [tilt, setTilt] = useState(0.68),
    [zoom, setZoom] = useState(1),
    [elapsed, setElapsed] = useState(0),
    [playing, play] = useState(false),
    [speed, setSpeed] = useState(1),
    [layers, setLayers] = useState({ labels: true, paths: true }),
    [reduced, reduce] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const cursor = useRef(0),
    map = useRef<HTMLElement>(null);
  const comparison = `${route.date}/${route.planet}`;
  const [previous, setPrevious] = useState(comparison);
  if (comparison !== previous) {
    setPrevious(comparison);
    cursor.current = 0;
    setElapsed(0);
    play(false);
    setFocus(true);
  }
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)"),
      change = () => {
        reduce(m.matches);
        if (m.matches) play(false);
      };
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let frame = 0,
      prior = 0,
      visible = false;
    function tick(t: number) {
      if (prior)
        cursor.current = Math.min(
          last.seconds,
          cursor.current + ((t - prior) * last.seconds * speed) / 8000,
        );
      prior = t;
      setElapsed(cursor.current);
      if (cursor.current === last.seconds) play(false);
      else frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      prior = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    observer.observe(map.current!);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [playing, speed, last.seconds]);
  const pick = (j: number) => update({ planet: names[j].toLowerCase() });
  function reset() {
    setYaw(0.28);
    setTilt(0.68);
    setZoom(1);
  }
  function scale(f: number) {
    setZoom((z) => Math.min(4, Math.max(0.55, z * f)));
  }
  function toggle() {
    if (elapsed === last.seconds) {
      cursor.current = 0;
      setElapsed(0);
    }
    play(!playing);
  }
  return (
    <div className="orb-view">
      <header className="orb-heading">
        <h1>Solar System</h1>
        <p>Light from one Sun, received at different times.</p>
      </header>
      <div className="orb-layout">
        <section className="orb-pulse">
          <h2>Follow the light</h2>
          <ol>
            {journey.stops.map((s) => (
              <li key={s.name}>
                <span>{s.name}</span>
                <b>{duration(s.seconds)}</b>
                <span>{elapsed >= s.seconds ? "Arrived" : "Arrival"}</span>
              </li>
            ))}
          </ol>
          <p className="orb-delta">
            {i === 2
              ? "One Earth arrival"
              : `+${duration(journey.difference)} to ${last.name}`}{" "}
            · independently rounded
          </p>
          <div className="orb-intensity">
            <strong>{sunlight(p, i).toFixed(2)}×</strong> Earth sunlight at{" "}
            {names[i]}
          </div>
          <div className="orb-playback">
            <button
              type="button"
              className="orb-play"
              onClick={toggle}
              disabled={reduced}
            >
              {playing
                ? "Pause"
                : elapsed === last.seconds
                  ? "Replay"
                  : elapsed
                    ? "Resume"
                    : "Play"}
            </button>
            <button
              onClick={() => {
                play(false);
                setElapsed(0);
                cursor.current = 0;
              }}
            >
              Reset
            </button>
            <label>
              Speed{" "}
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[0.5, 1, 2].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="orb-clock">
            {reduced
              ? "Static arrival sequence"
              : `Compressed time · ${duration(elapsed)} elapsed`}
          </p>
          <p className="orb-explain">
            Electromagnetic light, not particle arrival. Distances use JPL
            geometry, not the compressed drawing.
          </p>
        </section>
        <figure className="orb-map" ref={map}>
          <figcaption>
            <h2>{focus ? names[i] : "System overview"}</h2>
            <details className="orb-display">
              <summary>Display settings</summary>
              <div className="orb-display-options">
                <button onClick={() => { setFocus(!focus); reset(); }}>
                  {focus ? "System overview" : `Focus ${names[i]}`}
                </button>
                <label><input type="checkbox" checked={layers.paths} onChange={e => setLayers({...layers, paths:e.target.checked})} /> Orbital paths (3D)</label>
                <label><input type="checkbox" checked={layers.labels} onChange={e => setLayers({...layers, labels:e.target.checked})} /> Planet labels (3D)</label>
              </div>
            </details>
          </figcaption>
          <SpaceViewport
            state={{
              date: route.date,
              selected: i,
              elapsed,
              focus,
              yaw,
              tilt,
              zoom,
              grid: false,
              ...layers,
            }}
            description={
              focus
                ? `Focused on ${names[i]}; use arrow keys to orbit, plus or minus to zoom and Home to reset`
                : "System overview; eight planetary paths"
            }
            move={(x, y) => {
              setYaw((a) => a + (x * Math.PI) / 180);
              setTilt((a) =>
                Math.min(1.5, Math.max(-1.5, a + (y * Math.PI) / 180)),
              );
            }}
            zoom={scale}
            reset={reset}
            fallback={
              <OrbitalPlate
                angles={p.map((v) => Math.atan2(v.xyz[1], v.xyz[0]))}
                focus={focus ? i : undefined}
                onPick={pick}
              />
            }
          />
          <p className="orb-map-note">
            <span>{route.date} · 00:00 UTC</span>
            <span>Compressed · not to scale</span>
          </p>
        </figure>
      </div>
      <section
        aria-label="Orbital comparison controls"
        className="orb-settings"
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
                const date = e.target.value;
                if (date >= w.min && date <= w.max && positions(date))
                  update({ date });
              }}
            />
          </label>
          <button
            onClick={() => update({ date: w.today })}
            disabled={w.today < w.min || w.today > w.max}
          >
            Today
          </button>
          <button
            onClick={() => update({ date: yearEnd })}
            disabled={yearEnd < w.min || yearEnd > w.max}
          >
            Year-end
          </button>
        </div>
        <div
          className="orb-planets"
          role="group"
          aria-label="Compare Earth with a planet"
        >
          {names.map((n, j) => (
            <button key={n} aria-pressed={j === i} onClick={() => pick(j)}>
              {n}
            </button>
          ))}
        </div>
      </section>
      <aside className="orb-method">
        <b>Reading the orrery</b>
        <p>
          Drag horizontally to orbit; pinch or use + and − to zoom. Arrow keys
          orbit and Home resets the camera. Planet sizes are illustrative.
          Above-atmosphere sunlight follows the inverse square of heliocentric
          distance: Earth {p[2].distance.toFixed(3)} AU; {names[i]}{" "}
          {p[i].distance.toFixed(3)} AU.
        </p>
      </aside>
    </div>
  );
}
