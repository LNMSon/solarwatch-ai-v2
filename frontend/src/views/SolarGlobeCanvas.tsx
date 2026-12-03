import { useState } from "react";
import SpaceViewport from "./SpaceViewport";
export default function SolarGlobeCanvas() {
  const [yaw, setYaw] = useState(0),
    [grid, setGrid] = useState(false);
  const turn = (delta: number) =>
    setYaw((y) => (((y + delta) % 360) + 360) % 360);
  return (
    <div className="live-globe">
      <SpaceViewport
        description="Historical Sun globe; rotate with left or right arrow, Home to reset"
        state={{
          yaw: (yaw * Math.PI) / 180,
          grid,
          selected: 0,
          tilt: 0,
          zoom: 1,
          focus: false,
          elapsed: 0,
        }}
        move={turn}
        reset={() => setYaw(0)}
        fallback={
          <div
            className={"flat-map" + (grid ? " grid" : "")}
            style={{ backgroundPositionX: `${-yaw/360*200}cqh` }}
            role="img"
            aria-label="April 2011 cylindrical solar map"
          >
            <span>Static map · central meridian offset {Math.round(yaw)}°</span>
          </div>
        }
      />
      <div className="controls">
        <button aria-label="Rotate west 30 degrees" onClick={() => turn(-30)}>
          ← West
        </button>
        <button aria-label="Reset globe rotation" onClick={() => setYaw(0)}>
          Reset · {Math.round(yaw)}°
        </button>
        <button aria-label="Rotate east 30 degrees" onClick={() => turn(30)}>
          East →
        </button>
        <button aria-pressed={grid} onClick={() => setGrid(!grid)}>
          Grid
        </button>
      </div>
    </div>
  );
}
