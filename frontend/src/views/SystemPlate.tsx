import { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { names, positions } from '../lib/geometry';
import { routeQuery, type Route } from '../lib/workspace';

const colors = ['#c4b9aa','#edc583','#90d5d3','#ed947b','#dec7a3','#ebd8a2','#a3cacf','#9cabe3'];

export default function SystemPlate({route}: {route: Route}) {
  const bearings = useMemo(() => positions(route.date)?.map(({ xyz: [x, y] }) => Math.atan2(y, x)), [route.date]);
  const compare = (planet: string) => '?' + routeQuery({...route, view: 'orbits', planet});
  return <section className="system-plate plate" aria-labelledby="system-title">
    <h2 id="system-title"><a className="live-link" href={compare(route.planet)}>Solar System <ArrowUpRight aria-hidden="true" /></a></h2>
    <p className="plate-sub" id="atlas-date">Estimated bearings · {route.date} at 00:00 UTC</p>
    {bearings ? <>
      <svg className="atlas-plot" viewBox="-205 -178 410 356" role="img"
        aria-label="Sun-centred diagram of the eight planetary bearings. Rings preserve directions, not distances or planet sizes."
        aria-describedby="atlas-date atlas-convention">
        <path d="M-185 0H185 M0 -163V163" fill="none" stroke="#47483c" strokeDasharray="2 5" />
        {bearings.map((_, i) => <circle key={i} r={29+17*i} fill="none" stroke="#535347" strokeWidth=".85" />)}
        <circle r="6" fill="#f6bf6c" />
        {bearings.map((a,i) => {
          const r=29+17*i, cx=r*Math.cos(a), cy=-r*Math.sin(a);
          return <g key={names[i]} transform={`translate(${cx} ${cy})`}>
            <title>{names[i]}</title><circle r="5" fill={colors[i]} stroke="#11120f" strokeWidth="1.8" />
            <text x={cx<0?-8:8} y={cy<0?-5:10} textAnchor={cx<0?'end':'start'}>{i+1}</text>
          </g>;
        })}
      </svg>
      <p className="atlas-note">JPL planetary elements · rings not to scale</p>
      <p id="atlas-convention" hidden>
        Bearings are heliocentric longitudes in the J2000 ecliptic plane.
        The positive X axis (the March equinox direction) is 0° at the right;
        angles increase counterclockwise. Each planet link gives the estimated direction to the nearest degree.
      </p>
      <div className="planet-index" aria-label="Compare light travel time by planet">
        {bearings.map((a,i) => {
          const name = names[i], planet = name.toLowerCase();
          const degrees = (Math.round(a * 180 / Math.PI) + 360) % 360;
          return <a className="live-link" key={name} href={compare(planet)} aria-describedby={`bearing-${planet}`}>
            <span style={{color:colors[i]}}>{i+1}</span>{name}
            <span id={`bearing-${planet}`} hidden>Estimated ecliptic longitude: {degrees} degrees.</span>
          </a>;
        })}
      </div>
    </> : <p>No orbital geometry for this date.</p>}
  </section>;
}
