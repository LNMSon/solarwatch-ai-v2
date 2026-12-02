// JPL Approximate Positions, Table 1: a, e, I, L, longitude of perihelion, node.
// Each epoch row (J2000) is followed by its rates per Julian century.
const elements = [
  [[.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593],[.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081]],
  [[.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255],[.00000390,-.00004107,-.00078890,58517.81538729,.00268329,-.27769418]],
  [[1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0],[.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0]],
  [[1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],[.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343]],
  [[5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909],[-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106]],
  [[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448],[-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]],
  [[19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503],[-.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589]],
  [[30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],[.00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664]]
];
const first = '2025-01-01', last = '2028-12-31', dayMs = 86400000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0,10);
export function dateWindow(now: number) {
  const today = iso(now), midnight = Date.parse(today+'T00:00:00Z');
  const low = iso(midnight-365*dayMs), high = iso(midnight+365*dayMs);
  return {today, min:low<first?first:low, max:high>last?last:high};
}
export function positions(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day<first || day>last) return null;
  const midnight = Date.parse(day+'T00:00:00Z');
  if (!Number.isFinite(midnight) || iso(midnight)!==day) return null;
  const T = ((midnight + 69184) / dayMs - 10957.5) / 36525;
  const rad = Math.PI/180;
  return elements.map(([base, rate]) => {
    const [a,e,I,L,peri,node] = base.map((v,k)=>v+T*rate[k]);
    const M = ((L-peri)%360)*rad;
    let E=M+e*Math.sin(M);
    for(let j=0;j<8;j++) {
      const step=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
      E-=step;
      if(Math.abs(step)<1e-12) break;
    }
    const x=a*(Math.cos(E)-e), y=a*Math.sqrt(1-e*e)*Math.sin(E);
    const w=(peri-node)*rad, n=node*rad, inc=I*rad;
    const u=x*Math.cos(w)-y*Math.sin(w), v=x*Math.sin(w)+y*Math.cos(w);
    const xyz=[u*Math.cos(n)-v*Math.cos(inc)*Math.sin(n), u*Math.sin(n)+v*Math.cos(inc)*Math.cos(n), v*Math.sin(inc)];
    return {xyz,distance:Math.hypot(...xyz)};
  });
}
export const names = 'Mercury Venus Earth Mars Jupiter Saturn Uranus Neptune'.split(' ');
export const sunlight = (p: {distance:number}[], i:number) => (p[2].distance / p[i].distance) ** 2;
