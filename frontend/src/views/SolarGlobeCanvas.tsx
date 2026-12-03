import { useState } from "react";
import SpaceViewport from "./SpaceViewport";
export default function SolarGlobeCanvas() {
  const [yaw, setYaw] = useState(0),
    [grid, setGrid] = useState(false),
    [animateTurn, setAnimateTurn] = useState(false);
  const turn = (delta: number, animate = false) => {
    setAnimateTurn(animate);
    setYaw((y) => (((y + delta) % 360) + 360) % 360);
  };
  const home = () => { setAnimateTurn(true); setYaw(0); };
  return (
    <div className="live-globe">
      <SpaceViewport
        description="Historical Sun globe; rotate with left or right arrow, Home to reset"
        state={{
          yaw: (yaw * Math.PI) / 180,
          grid,
          archiveTurn: animateTurn,
          selected: 0,
          tilt: 0,
          zoom: 1,
          focus: false,
          elapsed: 0,
        }}
        move={delta => turn(delta)}
        reset={home}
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
        <button aria-label="Rotate west 30 degrees" onClick={() => turn(-30, true)}>
          ← West
        </button>
        <button aria-label="Reset globe rotation" onClick={home}>
          Reset · {Math.round(yaw)}°
        </button>
        <button aria-label="Rotate east 30 degrees" onClick={() => turn(30, true)}>
          East →
        </button>
        <button aria-pressed={grid} onClick={() => setGrid(!grid)}>
          Grid
        </button>
      </div>
    </div>
  );
}
