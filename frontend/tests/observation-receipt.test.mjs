// The gzipped test data preserves the original public JSON bytes. Original: real
// test_schedule (+25m) export. Refresh: collect + infer_and_verify.run at +15m.
// lastSecond: newly collected telemetry and retained entry at expiry-1s. All
// three bundles are served as byte-pinned generations, like the publisher.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
const fixtures=JSON.parse(gunzipSync(readFileSync(new URL('./sources/offhour-bulletins.json.gz',import.meta.url))));
const card=readFileSync(new URL('../public/fallback-live/model_card.json',import.meta.url));
const origin='https://fixture.invalid/live-data/';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const server=await createServer({define:{'import.meta.env.VITE_LIVE_DATA_BASE_URL':JSON.stringify(origin)},server:{host:'127.0.0.1',port:0},logLevel:'error'});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try{
 await server.listen();const app=`http://127.0.0.1:${server.httpServer.address().port}/`;
 for(const [fixture,variant] of [['original','valid'],['original','missing'],['original','changed sample'],['original','reencoded'],['original','invalid source clock'],['original','invalid receipt'],['refresh','valid'],['refresh','missing'],['refresh','inconsistent trace'],['lastSecond','expiry']]){
  const p=await browser.newPage();const bundle=fixtures[fixture], s=JSON.parse(bundle.snapshot), start=Date.parse(s.forecast.issue_time),end=start+6*3600000;
  const time=variant==='expiry'?end-1:Math.max(start,Date.parse(s.generated_at_utc));
  await p.clock.install({time:time-1000});await p.clock.pauseAt(new Date(time));
  const members={...bundle,'model_card':card};
  for(const item of s.suvi)if(item.path)members[item.path]=readFileSync(new URL(`../public/fallback-live/${item.path}`,import.meta.url));
  if(variant==='changed sample'){const b=JSON.parse(members['xrays_1m_24h']);b.samples[100].b*=2;members['xrays_1m_24h']=JSON.stringify(b);}
  if(variant==='reencoded')members['xrays_1m_24h']+='\n';
  if(variant==='invalid source clock'){const v=JSON.parse(members.snapshot);v.sources.find(o=>o.source_name===v.xray.source).fetched_at_utc=s.forecast.issue_time;members.snapshot=JSON.stringify(v);}
  if(variant==='invalid receipt'){const v=JSON.parse(members.snapshot);v.forecast.input_sha256=null;members.snapshot=JSON.stringify(v);}
  if(variant==='inconsistent trace'){const v=JSON.parse(members.snapshot);v.xray.trace_5m[0].b*=2;members.snapshot=JSON.stringify(v);}
  const files={'snapshot.json':members.snapshot,'forecast-ledger.json':members['forecast-ledger'],'model_card.json':members.model_card,'xrays_1m_24h.json':members['xrays_1m_24h']};
  for(const item of s.suvi)if(item.path)files[item.path]=members[item.path];
  const manifest=Buffer.from(JSON.stringify({schema_version:1,generated_at_utc:s.generated_at_utc,members:Object.fromEntries(Object.entries(files).map(([name,body])=>[name,digest(body)]))}));
  const gid=digest(manifest),root=`gen/${gid}/`;
  await p.route(origin+'**',async r=>{
   const name=r.request().url().slice(origin.length);
   if(name==='latest.json')return r.fulfill({body:JSON.stringify({schema_version:1,generation_id:gid}),contentType:'application/json'});
   if(name===root+'manifest.json')return r.fulfill({body:manifest,contentType:'application/json'});
   const body=files[name.startsWith(root)?name.slice(root.length):''];
   if(variant==='missing'&&name===root+'xrays_1m_24h.json')return r.fulfill({status:404,body:''});
   if(!body)return r.fulfill({status:404,body:''});
   return r.fulfill({body,contentType:name.endsWith('.json')?'application/json':'image/webp'});
  });
  await p.goto(app);const outlook=p.locator('.live-outlook');await outlook.waitFor();
  if(variant==='valid'||variant==='expiry'){
   assert.equal(await outlook.locator('.live-prob strong').innerText(),'8.1%');assert.match(await outlook.innerText(),/Window open/);assert.match(await p.locator('.live-status').innerText(),/PUBLISHED/);
   if(variant==='expiry'){await p.clock.runFor(1);await outlook.getByText('No current forecast',{exact:true}).waitFor();assert.equal(await outlook.locator('.live-prob').count(),0);}
  }else{assert.match(await outlook.innerText(),/Historical issue|Forecast withheld|No current forecast/);assert.doesNotMatch(await p.locator('.live-status').innerText(),/PUBLISHED/);}
  console.log(`${fixture} / ${variant}: ${variant==='valid'?'8.1% bound':variant==='expiry'?'open at 08:40:16.999Z; withheld at 08:40:17.000Z':'probability withheld'}`);await p.close();
 }
}finally{await browser.close();await server.close();}
