import {createRoot} from 'react-dom/client';
import {useEffect,useState} from 'react';
import type {Snapshot} from './types/solarwatch';
import {isSnapshot,bindsIssue} from './lib/snapshot';
import './style.css';
const fallback='/fallback-live/';
type Bulletin={s:Snapshot; base:string; saved:boolean};
function App(){
 const [bulletin,set]=useState<Bulletin|null>(null),[failed,fail]=useState(false);
 useEffect(()=>{const ctrl=new AbortController();(async()=>{
   for(const [base,saved] of [[import.meta.env.VITE_LIVE_BASE_URL,false],[fallback,true]] as const){
     if(!base)continue;
     try{const prefix=String(base).replace(/\/?$/,'/');const r=await fetch(prefix+'snapshot.json',{signal:ctrl.signal,cache:'no-cache'});if(!r.ok)continue;
       const s:unknown=await r.json();if(!isSnapshot(s))continue;
       if(s.forecast.status==='ok'){
         const [ledger,card]=await Promise.all(['forecast-ledger.json','model_card.json'].map(async name=>{const a=await fetch(prefix+name,{signal:ctrl.signal,cache:'no-cache'});return a.ok?a.json():null;}));
         if(!bindsIssue(s,ledger,card))continue;
       }
       set({s,base:prefix,saved});return;}catch{if(ctrl.signal.aborted)return;}
   }fail(true);
 })();return ()=>ctrl.abort();},[]);
 if(!bulletin)return <main><h1>SolarWatch</h1><p role="status">{failed?'Observation bulletin unavailable.':'Loading observations…'}</p></main>;
 const {s,base,saved}=bulletin,b=s.plain_english_brief;
 return <main><header><small>SPACE WEATHER / OBSERVATIONS</small><h1>SolarWatch</h1><p>{saved?'Saved observation bulletin — not live':'Published observation bulletin'} · <time>{s.generated_at_utc}</time></p></header>
 <section><h2>{b.overall_status} at issue time</h2><p>{b.headline}</p><p>Radio: {b.radio}</p><p>GPS: {b.gps}</p><p>Aurora: {b.aurora}</p></section>
 <section><h2>Solar instruments</h2><p>XRS-B class: {s.xray.noaa_class??'unknown'} · 15-minute trend: {s.xray.trend_15m.direction} ({s.xray.trend_15m.sample_count} samples).</p><p>Planetary Kp: {s.geomagnetic.current?.value??'unknown'} · at {s.geomagnetic.current?.at??'unknown'}</p>
 <div className="mt-4 grid gap-4 sm:grid-cols-3">{s.suvi.map(i=><figure key={i.wavelength}>{i.path?<img src={base+i.path} width="768" height="768" alt={`Solar ultraviolet composite at ${i.wavelength} angstroms`}/>:<p>Image unavailable</p>}<figcaption>{i.wavelength} Å · {i.observation.status} at issue<br/>{i.observation.observed_at_utc??'Unknown capture'}</figcaption></figure>)}</div></section>
 {s.forecast.status==='ok' && <section aria-label="Issued forecast details"><h2>Issuance record</h2><p>Issued {s.forecast.issued_at} · latest input {s.forecast.latest_input} · receipt {s.forecast.input_fetched_at}.</p><p>Seed-model range {s.forecast.lower?.toFixed(3)}–{s.forecast.upper?.toFixed(3)}; threshold {s.forecast.threshold?.toFixed(3)} ({s.forecast.classification}). This spread is not a confidence interval.</p><ul>{s.forecast.drivers.map(d=><li key={d.feature}>{d.feature}: {d.value.toPrecision(4)}</li>)}</ul></section>}
 <section><h2>Six-hour M1+ forecast</h2><p>{s.forecast.status==='ok' && s.forecast.probability!==null?`${s.forecast.risk} · ${(s.forecast.probability*100).toFixed(1)}% at ${s.forecast.issue_time}`:`${s.forecast.status}: ${s.forecast.reason}`}</p><p>Valid XRS-B minutes: {s.forecast.count_1h}/60 and {s.forecast.count_24h}/1440. <a href="/archive/model_card.json">Model evaluation</a></p></section>
 <section><h2>Source clocks</h2><div className="overflow-x-auto"><table><thead><tr><th>Endpoint</th><th>At issue</th><th>Observation (UTC)</th></tr></thead><tbody>{s.sources.map(p=><tr key={p.source_name}><td><a href={p.source_url}>{p.source_name}</a></td><td>{p.status}</td><td>{p.observed_at_utc??'Unknown'}</td></tr>)}</tbody></table></div></section><footer className="mt-4"><small>NOAA Space Weather Prediction Center · Retrospective model skill is not prospective verification.</small></footer></main>
}
createRoot(document.getElementById('root')!).render(<App/>);
