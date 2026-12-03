// Real route + Chromium image decode across a branch transition. The HTTPS
// responder serves saved bytes only; no network acquisition or model replay.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const origin = 'https://publication.invalid/';
const sources = new URL('../public/fallback-live/', import.meta.url);
const names = ['snapshot.json','forecast-ledger.json','model_card.json','xrays_1m_24h.json',
  ...[195,131,304].map(w => `images/suvi-${w}.webp`)];
const original = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(new URL(name,sources))])));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function edition(omit) {
  const members = {...original}, snapshot = JSON.parse(members['snapshot.json']);
  for (const item of snapshot.suvi.filter(i => omit.includes(i.wavelength))) {
    delete members[item.path];
    item.path = null;
    item.reason = 'Downloaded PNG could not be decoded';
    Object.assign(item.observation,{observed_at_utc:null,age_minutes:null,status:'unavailable'});
    Object.assign(snapshot.sources.find(s=>s.source_name===item.observation.source_name),item.observation);
  }
  if (omit.length) members['snapshot.json']=Buffer.from(JSON.stringify(snapshot));
  const manifest=Buffer.from(JSON.stringify({schema_version:1,generated_at_utc:snapshot.generated_at_utc,
    members:Object.fromEntries(Object.entries(members).map(([k,b])=>[k,sha(b)]))}));
  const id=sha(manifest),root=`gen/${id}/`;
  return {pointer:Buffer.from(JSON.stringify({schema_version:1,generation_id:id})),root,
    tree:Object.fromEntries(Object.entries({...members,'manifest.json':manifest}).map(([k,b])=>[root+k,b]))};
}
const first=edition([]),next=edition([195,131]),tree={...first.tree,...next.tree};
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error',
  define:{'import.meta.env.VITE_LIVE_DATA_BASE_URL':JSON.stringify(origin)}});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try {
  const page=await browser.newPage(), seen=[], errors=[];
  let latest=first, corrupt=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(`${origin}**`,async route=>{
    const name=route.request().url().slice(origin.length);seen.push(name);
    // Publish immediately after returning the old pointer, before any member fetch.
    const body=name==='latest.json'?latest.pointer:tree[name];
    latest=next;
    assert(body,`unexpected request: ${name}`);
    await route.fulfill({body:corrupt && name.endsWith('/snapshot.json')?Buffer.from('{}'):body,
      headers:{'access-control-allow-origin':'*','content-type':name.endsWith('.webp')?'image/webp':'application/json'}});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  const disk=page.locator('.live-disk-stage');
  const painted=band=>page.waitForFunction(w=>{const c=document.querySelector(`.live-disk-stage[data-band="${w}"] canvas`);return c?.width===768 && c?.height===768 && c.getContext('2d')?.getImageData(384,384,1,1).data[3]===255},String(band));
  await painted(195);
  assert(seen.slice(1).every(name=>name.startsWith(first.root)));
  const start=seen.length;
  await page.getByRole('button',{name:'Refresh observation bulletin'}).click();
  await painted(304);
  await page.getByText(/Composite unavailable for 195 Å/).waitFor();
  assert.match(await disk.getByRole('img').getAttribute('aria-label'),/304 angstroms/);
  assert.equal(seen[start],'latest.json');
  assert(seen.slice(start+1).every(name=>name.startsWith(next.root)));
  assert(!seen.slice(start).some(name=>/suvi-(195|131)\.webp$/.test(name)));
  corrupt=true;
  await page.getByRole('button',{name:'Refresh observation bulletin'}).click();
  await page.getByText('Archived bulletin · not live',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Chromium painted old retained edition, refreshed to 304 Å with two explicit outages, and rejected changed snapshot bytes.');
} finally { await browser.close(); await server.close(); }
