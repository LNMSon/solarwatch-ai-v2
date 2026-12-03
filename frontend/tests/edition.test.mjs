import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {loadBulletin} from '../src/lib/workspace.ts';

const base='https://fixture.invalid/live-data/';
const files=['snapshot.json','forecast-ledger.json','model_card.json','xrays_1m_24h.json', ...[195,131,304].map(b=>`images/suvi-${b}.webp`)];
const archive=Object.fromEntries(files.map(name=>[name,readFileSync(new URL('../public/fallback-live/'+name,import.meta.url))]));
const fixture = process.argv[2] ? Object.fromEntries(files.map(name=>[name,readFileSync(resolve(process.argv[2], name))])) : archive;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function edition(change, modifyManifest=x=>x, modifyPointer=x=>x){
  const members={...fixture}; const snapshot=JSON.parse(members['snapshot.json']);
  if(change){change(snapshot,members); members['snapshot.json']=JSON.stringify(snapshot);}
  const manifest=modifyManifest(JSON.stringify({schema_version:1,generated_at_utc:snapshot.generated_at_utc,members:Object.fromEntries(Object.entries(members).map(([name,value])=>[name,sha(value)]))}));
  const id=sha(manifest), root=`gen/${id}/`;
  return {id,root,files:{...fixture,'latest.json':modifyPointer(JSON.stringify({schema_version:1,generation_id:id})),[root+'manifest.json']:manifest,...Object.fromEntries(Object.entries(members).map(([name,value])=>[root+name,value]))}};
}
async function load(bundle, onRead=()=>{}){
  return loadBulletin(base,new AbortController().signal,async url=>{
    const local=url.startsWith('/fallback-live/');const path=url.slice(local?'/fallback-live/'.length:base.length);
    const bytes=(local?archive:bundle.files)[path];onRead(path);return bytes instanceof Response?bytes:new Response(bytes??null,{status:bytes==null?404:200});
  });
}
const valid=edition();const a=await load(valid);
assert.equal(a.base,base+valid.root,'edition must use its manifest root, never mutable paths');
assert.equal(a.saved,false);assert.equal(a.rejected,false);
for(const band of [195,131,304])assert.equal(sha(Buffer.from(await a.imageBlobs[band].arrayBuffer())),sha(fixture[`images/suvi-${band}.webp`]));
for(const path of [...files,'manifest.json']){
  const bad=edition();bad.files[bad.root+path]=Buffer.concat([Buffer.from(bad.files[bad.root+path]),Buffer.from(' ')]);
  assert((await load(bad)).saved,`changed bytes: ${path}`);
}
for(const status of [404,410,403,500]){const b=edition();b.files['latest.json']=new Response(null,{status});assert.equal((await load(b)).saved,![404,410].includes(status),`pointer HTTP ${status}`);}
assert((await load(edition((_s,m)=>{m['model_card.json']=Buffer.concat([m['model_card.json'],Buffer.from('\n')]);}))).saved,'a new manifest cannot approve a different model card');
for(const mutate of [
  s=>{s.suvi[0].observation.fetched_at_utc='2030-01-01T00:00:00Z';},
  s=>{const o=s.suvi[0].observation;o.source_url=o.source_url.replace('ci195','ci131');Object.assign(s.sources.find(x=>x.source_name===o.source_name),o);},
  s=>{const o=s.suvi[0].observation;o.age_minutes+=2;Object.assign(s.sources.find(x=>x.source_name===o.source_name),o);},
])assert((await load(edition(mutate))).saved,'an edition hash is not valid SUVI provenance');
const missing=(s,m)=>{
  const i=s.suvi.find(x=>x.wavelength===131); delete m[i.path]; i.path=null; i.reason='Source image unavailable';
  Object.assign(i.observation,{status:'unavailable',http_status:503,observed_at_utc:null,age_minutes:null});
  Object.assign(s.sources.find(o=>o.source_name==='suvi_131'),i.observation);
};
const partial=await load(edition(missing));assert(!partial.saved);assert.equal(partial.snapshot.suvi[1].reason,'Source image unavailable');assert(!partial.imageBlobs['131']);assert(partial.imageBlobs['195']);
for(const mutate of [
  s=>{s.suvi[1].observation.observed_at_utc=s.generated_at_utc;},
  s=>{s.suvi[1].observation.age_minutes=0;s.sources.find(o=>o.source_name==='suvi_131').age_minutes=0;},
  s=>{s.sources.find(o=>o.source_name==='suvi_131').http_status=200;},
  s=>{s.sources.push(s.sources.find(o=>o.source_name==='index_131'));},
  s=>{s.sources.find(o=>o.source_name==='index_131').source_url='https://fixture.invalid/';},
  s=>{s.sources.find(o=>o.source_name==='index_131').observed_at_utc=s.generated_at_utc;},
])assert((await load(edition((s,m)=>{missing(s,m);mutate(s);}))).saved);
const alias=await load(edition((s,m)=>{
  missing(s,m);const o=s.suvi[1].observation;
  o.source_url='https://services.swpc.noaa.gov/images/animations/suvi/primary/131/latest.png';
  Object.assign(s.sources.find(x=>x.source_name==='suvi_131'),o);
  Object.assign(s.sources.find(x=>x.source_name==='index_131'),{observed_at_utc:null,age_minutes:null,http_status:503,status:'unavailable'});
}));assert(!alias.saved);
const newer=edition(missing);
const race={files:{...valid.files}};
const paths=[];
const original=await load(race,path=>{paths.push(path);if(path==='latest.json')Object.assign(race.files,newer.files);});
assert.equal(original.base,base+valid.root);assert(original.imageBlobs['131']);
assert.deepEqual(paths.filter(p=>p==='latest.json'),['latest.json']);
assert(paths.slice(1).every(p=>p.startsWith(valid.root)));
const refreshed=await load(race);assert.equal(refreshed.base,base+newer.root);assert(!refreshed.imageBlobs['131']);
for(const change of [(s,m)=>{missing(s,m);delete s.suvi[1].reason;},(s,m)=>{missing(s,m);m['images/suvi-131.webp']=archive['images/suvi-131.webp'];},(s,m)=>{delete m[s.suvi[0].path];},s=>{s.suvi[1]=s.suvi[0];},s=>{s.suvi.pop();},s=>{s.suvi[0].path='../images/suvi-195.webp';},(s,m)=>{m['../escape']=Buffer.from('x');}])assert((await load(edition(change))).saved);
for(const modify of [x=>x.replace('{','{"extra":1,'),x=>x.replace('{','{"schema_version":1,'),x=>x.replace('"members":{','"members":{"snapshot\\u002ejson":"'+'0'.repeat(64)+'",'),x=>x.replace(/"generated_at_utc":"[^"]+"/,'"generated_at_utc":"2000-01-01T00:00:00Z"')])assert((await load(edition(undefined,modify))).saved);
for(const modify of [x=>x.replace('{','{"extra":1,'),x=>x.replace('{','{"generation_id":"'+valid.id+'",'),()=>'{',x=>x.replace(valid.id,valid.id.toUpperCase())])assert((await load(edition(undefined,undefined,modify))).saved);
console.log('Verified generation root, bytes of four receipts and all images, incomplete bands, strict metadata, absence-only legacy fallback');
