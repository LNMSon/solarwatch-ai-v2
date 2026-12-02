import wire from '../types/wire.json';
import type {Snapshot} from '../types/solarwatch';
const fields=new Map(Object.entries(wire.fields).map(([name,spec])=>[name,spec.split(' ').map(field=>field.split(':'))]));
const enums=new Map<string,string[]>(Object.entries(wire.enums));
function accepts(type:string, value:unknown):boolean {
  if(type.endsWith('?')) return value===null || accepts(type.slice(0,-1),value);
  if(type.endsWith('[]')) return Array.isArray(value) && value.every(item=>accepts(type.slice(0,-2),item));
  const spec=fields.get(type);
  if(spec){
    if(value===null || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==spec.length) return false;
    const record=value as Record<string,unknown>;
    return spec.every(([key,t])=>Object.hasOwn(record,key)&&accepts(t,record[key]));
  }
  if(enums.has(type))return typeof value==='string' && enums.get(type)!.includes(value);
  if(type==='null')return value===null;
  if(type==='str')return typeof value==='string' && value.length>0;
  if(type==='utc')return typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) && Number.isFinite(Date.parse(value));
  if(type==='url'){
    if(typeof value!=='string'||!URL.canParse(value))return false;
    const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash;
  }
  if(typeof value!=='number'||!Number.isFinite(value))return false;
  return type==='num'||(type==='int'&&Number.isInteger(value))||(type==='nonnegative'&&value>=0)||(type==='positive'&&value>0)||(type==='scale'&&Number.isInteger(value)&&value>=0&&value<=5)||(type==='prob'&&value>=0&&value<=100);
}
export function isSnapshot(value:unknown):value is Snapshot {
  if(!accepts('Snapshot',value))return false;
  const s=value as Snapshot;
  return s.suvi.every(i=>[195,131,304].includes(i.wavelength)&&(i.path===null||i.path===`images/suvi-${i.wavelength}.webp`));
}
