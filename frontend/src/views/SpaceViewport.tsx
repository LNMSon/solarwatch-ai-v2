import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SceneState, SpaceStage } from "./space-stage";
export default function SpaceViewport({
  state,
  description,
  fallback,
  move,
  reset,
  zoom,
}: {
  state: SceneState;
  description: string;
  fallback: ReactNode;
  move: (x: number, y: number) => void;
  reset: () => void;
  zoom?: (factor: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    stage = useRef<SpaceStage | null>(null),
    latest = useRef(state);
  latest.current = state;
  const [failed, setFailed] = useState(false),
    [reduced, setReduced] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)"),
      change = () => setReduced(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (failed || reduced) return;
    let active = true;
    import("./space-stage")
      .then(({ mountSpace }) => {
        if (active)
          stage.current = mountSpace(ref.current!, latest.current, () =>
            setFailed(true),
          );
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      stage.current?.dispose();
      stage.current = null;
      pointers.current.clear();
    };
  }, [failed, reduced]);
  useEffect(() => {
    stage.current?.update(state);
  }, [
    state.date,
    state.selected,
    state.elapsed,
    state.focus,
    state.yaw,
    state.tilt,
    state.zoom,
    state.grid,
    state.paths,
    state.labels,
    state.archiveTurn,
  ]);
  return (
    <div className="space-surface">
      {!failed && !reduced && <div
      className="space-viewport"
      role="img"
      aria-label={description}
      tabIndex={0}
      ref={ref}
      onKeyDown={(e) => {
        if (!zoom && !["ArrowLeft","ArrowRight","Home"].includes(e.key)) return;
        if (
          [
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            "Home",
            "+",
            "-",
          ].includes(e.key)
        ) {
          e.preventDefault();
          stage.current?.interrupt();
          if (e.key === "Home") { stage.current?.resetCamera(); reset(); }
          else if (e.key === "+" || e.key === "-")
            zoom?.(e.key === "+" ? 1.2 : 1 / 1.2);
          else
            move(
              e.key === "ArrowLeft" ? -30 : e.key === "ArrowRight" ? 30 : 0,
              e.key === "ArrowUp" ? 12 : e.key === "ArrowDown" ? -12 : 0,
            );
        }
      }}
      onWheel={(e) => {
        stage.current?.interrupt();
        if (e.shiftKey) zoom?.(e.deltaY < 0 ? 1.08 : 1 / 1.08);
      }}
      onPointerDown={(e) => {
        stage.current?.interrupt();
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        const p = pointers.current.get(e.pointerId);
        if (!p) return;
        const other = [...pointers.current].find(
          ([id]) => id !== e.pointerId,
        )?.[1];
        if (other) {
          const prev = Math.hypot(p.x - other.x, p.y - other.y);
          if (prev > 2)
            zoom?.(Math.hypot(e.clientX - other.x, e.clientY - other.y) / prev);
        } else move((e.clientX - p.x) * 0.5, (e.clientY - p.y) * 0.25);
        p.x = e.clientX;
        p.y = e.clientY;
      }}
      onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
      />}
      <div data-static-scene="true">{fallback}</div>
    </div>
  );
}
