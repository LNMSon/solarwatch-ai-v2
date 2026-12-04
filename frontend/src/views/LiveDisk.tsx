import { useCallback, useEffect, useRef, useState } from "react";
import { healthAt, type Bulletin, type ViewProps } from "../lib/workspace";
import type { Image as SolarImage } from "../types/solarwatch";
import SolarGlobeCanvas from "./SolarGlobeCanvas";
import { utc } from "./liveLogic";

const bands = { "195": "Corona", "131": "Flare plasma", "304": "Chromosphere" } as const;
const modes = ["195", "131", "304", "archive"] as const;

type RasterProps = { load: NonNullable<Bulletin["loadRaster"]>; band: number; label: string; onError: () => void; onReady: () => void };
function VerifiedRaster({ load, band, label, onError, onReady }: RasterProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function draw() {
      const blob = await load(band, controller.signal);
      controller.signal.throwIfAborted();
      const bitmap = await createImageBitmap(blob);
      try {
        const element = canvas.current;
        if (controller.signal.aborted || !element) return;
        element.width = bitmap.width;
        element.height = bitmap.height;
        const context = element.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(bitmap, 0, 0);
        onReady();
      } finally {
        bitmap.close();
      }
    }
    draw().catch(() => { if (!controller.signal.aborted) onError(); });
    return () => controller.abort();
  }, [load, band, onError, onReady]);
  return <canvas ref={canvas} role={label ? "img" : undefined} aria-hidden={!label} aria-label={label || undefined} />;
}

export default function LiveDisk({ data, now, route, update }: ViewProps) {
  const { band } = route;
  const { snapshot, loadRaster, base, saved } = data;
  const archive = band === "archive";
  const requested = snapshot.suvi.find(i => String(i.wavelength) === band);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const [painted, setPainted] = useState<SolarImage>();
  const [selection, setSelection] = useState(band);
  if (selection !== band) {
    setSelection(band);
    setFailed([]);
    setPainted(undefined);
  }
  const available = (i: SolarImage) => Boolean(i.path && !failed.includes(i.path));
  const image = archive ? undefined : requested && available(requested) ? requested : snapshot.suvi.find(available);
  const path = image?.path;
  const onError = useCallback(() => {
    if (path) setFailed(previous => previous.includes(path) ? previous : [...previous, path]);
  }, [path]);
  const onReady = useCallback(() => setPainted(image), [image]);
  const shown = image && painted === image ? String(image.wavelength) as keyof typeof bands : undefined;
  const label = shown ? `NOAA near-Earth ultraviolet composite at ${shown} angstroms: ${bands[shown]}` : "";
  const url = path && base + path;
  const selected = archive ? "archive" : shown;
  const unavailable = requested?.reason ?? (requested?.path ? "Image could not be displayed" : "No verified composite");
  return (
    <section className="live-disk plate" aria-labelledby="sun-title">
      <h1 id="sun-title">{archive ? "Historical solar map" : "The Sun"}</h1>
      <p className="plate-sub">{archive ? "NASA SVS · April 2011 reconstruction" : "Near-Earth view · GOES SUVI"}</p>
      <div className="live-band-controls controls" role="group" aria-label="Solar viewing mode">
        {modes.map(k => (
          <button key={k} aria-pressed={k === selected} onClick={() => update({ band: k })}>
            {k === "archive" ? "3D archive" : <>{k} Å <span>{bands[k]}</span></>}
          </button>
        ))}
      </div>
      {!archive && (!image || image !== requested) && (
        <p role="status">Composite unavailable for {band} Å: {unavailable}.{shown && ` Showing ${shown} Å instead.`}</p>
      )}
      <div className="live-disk-stage" data-band={archive ? "archive" : shown}>
        {archive ? <SolarGlobeCanvas /> : !image || !url ? <p>No SUVI composite available.</p> :
          loadRaster ? <VerifiedRaster key={`${band}/${path}`} load={loadRaster} band={image.wavelength} label={label} onReady={onReady} onError={onError} /> :
          <img key={`${band}/${path}`} src={url} alt={label} crossOrigin="anonymous" onLoad={onReady} onError={onError} />}
      </div>
      <div className="plate-stamp">
        {archive ? <><a href="https://svs.gsfc.nasa.gov/3851/">NASA/Goddard SVS 3851</a> · Historical map, not today’s Sun.</> : shown && image && (
          <>
            {saved ? "Saved" : healthAt(image.observation, now) === "ok" ? "Fresh" : "Dated"} {shown} Å composite start · {utc(image.observation.observed_at_utc)}
          </>
        )}
      </div>
    </section>
  );
}
