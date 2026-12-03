import wire from '../types/wire.json' with {type:'json'};
import type {Buffer,Snapshot,Forecast,ForecastLedger,ModelCard} from '../types/solarwatch';
const fields=new Map(Object.entries(wire.fields).map(([name,spec])=>[name,spec.split(' ').map(field=>field.split(':'))]));
const enums=new Map<string,string[]>(Object.entries(wire.enums));
function accepts(type:string, value:unknown):boolean {
  if(type.endsWith('?')) return value===null || accepts(type.slice(0,-1),value);
  if(type.endsWith('[]')) return Array.isArray(value) && value.every(item=>accepts(type.slice(0,-2),item));
  const spec=fields.get(type);
  if(spec){
    if(value===null || typeof value!=='object' || Array.isArray(value)) return false;
    const record=value as Record<string,unknown>;
    const absentImage = type==='Image' && record.path===null;
    if(absentImage && !(typeof record.reason==='string' && record.reason.trim())) return false;
    if(Object.keys(record).length!==spec.length+(absentImage?1:0)) return false;
    return spec.every(([key,t])=>Object.hasOwn(record,key)&&accepts(t,record[key]));
  }
  if(enums.has(type))return typeof value==='string' && enums.get(type)!.includes(value);
  if(type==='null')return value===null;
  if(type==='str')return typeof value==='string' && value.length>0;
  if(type==='utc')return typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString()===value.replace('Z','.000Z');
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
  if(!f.input_sha256||!/^[a-f0-9]{64}$/.test(f.input_sha256)||!f.input_fetched_at||!f.latest_input||!f.issued_at||f.input_fetched_at<f.latest_input||f.input_fetched_at>f.issued_at)return false;
  if(f.source!=='xray_1d'&&f.source!=='xray_7d')return false;
  return f.reason===null && f.model_version!==null && f.issue_time!==null && f.issued_at!==null && f.latest_input!==null && f.latest_input<f.issue_time && f.issue_time<=f.issued_at && f.count_1h>=48 && f.count_24h>=1008 && p!==null && t!==null && l!==null && u!==null && 0<=l && l<=p && p<=u && u<=1 && 0<=t && t<=1 && f.classification===(p>=t?'alert':'no_alert') && f.risk===(p>=t?'High':p>=t/2?'Elevated':'Low') && f.drivers.length>=2 && f.drivers.length<=3;
}
export function isForecastLedger(value:unknown):value is ForecastLedger {
  if(!accepts('ForecastLedger',value))return false;
  const ledger=value as ForecastLedger,now=Date.parse(ledger.generated_at_utc);
  const fields={pending:'pending',unscorable:'unscorable',hit:'hits',miss:'misses',false_alarm:'false_alarms',correct_negative:'correct_negatives'} as const;
  const counts={prospective:{pending:0,unscorable:0,hits:0,misses:0,false_alarms:0,correct_negatives:0},backfill:{pending:0,unscorable:0,hits:0,misses:0,false_alarms:0,correct_negatives:0}};
  const previous={prospective:'',backfill:''};
  for(const e of ledger.entries){
    const f=e.forecast;
    if(f.status!=='ok'||!isForecast(f))return false;
    const hour=f.issue_time!.slice(0,13);
    if(hour<=previous[e.mode])return false;
    previous[e.mode]=hour;
    const issue=Date.parse(f.issue_time!),issued=Date.parse(f.issued_at!);
    if(issued>now||issue<=now-30*86400000)return false;
    if(e.mode==='prospective' ? !onTime(f) : !f.issue_time!.endsWith(':00:00Z'))return false;
    if(e.outcome==='pending'){if(e.reconciled_at!==null||e.evidence_sha256!==null)return false;}
    else{
      if(!e.reconciled_at||!e.evidence_sha256||!/^[a-f0-9]{64}$/.test(e.evidence_sha256))return false;
      const at=Date.parse(e.reconciled_at);
      if(at<Math.max(issued,issue+375*60000)||at>now)return false;
      if(e.outcome!=='unscorable'&&(['hit','false_alarm'].includes(e.outcome)!==(f.classification==='alert')))return false;
    }
    counts[e.mode][fields[e.outcome]]++;
  }
  return ledger.summaries.length===2 && ledger.summaries.every((s,i)=>s.mode===(i?'backfill':'prospective') && Object.values(fields).every(k=>s[k]===counts[s.mode][k]));
}
function onTime(f:Forecast){
  const issue=Date.parse(f.issue_time!),delay=Date.parse(f.issued_at!)-issue;
  return f.input_fetched_at!<f.issue_time! && issue-Date.parse(f.latest_input!)<=600000 &&
    (delay===0 || (f.issue_time!.endsWith(':00:00Z') && delay>=0 && delay<60000));
}
// Artifact binding for the displayed issue. Raw-receipt/model replay and historical CAS
// belong to the publisher, not the browser.
export function bindsIssue(s:Snapshot,ledger:unknown,card:unknown):boolean{
  if(!isForecastLedger(ledger)||!isModelCard(card)||ledger.generated_at_utc<s.generated_at_utc)return false;
  const f=s.forecast;
  if(f.status!=='ok')return true;
  const age=Date.parse(ledger.generated_at_utc)-Date.parse(f.issue_time!);
  return card.status==='qualified' && card.active_version===f.model_version && age>=0 && age<6*3600000 &&
    ledger.entries.some(e=>e.mode==='prospective' && (Object.keys(f) as (keyof Forecast)[]).every(k=>k==='drivers'?
      e.forecast.drivers.length===f.drivers.length&&f.drivers.every((d,i)=>d.feature===e.forecast.drivers[i].feature&&d.value===e.forecast.drivers[i].value):e.forecast[k]===f[k]));
}
export function isModelCard(value:unknown):value is ModelCard {
  if(!accepts('ModelCard',value))return false;
  const card=value as ModelCard;
  return card.status==='qualified' ? card.active_version==='solarwatch-v2.0-op' : card.active_version===null;
}
// An absent raster has a fetch receipt but no observation clock. In an
// edition, present rasters must also bind their own timed source receipts.
function plateReceipt(s: Snapshot, item: Snapshot['suvi'][number]): boolean {
  const {observation: o, wavelength: w} = item;
  const sources = s.sources.filter(x => x.source_name === `suvi_${w}`);
  const indices = s.sources.filter(x => x.source_name === `index_${w}`);
  if (!o.fetched_at_utc || o.fetched_at_utc > s.generated_at_utc || sources.length !== 1 ||
      !Object.keys(o).every(k => o[k as keyof typeof o] === sources[0][k as keyof typeof o]) ||
      indices.length !== 1) return false;
  const ix = indices[0], origin = 'https://services.swpc.noaa.gov';
  if (ix.source_url !== `${origin}/products/animations/suvi-primary-${w}.json`) return false;
  const dir = `${origin}/images/animations/suvi/primary/${w}/`;
  const alias = o.source_url === dir + 'latest.png';
  const absent = item.path === null;
  function timed(v: typeof o) {
    return v.observed_at_utc !== null && v.fetched_at_utc !== null &&
      v.observed_at_utc <= v.fetched_at_utc && v.http_status === 200 && v.age_minutes !== null &&
      Math.abs(v.age_minutes - (Date.parse(v.fetched_at_utc) - Date.parse(v.observed_at_utc)) / 60000) <= .018 &&
      v.status === (Date.parse(s.generated_at_utc) - Date.parse(v.observed_at_utc) <= 30 * 60000 ? 'ok' : 'stale');
  }
  if (absent ? o.observed_at_utc !== null || o.age_minutes !== null : !timed(o)) return false;
  if (alias) return !absent || (!!ix.fetched_at_utc && ix.fetched_at_utc <= o.fetched_at_utc &&
    ix.observed_at_utc === null && ix.age_minutes === null && ix.status === 'unavailable');
  if (!ix.fetched_at_utc || ix.fetched_at_utc > o.fetched_at_utc || !timed(ix) ||
      (!absent && ix.observed_at_utc !== o.observed_at_utc) || !o.source_url.startsWith(dir)) return false;
  const capture = new RegExp(`^or_suvi-l2-ci${w}_g\\d+_s(\\d{8}T\\d{6}Z)_e(\\d{8}T\\d{6}Z)_v[\\d-]+\\.png$`).exec(o.source_url.slice(dir.length));
  if (!capture || capture[1] !== ix.observed_at_utc!.replace(/[-:]/g, '') || capture[2] < capture[1]) return false;
  const end = capture[2].replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z');
  return accepts('utc', end) && end <= o.fetched_at_utc;
}
export function isSnapshot(value:unknown, edition = false):value is Snapshot {
  if(!accepts('Snapshot',value))return false;
  const s=value as Snapshot;
  return isForecast(s.forecast) && (s.forecast.status!=='ok'||onTime(s.forecast)) &&
    new Set(s.suvi.map(i=>i.wavelength)).size===s.suvi.length &&
    s.suvi.every(i=>[195,131,304].includes(i.wavelength) &&
      (i.observation.status==='unavailable' ? i.path===null && plateReceipt(s,i) :
        i.path===`images/suvi-${i.wavelength}.webp` && (!edition || plateReceipt(s,i))));
}
export function isBuffer(value:unknown):value is Buffer {return accepts('Buffer',value);}
