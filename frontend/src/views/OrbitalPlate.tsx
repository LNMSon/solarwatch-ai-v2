import { useId, useMemo } from 'react';
import { names } from '../lib/geometry';
import './orbital-plate.css';

export const inks = ['#c2b6aa','#ebc187','#79babb','#df896b','#d5aa84','#d7c596','#95c7c5','#8a9dd8'];
const sizes = [4,6,7,5.5,13,10,8,8];
const track = (i: number) => 44 + 25 * i;

// Oblique projection of the longitude diagram, not a simulation of perspective or scale.
export default function OrbitalPlate({angles, focus, onPick, describedBy, overhead = false}: {
  angles: number[]; focus?: number; onPick: (i: number) => void; describedBy?: string; overhead?: boolean;
}) {
  const id = useId();
  const tilt = overhead ? 1 : 0.53;
  const bodies = useMemo(() => angles.map((a,i) => ({i, x: track(i)*Math.cos(a), y: -track(i)*Math.sin(a)*tilt})).sort((a,b) => a.y-b.y), [angles, tilt]);
  const target = bodies.find(b => b.i === focus);
  return <svg className="ephemeris" viewBox={overhead ? "-250 -245 500 490" : "-250 -155 500 310"} role="img" aria-describedby={describedBy}
    aria-label={`${overhead ? 'Overhead' : 'Oblique'} diagram of eight planetary bearings. ${target ? `Focused on ${names[target.i]}.` : 'System overview.'} Paths and bodies are not to scale.`}>
    <defs>
      <radialGradient id={`${id}-sun`}><stop stopColor="#fff8ca"/><stop offset=".52" stopColor="#ffe09a"/><stop offset="1" stopColor="#cb793d"/></radialGradient>
      <radialGradient id={`${id}-light`}><stop stopColor="#ffc267" stopOpacity=".4"/><stop offset="1" stopColor="#ffc267" stopOpacity="0"/></radialGradient>
      {inks.map((ink,i) => <radialGradient key={ink} id={`${id}-${i}`} cx="35%" cy="32%" r="70%"><stop stopColor={ink}/><stop offset=".48" stopColor={ink}/><stop offset="1" stopColor="#27271f"/></radialGradient>)}
    </defs>
    <g className="ephemeris-camera" style={{transform: target
      ? `scale(2.6) translate(${-target.x}px, ${-target.y}px)`
      : `rotate(${overhead ? 0 : -14}deg)`}}>
      {angles.map((_,i) => {
        const r = track(i), ry = r*tilt;
        return <g key={i} className={`ephemeris-track${i === focus ? ' chosen' : ''}`} onClick={() => onPick(i)}>
          <title>{names[i]} orbit</title>
          <ellipse rx={r} ry={ry} stroke="transparent" strokeWidth="10"/>
          <ellipse rx={r} ry={ry}/><path d={`M${-r} 0a${r} ${ry} 0 0 0 ${2*r} 0`}/>
        </g>;
      })}
      {target && <line x1="0" y1="0" x2={target.x} y2={target.y} stroke="var(--amber)" strokeDasharray="1 2" strokeWidth=".9"/>}
      <circle r="45" fill={`url(#${id}-light)`}/><circle r="10" fill={`url(#${id}-sun)`}/>
      {bodies.map(({i,x,y}) => <g key={i} transform={`translate(${x} ${y})`} className="ephemeris-body" onClick={() => onPick(i)}>
        <g transform={i === focus ? "scale(2.3)" : undefined}>
        <title>{names[i]}</title><circle r={Math.max(12,sizes[i]+4)} fill="transparent"/>
        {i === focus && <circle className="ephemeris-reticle" r={sizes[i]+5}/>}
        <circle r={sizes[i]} fill={`url(#${id}-${i})`}/>
        {i === 5 && <ellipse rx="16" ry="3" transform="rotate(-18)" fill="none" stroke={inks[i]} strokeWidth="1.5"/>}
        {!target && <text x={x<0?-sizes[i]-3:sizes[i]+3} y={y<0?-7:11} textAnchor={x<0?'end':'start'}>{i+1}</text>}
        </g>
      </g>)}
    </g>
  </svg>;
}
