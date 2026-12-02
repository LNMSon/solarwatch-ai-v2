import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {positions, dateWindow, names, sunlight} from '../src/lib/geometry.ts';

for (const day of ['', 'bad', '2025-02-29', '2024-12-31', '2029-01-01','2026-12-01T12:00:00Z']) assert.equal(positions(day), null, day);
assert.equal(positions('2028-02-29')!.length, 8);
const windowAt = (t:string) => dateWindow(Date.parse(t));
assert.deepEqual(windowAt('2026-12-02T06:59:59+07:00'), {today:'2026-12-01', min:'2025-12-01', max:'2027-12-01'});
assert.equal(windowAt('2026-12-02T07:00:00+07:00').today, '2026-12-02');
assert.equal(windowAt('2025-01-01Z').min, '2025-01-01');
assert.equal(windowAt('2028-12-31Z').max, '2028-12-31');
const AU = 149597870.7, longitude = [15,20,20,40,400,600,50,10], radius = [1,4,6,25,600,1500,1000,200].map((n,i)=>(4000*n+(i===2?5000:0))/AU);
const angle = ([x,y]: number[]) => Math.atan2(y,x)*180/Math.PI;
const difference = (a:number[],b:number[]) => Math.abs((angle(a)-angle(b)+540)%360-180);
const horizons = names.map(name => {
  const raw = readFileSync(new URL(`./sources/${name}.txt`,import.meta.url),'utf8');
  assert.ok(raw.includes('Reference frame : Ecliptic of J2000.0') && raw.includes('Center body name: Sun'));
  const fields = raw.split('$$SOE')[1].split('$$EOE')[0].trim().split(',');
  assert.match(fields[1], /2026-Dec-01 00:00:00/);
  return fields.slice(2,5).map(Number);
});
const stats = names.map(name=>({name, bearingArcsec:0, distancePct:0, sunlightPct:0}));
function check(day:string, refs:number[][]) {
  const p = positions(day)!, earth = Math.hypot(...refs[2]);
  for (const [i,xyz] of refs.entries()) {
    const r = Math.hypot(...xyz), deg = difference(xyz,p[i].xyz), rel = Math.abs(p[i].distance/r-1), solar = Math.abs(sunlight(p,i)/(earth/r)**2-1);
    const e = radius[2]/earth, d = radius[i]/r;
    assert.ok(deg*3600 <= 4*longitude[i]+1+(i===2?8:0), `${day} ${names[i]} bearing ${deg*3600}`);
    assert.ok(rel<=d, `${day} ${names[i]} radial ${rel} > ${d}`);
    assert.ok(solar<=Math.max(((1+e)/(1-d))**2-1, 1-((1-e)/(1+d))**2), `${day} ${names[i]} sunlight`);
    assert.equal(sunlight(p,2),1);
    const s=stats[i]; s.bearingArcsec=Math.max(s.bearingArcsec,deg*3600); s.distancePct=Math.max(s.distancePct,rel*100); s.sunlightPct=Math.max(s.sunlightPct,solar*100);
  }
}
check('2026-12-01',horizons);
const rows = execFileSync('python',[new URL('./reference.py',import.meta.url).pathname],{encoding:'utf8',maxBuffer:2000000}).trim().split('\n');
assert.equal(rows.length,1461);
let closest: {r:number, day?:string, estimated?:number} = {r:Infinity};
for(const row of rows) {
  const [day,refs]:[string,number[][]]=JSON.parse(row); check(day,refs);
  const r = Math.hypot(...refs[0]); if(r<closest.r) closest={day,r,estimated:positions(day)![0].distance};
  if(day==='2026-12-01') for(const [i,xyz] of refs.entries()) {
    assert.ok(Math.hypot(...xyz.map((v,j)=>v-horizons[i][j]))<.002);
    assert.ok(difference(xyz,horizons[i])<.02);
  }
}
assert.ok(closest.r<.308);
console.table(stats); console.log('PASS 8 preserved Horizons and 1461 × 8 daily DE405 vectors; closest sampled Mercury:', closest);
