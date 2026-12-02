import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { names, positions } from '../lib/geometry';
import { routeQuery, type ViewProps } from '../lib/workspace';
import OrbitalPlate, { inks } from './OrbitalPlate';

export default function SystemPlate({route, update}: Pick<ViewProps, 'route' | 'update'>) {
  const [overhead, setOverhead] = useState(false);
  const bearings = useMemo(() => positions(route.date)?.map(({ xyz: [x, y] }) => Math.atan2(y, x)), [route.date]);
  const compare = (planet: string) => '?' + routeQuery({...route, view: 'orbits', planet});
  return <section className="system-plate plate" aria-labelledby="system-title">
    <h2 id="system-title"><a className="live-link" href={compare(route.planet)}>Solar System <ArrowUpRight aria-hidden="true" /></a></h2>
    <p className="plate-sub" id="atlas-date">Estimated bearings · {route.date} at 00:00 UTC</p>
    {bearings ? <>
      <div className="atlas-projection controls" role="group" aria-label="Orbital projection">
        <button aria-pressed={!overhead} onClick={() => setOverhead(false)}>Inclined</button>
        <button aria-pressed={overhead} onClick={() => setOverhead(true)}>Overhead</button>
      </div>
      <OrbitalPlate angles={bearings} overhead={overhead} describedBy="atlas-date atlas-convention"
        onPick={i => update({view: 'orbits', planet: names[i].toLowerCase()})} />
      <p className="atlas-note">JPL elements · schematic paths, not to scale</p>
      <p className="atlas-prompt">Choose a planet to follow its light.</p>
      <p id="atlas-convention" hidden>
        Bearings are heliocentric longitudes in the J2000 ecliptic plane.
        The positive X axis (the March equinox direction) is 0° at the right in the overhead view and upper right in the inclined view;
        angles increase counterclockwise. Each planet link gives the estimated direction to the nearest degree.
      </p>
      <div className="planet-index" aria-label="Compare light travel time by planet">
        {bearings.map((a,i) => {
          const name = names[i], planet = name.toLowerCase();
          const degrees = (Math.round(a * 180 / Math.PI) + 360) % 360;
          return <a className="live-link" key={name} href={compare(planet)} aria-describedby={`bearing-${planet}`}>
            <span style={{color:inks[i]}}>{i+1}</span>{name}
            <span id={`bearing-${planet}`} hidden>Estimated ecliptic longitude: {degrees} degrees.</span>
          </a>;
        })}
      </div>
    </> : <p>No orbital geometry for this date.</p>}
  </section>;
}
