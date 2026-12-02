import { names } from "../lib/geometry.ts";

// IAU astronomical unit (km) divided by vacuum light speed (km/s).
const secondsPerAU = 149_597_870.7 / 299_792.458;
export interface LightJourney {
  stops: { name: string; seconds: number }[];
  difference: number;
}
export function lightJourney(
  p: { distance: number }[],
  selected: number,
): LightJourney {
  const stop = (i: number) => ({
    name: names[i],
    seconds: p[i].distance * secondsPerAU,
  });
  const stops =
    selected === 2
      ? [stop(2)]
      : [stop(2), stop(selected)].sort((a, b) => a.seconds - b.seconds);
  return {
    stops,
    difference: stops[stops.length - 1].seconds - stops[0].seconds,
  };
}
export function duration(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}
