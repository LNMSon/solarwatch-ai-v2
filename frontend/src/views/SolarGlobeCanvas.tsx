import { useEffect, useRef, useState } from "react";

// Orthographic projection of the original SVS cylindrical map. Cache the surface
// lookup once: horizontal rotation then requires only an integer column offset.
function projection(canvas: HTMLCanvasElement, img: HTMLImageElement) {
  const context = canvas.getContext("2d"),
    flat = document.createElement("canvas");
  const w = (flat.width = img.naturalWidth),
    h = (flat.height = img.naturalHeight),
    n = canvas.width;
  const g = flat.getContext("2d");
  if (!g || !context) throw Error("Canvas unavailable");
  g.drawImage(img, 0, 0);
  const src = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer),
    out = context.createImageData(n, n),
    dst = new Uint32Array(out.data.buffer),
    base = new Int32Array(n * n).fill(-1);
  for (let j = 0, i = 0; j < n; j++) {
    const y = 1 - (2 * (j + 0.5)) / n,
      row = Math.min(h - 1, Math.floor((0.5 - Math.asin(y) / Math.PI) * h)) * w;
    for (let k = 0; k < n; k++, i++) {
      const x = (2 * (k + 0.5)) / n - 1,
        z = 1 - x * x - y * y;
      if (z >= 0)
        base[i] =
          row +
          (Math.floor((0.5 + Math.atan2(x, Math.sqrt(z)) / (2 * Math.PI)) * w) %
            w);
    }
  }
  return (yaw: number) => {
    const shift = Math.round((yaw * w) / 360);
    for (let i = 0; i < base.length; i++) {
      const p = base[i];
      if (p < 0) continue;
      const u = p % w;
      dst[i] = src[p - u + ((u + shift) % w)];
    }
    context.putImageData(out, 0, 0);
  };
}
export default function SolarGlobeCanvas() {
  const ref = useRef<HTMLCanvasElement>(null),
    draw = useRef<((yaw: number) => void) | null>(null),
    angle = useRef(0),
    drag = useRef<{ id: number; x: number; yaw: number } | null>(null);
  const [yaw, setYaw] = useState(0),
    [stage, setStage] = useState<"loading" | "ready" | "error">("loading");
  const turn = (value: number) => {
    angle.current = ((Math.round(value) % 360) + 360) % 360;
    setYaw(angle.current);
  };
  useEffect(() => {
    let alive = true;
    const image = new Image();
    image.src = "/archive/img/svs-3851.webp";
    image
      .decode()
      .then(() => {
        if (!alive || !ref.current) return;
        draw.current = projection(ref.current, image);
        draw.current(angle.current);
        setStage("ready");
      })
      .catch(() => {
        if (alive) setStage("error");
      });
    return () => {
      alive = false;
      draw.current = null;
    };
  }, []);
  useEffect(() => {
    const id = requestAnimationFrame(() => draw.current?.(yaw));
    return () => cancelAnimationFrame(id);
  }, [yaw]);
  if (stage === "error") return <p role="status">Rotating globe unavailable. <a href="/archive/img/svs-3851.webp">Open the April 2011 map as a flat image.</a></p>;
  return (
    <div className="live-globe">
      <p className="globe-instruction">Drag to rotate, or step by 30°.</p>
      <canvas
        ref={ref}
        width="480"
        height="480"
        role="img"
        aria-label="Historical Sun globe; rotate with left or right arrow, Home to reset"
        tabIndex={stage === "ready" ? 0 : -1}
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) return;
          e.preventDefault();
          turn(
            e.key === "Home"
              ? 0
              : angle.current + (e.key === "ArrowLeft" ? -30 : 30),
          );
        }}
        onPointerDown={(e) => {
          if (stage !== "ready" || !e.isPrimary || e.button !== 0) return;
          drag.current = { id: e.pointerId, x: e.clientX, yaw: angle.current };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && d.id === e.pointerId)
            turn(
              d.yaw - ((e.clientX - d.x) * 180) / e.currentTarget.clientWidth,
            );
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      {stage === "ready" ? (
        <div className="controls">
          <button
            onClick={() => turn(yaw - 30)}
            aria-label="Rotate west 30 degrees"
          >
            ← West
          </button>
          <button aria-label="Reset globe rotation" onClick={() => turn(0)}>
            Reset · {yaw}°
          </button>
          <button
            onClick={() => turn(yaw + 30)}
            aria-label="Rotate east 30 degrees"
          >
            East →
          </button>
        </div>
      ) : (
        <p role="status">
          Loading historical map…
        </p>
      )}
    </div>
  );
}
