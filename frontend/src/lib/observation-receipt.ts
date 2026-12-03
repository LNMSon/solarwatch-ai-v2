import type { Buffer, Pair, Snapshot } from '../types/solarwatch';

const minute=60000;
const equalPair=(a:Pair|null|undefined,b:Pair|null|undefined)=>!!a && !!b && a.at===b.at && a.a===b.a && a.b===b.b && a.satellite===b.satellite;

// Validate the overlapping evidence in the public snapshot and buffer. The private
// seven-day context and model replay are available only to the publisher.
export function coherentXrs(s:Snapshot,b:Buffer):boolean {
  const at=Date.parse(s.generated_at_utc), key=b.source, x=s.xray, rows=b.samples;
  if(b.generated_at_utc!==s.generated_at_utc || key!==x.source || !['xray_1d','xray_7d'].includes(key??'') || !/^[a-f0-9]{64}$/.test(b.evidence_sha256??''))return false;
  let preferred='', newest='';
  for(const [name,days] of [['xray_1d',1],['xray_7d',7]] as const){
    const sources=s.sources.filter(o=>o.source_name===name);if(sources.length!==1)return false;
    const o=sources[0], obs=o.observed_at_utc, fetched=o.fetched_at_utc;
    if(o.source_url!==`https://services.swpc.noaa.gov/json/goes/primary/xrays-${days}-day.json` || (fetched && fetched>s.generated_at_utc) || (obs && (!fetched || obs>fetched || o.http_status!==200)))return false;
    if(o.status!==(obs ? at-Date.parse(obs)<=10*minute?'ok':'stale' : 'unavailable'))return false;
    if(obs && obs>newest){preferred=name;newest=obs;}
  }
  if(key!==preferred || rows.at(-1)?.at!==newest || !equalPair(rows.at(-1),x.current))return false;
  let prior=at-1440*minute, bucket=-1, n=0;
  const recent:Pair[]=[];
  for(let i=0;i<rows.length;i++){
    const r=rows[i],t=Date.parse(r.at), k=Math.floor(t/(5*minute));
    if(t<=prior || t>at || t%minute || r.satellite<1)return false;
    if(k!==bucket && i && !equalPair(rows[i-1],x.trace_5m[n++]))return false;
    if(t>=Math.floor(at/minute)*minute-14*minute)recent.push(r);
    prior=t;bucket=k;
  }
  if(!equalPair(rows.at(-1),x.trace_5m[n++]) || n!==x.trace_5m.length)return false;
  const fresh=at-Date.parse(newest)<=10*minute, trend=x.trend_15m;
  const flux=x.current!.b;
  const classes=[['X',1e-4],['M',1e-5],['C',1e-6],['B',1e-7],['A',1e-8]] as const;
  const [letter,unit]=classes.find(([,threshold])=>flux>=threshold)??classes[4];
  // JS and Python round decimal ties differently; accept either nearest tenth at a tie.
  if(fresh ? !x.noaa_class || !new RegExp(`^${letter}\\d+\\.\\d$`).test(x.noaa_class) || Math.abs(Number(x.noaa_class.slice(1))-flux/unit)>.050000000001 : x.noaa_class!==null)return false;
  if(trend.sample_count!==recent.length)return false;
  const edge=Math.floor(at/minute), minutes=recent.map(r=>Date.parse(r.at)/minute-edge+14);
  if(!fresh || recent.length<10 || minutes[0]>1 || minutes.at(-1)!<13 || recent.some((r,i)=>r.satellite!==recent[0].satellite || (i>0 && minutes[i]-minutes[i-1]>3)))return trend.direction==='unknown' && trend.slope_log10_per_min===null && trend.delta_log10===null;
  const y=recent.map(r=>Math.log10(r.b)),mean=minutes.reduce((a,b)=>a+b,0)/minutes.length, ymean=y.reduce((a,b)=>a+b,0)/y.length;
  let cov=0,variance=0;minutes.forEach((v,i)=>{cov+=(v-mean)*(y[i]-ymean);variance+=(v-mean)**2;});
  const slope=cov/variance,close=(v:number|null,target:number)=>v!==null && Math.abs(v-target)<=Math.max(1e-14,1e-12*Math.abs(target));
  return close(trend.delta_log10,y.at(-1)!-y[0]) && close(trend.slope_log10_per_min,slope) && trend.direction===(trend.slope_log10_per_min!>=.01?'rising':trend.slope_log10_per_min!<=-.01?'falling':'steady');
}

export function bindsObservation(s:Snapshot,b:Buffer|null,digest:string|null):boolean {
  if(!b || !digest || !coherentXrs(s,b))return false;
  const f=s.forecast, issue=Date.parse(f.issue_time!), generated=Date.parse(s.generated_at_utc);
  const source=s.sources.find(o=>o.source_name===b.source)!;
  if(generated>=issue){
    // Different telemetry can support a retained issue, not masquerade as its original input.
    return s.generated_at_utc>=f.issued_at! && !!source.fetched_at_utc && source.fetched_at_utc>=f.issued_at! && digest!==f.input_sha256;
  }
  const end=Math.ceil(issue/minute)*minute;
  let count24=0,count1=0;for(const r of b.samples){const t=Date.parse(r.at);if(t>=end-1440*minute){count24++;if(t>=end-60*minute)count1++;}}
  return digest===f.input_sha256 && b.source===f.source && source.status==='ok' && source.fetched_at_utc===f.input_fetched_at && source.observed_at_utc===f.latest_input && Date.parse(f.issued_at!)-generated<=10*minute && count24===f.count_24h && count1===f.count_1h;
}
