// Only bundled receipts and loopback assets are used; no publication or model run.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, plugins: [{
  name: 'forecast-view-fixture',
  configureServer(s) {
    s.middlewares.use('/forecast-fixture', async (_, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(await s.transformIndexHtml('/forecast-fixture', `<meta name="viewport" content="width=device-width"><main></main><script type="module">
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import Live from '/src/views/Live.tsx'; import Forecast from '/src/views/Forecast.tsx';
        const root=createRoot(document.querySelector('main')), base='/fallback-live/';
        const [snapshot,ledger,card,buffer]=await Promise.all(['snapshot','forecast-ledger','model_card','xrays_1m_24h'].map(n=>fetch(base+n+'.json').then(r=>r.json())));
        const issue=Date.parse(snapshot.forecast.issue_time);
        const loadRaster=(band,signal)=>fetch(base+'images/suvi-'+band+'.webp',{signal}).then(r=>r.blob());
        window.show=(view,state)=>{
          const s=structuredClone(snapshot),l=structuredClone(ledger);
          const tally=l.summaries.find(x=>x.mode==='prospective'); Object.assign(tally,{hits:1,misses:2,pending:3,unscorable:4});
          const partial=state==='partial'||state==='missing';
          if(partial)for(const i of s.suvi){if(i.wavelength!==304||state==='missing'){i.path=null;i.reason='Source composite unavailable';}}
          root.render(React.createElement(view==='live'?Live:Forecast,{generation:0,route:{view,band:'195',planet:'mars',date:'2026-12-02',case:0},update:()=>{},now:issue+(state==='expired'?21600000:state==='preissue'?0:60000),data:{snapshot:s,ledger:l,card,buffer,base,rejected:state==='rejected',saved:state==='saved',loadRaster}}));
        };window.show('forecast','current');
      </script>`));
    });
  },
}] });
let browser;
try {
  await server.listen();
  const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/forecast-fixture');
  const outlook=page.locator('.live-outlook');
  await outlook.waitFor();
  assert.match(await page.locator('.fc-tally').innerText(),/10 issued \/ 3 pending \/ 3 scored/);
  assert.equal(await page.locator('.fc-summary').first().isVisible(),false);
  assert.match(await outlook.innerText(),/30\.04% alert threshold/);
  assert.match(await outlook.innerText(),/Low chance of a strong flare/);
  assert.match(await outlook.innerText(),/Issued 2026-12-02 10:00:01 UTC/);
  assert.match(await outlook.innerText(),/Target starts 2026-12-02 10:00:00 UTC/);
  assert.match(await outlook.innerText(),/Expires 2026-12-02 16:00:00 UTC/);
  const slider=outlook.getByRole('slider');await slider.focus();await slider.press('Home');
  assert.equal(await slider.getAttribute('aria-valuenow'),'1');
  const start=await slider.getAttribute('aria-valuetext');await slider.press('End');
  assert.notEqual(await slider.getAttribute('aria-valuetext'),start);
  for(const band of ['C1','M1','X1'])assert(await slider.getByText(band,{exact:true}).isVisible());
  for (const [state,label] of [['preissue','No current forecast'],['expired','No current forecast'],['rejected','Forecast withheld'],['saved','Historical issue']]) {
    await page.evaluate(state=>window.show('forecast',state),state);
    await outlook.getByText(label,{exact:true}).first().waitFor();
    assert.doesNotMatch(await outlook.innerText(),/Low chance of a strong flare/);
    if(state!=='saved') assert.equal(await outlook.locator('.live-prob').count(),0);
    if(state==='preissue') assert.match(await outlook.innerText(),/not active before both issuance and the target start/i);
  }
  await page.evaluate(()=>window.show('live','partial'));
  await page.getByText(/Showing 304 Å instead/).waitFor();
  const disk=page.getByRole('img',{name:/304 angstroms/});
  assert.equal(await page.locator('.live-band-controls button').filter({hasText:'304 Å'}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.live-band-controls button').filter({hasText:'195 Å'}).getAttribute('aria-pressed'),'false');
  await page.waitForFunction(()=>document.querySelector('.live-disk-stage canvas')?.width===768);
  assert(await disk.evaluate(el=>el.getContext('2d').getImageData(0,0,el.width,el.height).data.some((v,i)=>i%4!==3&&v>30)));
  await page.evaluate(()=>window.show('live','missing'));
  await page.getByText('No SUVI composite available.').waitFor();
  assert.equal(await page.locator('.live-globe').count(),0);
  console.log('PASS: decision clocks and gating, actual XRS-B waveform, prospective denominator, verified bitmap and unavailable imagery.');
} finally { await browser?.close(); await server.close(); }
