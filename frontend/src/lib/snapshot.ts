import wire from '../types/wire.json';
import type {Snapshot,Forecast,ForecastLedger,ModelCard} from '../types/solarwatch';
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
export function isForecast(value:unknown):value is Forecast {
  if(!accepts('Forecast',value))return false;
  const f=value as Forecast;
  if(f.count_1h<0||f.count_1h>60||f.count_24h<f.count_1h||f.count_24h>1440)return false;
  if(f.status!=='ok')return !!f.reason && [f.probability,f.lower,f.upper,f.risk,f.classification,f.threshold].every(v=>v===null)&&f.drivers.length===0;
  const {probability:p,threshold:t,lower:l,upper:u}=f;
  return f.reason===null && f.model_version!==null && f.issue_time!==null && f.issued_at!==null && f.latest_input!==null && f.latest_input<f.issue_time && f.issue_time<=f.issued_at && f.count_1h>=48 && f.count_24h>=1008 && p!==null && t!==null && l!==null && u!==null && 0<=l && l<=p && p<=u && u<=1 && 0<=t && t<=1 && f.classification===(p>=t?'alert':'no_alert') && f.risk===(p>=t?'High':p>=t/2?'Elevated':'Low') && f.drivers.length>=2 && f.drivers.length<=3;
}
export function isForecastLedger(value:unknown):value is ForecastLedger {
  if(!accepts('ForecastLedger',value))return false;
  const ledger=value as ForecastLedger,keys=new Set<string>();
  return ledger.entries.every(e=>{
    const k=`${e.mode}/${e.forecast.issue_time}`;
    if(keys.has(k)||e.forecast.status!=='ok'||!isForecast(e.forecast))return false;
    keys.add(k);return true;
  });
}
export function isModelCard(value:unknown):value is ModelCard {
  if(!accepts('ModelCard',value))return false;
  const card=value as ModelCard;
  return (card.status==='qualified')===(card.active_version==='solarwatch-v2.0-op');
}
export function isSnapshot(value:unknown):value is Snapshot {
  if(!accepts('Snapshot',value))return false;
  const s=value as Snapshot;
  return isForecast(s.forecast) && s.suvi.every(i=>[195,131,304].includes(i.wavelength)&&(i.path===null||i.path===`images/suvi-${i.wavelength}.webp`));
}
