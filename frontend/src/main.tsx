import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Archive, Link, RefreshCw } from "lucide-react";
import { loadBulletin, parseRoute, routeQuery } from "./lib/workspace";
import type { Bulletin, Route } from "./lib/workspace";
import Live from "./views/Live";
import Forecast from "./views/Forecast";
import Orbits from "./views/Orbits";
import Science from "./views/Science";
import { isDatedBulletin } from "./views/liveLogic";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./style.css";
const tabs = [
  ["live", "Observatory"],
  ["forecast", "Forecast"],
  ["orbits", "Solar System"],
  ["science", "Science"],
] as const;
const views = {
  live: Live,
  forecast: Forecast,
  science: Science,
};
function App() {
  const [route, setRoute] = useState(() => parseRoute(location.search)),
    [data, setData] = useState<Bulletin | null>(null),
    [failure, setFailure] = useState(false),
    [generation, setGeneration] = useState(0),
    [now, setNow] = useState(Date.now);
  const [share, setShare] = useState<{ url: string; copied: boolean } | null>(
      null,
    ),
    shareSeq = useRef(0);
  const mast = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = mast.current!;
    const root = document.documentElement.style;
    const measure = () => root.setProperty("--mast-height", `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.removeProperty("--mast-height");
    };
  }, [data, share]);
  useEffect(() => {
    function restore() {
      const r = parseRoute(location.search);
      const params = new URLSearchParams(location.search);
      if ([...params].some(([k, v]) => !Object.hasOwn(r, k) || String(r[k as keyof Route]) !== v || params.getAll(k).length > 1))
        history.replaceState(null, "", "?" + routeQuery(r) + location.hash);
      setRoute(r);
      setShare(null);
      shareSeq.current++;
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const hash = location.hash;
  useEffect(() => {
    if (
      data &&
      route.view === "forecast" &&
      ["#track-record", "#recorded-cases"].includes(hash)
    ) {
      // Let native history restore its scroll position before aligning the mounted heading.
      const frame = requestAnimationFrame(() => {
        const target = document.getElementById(hash.slice(1));
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "start" });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [data, route.view, hash]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const f = data?.snapshot.forecast;
    if (data?.saved || !f?.issue_time || !f.issued_at) return;
    const start = Date.parse(f.issue_time), clock = Date.now();
    const timers = [Math.max(start, Date.parse(f.issued_at)), start + 6 * 3600000]
      .filter(at => at > clock)
      .map(at => window.setTimeout(() => setNow(Date.now()), at - clock));
    return () => timers.forEach(window.clearTimeout);
  },[data]);
  const geometryOnly = route.view === "orbits";
  const needsBulletin = !geometryOnly && !data;
  useEffect(() => {
    if (!needsBulletin) return;
    setFailure(false);
    const c = new AbortController(),
      timeout = window.setTimeout(() => c.abort(), 20000);
    let active = true;
    loadBulletin(import.meta.env.VITE_LIVE_DATA_BASE_URL, c.signal)
      .then((d) => {
        if (active) {
          setNow(Date.now());
          setData(d);
        }
      })
      .catch(() => {
        if (active) setFailure(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      c.abort();
      clearTimeout(timeout);
    };
  }, [generation, needsBulletin]);
  function refresh() {
    setFailure(false);
    setData(null);
    setGeneration((v) => v + 1);
  }
  function update(patch: Partial<Route>, target?: string) {
    const r = parseRoute(routeQuery({ ...route, ...patch }));
    const changed = r.view !== route.view,
      fragment = target ?? (changed ? "" : location.hash);
    history[changed ? "pushState" : "replaceState"](
      null,
      "",
      "?" + routeQuery(r) + fragment,
    );
    if (changed && !fragment) window.scrollTo(0, 0);
    setRoute(r);
    shareSeq.current++;
    setShare(null);
  }
  async function copy() {
    const url = location.href,
      id = ++shareSeq.current;
    try {
      await navigator.clipboard.writeText(url);
      if (id === shareSeq.current) setShare({ url, copied: true });
    } catch {
      if (id === shareSeq.current) setShare({ url, copied: false });
    }
  }
  const View = route.view === "orbits" ? null : views[route.view],
    stale =
      data &&
      !data.saved &&
      isDatedBulletin(data.snapshot.generated_at_utc, now);
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="mast" ref={mast}>
        <div className="mast-inner">
          <span className="brand">
            <img src="/sun.svg" alt="" width="32" height="32" />
            <span>Heliograph<small>Solar Observatory</small></span>
          </span>
          <nav aria-label="Observatory views">
            {tabs.map(([id, title]) => (
              <a
                key={id}
                aria-current={route.view === id ? "page" : undefined}
                href={"?" + routeQuery({ ...route, view: id })}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    update({ view: id });
                  }
                }}
              >
                {title}
              </a>
            ))}
          </nav>
          <div className="actions">
            {!geometryOnly && <button
              type="button"
              aria-label="Refresh observation bulletin"
              title="Refresh observation bulletin"
              onClick={refresh}
            >
              <RefreshCw size={17} />
            </button>}
            <button
              type="button"
              aria-label="Copy link"
              title="Copy link"
              onClick={copy}
            >
              <Link size={17} />
            </button>
          </div>
        </div>
      {share && (
        <div className="share-response" role="status">
          {share.copied ? (
            "Link copied."
          ) : (
            <label>
              Copy this link{" "}
              <input
                readOnly
                value={share.url}
                onFocus={(e) => e.target.select()}
                autoFocus
              />
            </label>
          )}{" "}
          <button onClick={() => setShare(null)}>Dismiss</button>
        </div>
      )}
      {!geometryOnly && data && (data.saved || stale || data.legacy) && (
        <aside className="archive-strip">
          <Archive size={16} aria-hidden="true" />
          <span>
            <strong>
              {data.saved
                ? "Archived bulletin · not live"
                : stale ? "Dated published bulletin · not current" : "Published bulletin"}
              {data.legacy && " · Verified legacy capture"}
            </strong>{" "}
            <time>
              {data.snapshot.generated_at_utc
                .replace("T", " ")
                .replace("Z", " UTC")}
            </time>
            {data.notice && <span> · {data.notice}</span>}
          </span>
        </aside>
      )}
      </header>
      <main
        id="content"
        tabIndex={-1}
        onClick={(e) => {
          const a = (e.target as Element).closest<HTMLAnchorElement>(
            "a.live-link",
          );
          if (!a || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
          e.preventDefault();
          update(parseRoute(a.search), a.hash);
        }}
      >
        {geometryOnly ? (
          <Orbits route={route} update={update} now={now} />
        ) : data && View ? (
          <View data={data} route={route} now={now} update={update} generation={generation} />
        ) : (
          <section className="empty-state">
            <h1>Solar observatory</h1>
            <p role="status">
              {failure
                ? "Observation bulletin unavailable. No live or archived observations can be displayed."
                : "Loading observation bulletin…"}
            </p>
            {failure && <button onClick={refresh}>Retry observations</button>}
          </section>
        )}
      </main>
      <footer className="site-foot">
        Heliograph{" "}
        <span>{geometryOnly ? "Calculated planetary geometry · All times UTC" : "NOAA observations · Research model · All times UTC"}</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
