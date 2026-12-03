import { useCallback, useEffect, useRef, useState } from "react";
import { healthAt, type ViewProps } from "../lib/workspace";
import type { Image as SolarImage } from "../types/solarwatch";
import SolarGlobeCanvas from "./SolarGlobeCanvas";
import { utc } from "./liveLogic";

const bands = { "195": "Corona", "131": "Flare plasma", "304": "Chromosphere" } as const;
const modes = ["195", "131", "304", "archive"] as const;

type RasterProps = { blob: Blob; label: string; onError: () => void };
function VerifiedRaster({ blob, label, onError }: RasterProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    async function draw() {
      const bitmap = await createImageBitmap(blob);
      try {
        const element = canvas.current;
        if (cancelled || !element) return;
        element.width = bitmap.width;
        element.height = bitmap.height;
        const context = element.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(bitmap, 0, 0);
      } finally {
        bitmap.close();
      }
    }
    draw().catch(() => { if (!cancelled) onError(); });
    return () => { cancelled = true; };
  }, [blob, onError]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

export default function LiveDisk({ data, now, route, update, generation }: ViewProps & { generation: number }) {
  const { band } = route;
  const { snapshot, imageBlobs, base, saved } = data;
  const archive = band === "archive";
  const requested = snapshot.suvi.find(i => String(i.wavelength) === band);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const available = (i: SolarImage) => Boolean(i.path && (!imageBlobs || imageBlobs[i.wavelength]) && !failed.includes(i.path));
  const image = archive ? undefined : requested && available(requested) ? requested : snapshot.suvi.find(available);
  const path = image?.path;
  const onError = useCallback(() => {
    if (path) setFailed(previous => previous.includes(path) ? previous : [...previous, path]);
  }, [path]);
  const shown = image && String(image.wavelength) as keyof typeof bands;
  const label = shown ? `NOAA near-Earth ultraviolet composite at ${shown} angstroms: ${bands[shown]}` : "";
  const url = path && base + path;
  const cacheKey = !imageBlobs && !saved && generation ? `?refresh=${performance.timeOrigin}-${generation}` : "";
  const unavailable = requested?.reason ?? (requested?.path ? "Image could not be displayed" : "No verified composite");
  return (
    <section className="live-disk plate" aria-labelledby="sun-title">
      <h1 id="sun-title">{archive ? "Historical solar map" : "The Sun"}</h1>
      <p className="plate-sub">{archive ? "NASA SVS · April 2011 reconstruction" : "Near-Earth view · GOES SUVI"}</p>
      <div className="live-band-controls controls" role="group" aria-label="Solar viewing mode">
        {modes.map(k => (
          <button key={k} aria-pressed={k === band} onClick={() => update({ band: k })}>
            {k === "archive" ? "3D archive" : <>{k} Å <span>{bands[k]}</span></>}
          </button>
        ))}
      </div>
      {!archive && (!image || image !== requested) && (
        <p role="status">Composite unavailable for {band} Å: {unavailable}.{shown && ` Showing ${shown} Å instead.`}</p>
      )}
      <div className="live-disk-stage" data-band={archive ? "archive" : shown}>
        {archive ? <SolarGlobeCanvas /> : !shown || !url ? <p>No SUVI composite available.</p> :
          imageBlobs ? <VerifiedRaster key={shown} blob={imageBlobs[shown]} label={label} onError={onError} /> :
          <img src={url + cacheKey} alt={label} crossOrigin="anonymous" onError={onError} />}
      </div>
      <div className="plate-stamp">
        {archive ? <><a href="https://svs.gsfc.nasa.gov/3851/">NASA/Goddard SVS 3851</a> · Historical map, not today’s Sun.</> : image && (
          <>
            {saved ? "Saved" : healthAt(image.observation, now) === "ok" ? "Fresh" : "Dated"} {shown} Å composite start · {utc(image.observation.observed_at_utc)}
          </>
        )}
      </div>
    </section>
  );
}
