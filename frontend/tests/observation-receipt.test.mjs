// The gzipped test data preserves the original public JSON bytes. Original: real
// test_schedule (+25m) export. Refresh: collect + infer_and_verify.run at +15m.
// lastSecond: newly collected telemetry and retained entry at expiry−1s. All
// three bundles were checked by the publisher's verify_public, not just the UI.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
const fixtures=JSON.parse(gunzipSync(readFileSync(new URL('./sources/offhour-bulletins.json.gz',import.meta.url))));
const card=readFileSync(new URL('../public/fallback-live/model_card.json',import.meta.url));
const origin='https://fixture.invalid/live-data/';
const server=await createServer({define:{'import.meta.env.VITE_LIVE_DATA_BASE_URL':JSON.stringify(origin)},server:{host:'127.0.0.1',port:0},logLevel:'error'});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try{
 await server.listen();const app=`http://127.0.0.1:${server.httpServer.address().port}/`;
 for(const [fixture,variant] of [['original','valid'],['original','missing'],['original','changed sample'],['original','reencoded'],['original','invalid source clock'],['original','invalid receipt'],['refresh','valid'],['refresh','missing'],['refresh','inconsistent trace'],['lastSecond','expiry']]){
  const p=await browser.newPage();const bundle=fixtures[fixture], s=JSON.parse(bundle.snapshot), start=Date.parse(s.forecast.issue_time),end=start+6*3600000;
  const time=variant==='expiry'?end-1:Math.max(start,Date.parse(s.generated_at_utc));
  await p.clock.install({time:time-1000});await p.clock.pauseAt(new Date(time));
  await p.route(origin+'**',async r=>{
   const name=r.request().url().slice(origin.length);let body=bundle[name.replace(/\.json$/,'')];
   if(name==='latest.json')return r.fulfill({status:404,body:''});
   if(name==='model_card.json')body=card;
   if(name.startsWith('images/'))body=readFileSync(new URL('../public/fallback-live/'+name,import.meta.url));
   if(name==='xrays_1m_24h.json'){
    if(variant==='missing')return r.fulfill({status:404,body:''});
    if(variant==='reencoded')body+='\n';
    if(variant==='changed sample'){const b=JSON.parse(body);b.samples[100].b*=2;body=JSON.stringify(b);}
   }
   if(name==='snapshot.json' && variant==='inconsistent trace'){const v=JSON.parse(body);v.xray.trace_5m[0].b*=2;body=JSON.stringify(v);}
   if(name==='snapshot.json' && variant==='invalid source clock'){const v=JSON.parse(body);v.sources.find(o=>o.source_name===v.xray.source).fetched_at_utc=s.forecast.issue_time;body=JSON.stringify(v);}
   if(name==='snapshot.json' && variant==='invalid receipt'){const v=JSON.parse(body);v.forecast.input_sha256=null;body=JSON.stringify(v);}
   return r.fulfill({body,contentType:name.endsWith('.json')?'application/json':'image/webp'});
  });
  await p.goto(app);const outlook=p.locator('.live-outlook');await outlook.waitFor();
  if(variant==='valid'||variant==='expiry'){
   assert.equal(await outlook.locator('.live-prob strong').innerText(),'8.1%');assert.match(await outlook.innerText(),/Window open/);assert.match(await p.locator('.live-status').innerText(),/PUBLISHED/);
   if(variant==='expiry'){await p.clock.runFor(1);await outlook.getByText('No current forecast',{exact:true}).waitFor();assert.equal(await outlook.locator('.live-prob').count(),0);}
  }else{assert.match(await outlook.innerText(),/Forecast withheld/);assert.doesNotMatch(await outlook.innerText(),/\d+(?:\.\d+)?%/);}
  console.log(`${fixture} / ${variant}: ${variant==='valid'?'8.1% bound':variant==='expiry'?'open at 08:40:16.999Z; withheld at 08:40:17.000Z':'probability withheld'}`);await p.close();
 }
}finally{await browser.close();await server.close();}
