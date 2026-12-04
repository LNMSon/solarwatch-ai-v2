import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../frontend/package.json',import.meta.url))('playwright-core');
const sha=b=>createHash('sha256').update(b).digest('hex');

/** Read-only release check. A separate node validator checked the file receipts;
 * here the browser must actually request and render that same edition. */
export async function inspectBrowser({app,data,files,snapshot,prefix='',pointerAbsent=null,shots,spki,historical=false}) {
  const receipt={};
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1440,height:900};
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'chromium',args:['--disable-background-networking','--enable-unsafe-swiftshader',...(spki?[`--ignore-certificate-errors-spki-list=${spki}`]:[])]});
    try {
      const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',timezoneId:'UTC'}),page=await ctx.newPage();
      page.setDefaultTimeout(10000);
      const errors=[],rawErrors=[],requests=[],responses=[],confirmed=new Set();
      const pointer=data+'latest.json';
      let consoleAllowance=0;
      const record=(kind,url,message,expected=false)=>{
        const event={kind,url,message};
        rawErrors.push(event);
        if(!expected)errors.push(event);
      };
      const origins=new Set([new URL(app).origin,new URL(data).origin]);
      await ctx.route('**/*',r=>{const u=r.request().url();requests.push(u);assert(origins.has(new URL(u).origin),`unexpected origin: ${u}`);return r.continue()});
      page.on('console',m=>{
        if(m.type()!=='error')return;
        const url=m.location().url;
        const expected=url===pointer && consoleAllowance>0 && m.text()===`Failed to load resource: the server responded with a status of ${pointerAbsent} (${pointerAbsent===404?'Not Found':'Gone'})`;
        if(expected)consoleAllowance--;
        record('console',url,m.text(),expected);
      });
      page.on('pageerror',e=>record('pageerror',page.url(),e.message));
      page.on('requestfailed',r=>record('requestfailed',r.url(),r.failure()?.errorText,confirmed.has(r) && r.failure()?.errorText==='net::ERR_ABORTED'));
      page.on('response',r=>{
        responses.push(r);
        if(r.status()<400)return;
        const expected=!prefix && [404,410].includes(pointerAbsent) && r.url()===pointer && r.status()===pointerAbsent;
        if(expected){confirmed.add(r.request());consoleAllowance++}
        record('http',r.url(),String(r.status()),expected);
      });
      if(historical)await page.clock.setFixedTime(new Date(snapshot.forecast.issued_at));
      const label=historical?(mobile?'historicalMobile':'historical'):mobile?'mobile':'desktop';
      const proof=receipt[label]={viewport,chromium:browser.version(),screenshots:{},bands:[]};
      async function surface(name){
        const box=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);assert.deepEqual(box,[viewport.width,viewport.width],`${name}: overflow`);
        assert.equal(await page.locator('.mast').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(14, 17, 23, 0.76)');
        if(shots){await mkdir(shots,{recursive:true});const file=`${mobile?'mobile':'desktop'}-${name}.png`;const png=await page.screenshot({path:join(shots,file)});proof.screenshots[file]={bytes:png.length,sha256:sha(png)}}
      }
      const mars=app+'?view=orbits&planet=mars&date=2026-12-31';
      const entry=await page.goto(mars);proof.contentSecurityPolicy=entry.headers()['content-security-policy']||null;
      const map=page.locator('.orb-map');await map.waitFor();const text=await page.locator('main').innerText();
      for(const value of [/0\.36×/,/8m\s*11s/,/13m\s*41s/,/\+5m\s*31s/])assert.match(text,value);
      assert(!requests.some(u=>u.startsWith(data)||u.includes('/fallback-live/')),'geometry fetched the bulletin');
      await surface('mars-orbits');await page.getByRole('button',{name:'Play',exact:true}).click();await page.getByRole('button',{name:'Pause',exact:true}).click();
      await page.getByRole('navigation').getByRole('link',{name:'Observatory',exact:true}).click();
      await page.locator('.live-disk-stage').waitFor();
      const now=await page.evaluate(()=>Date.now());proof.viewingClock=new Date(now).toISOString();
      const age=now-Date.parse(snapshot.generated_at_utc);proof.dated=age<0||age>30*60000;
      if(proof.dated)assert.match(await page.locator('.archive-strip').innerText(),/Dated published bulletin/);
      assert(!/Archived bulletin · not live/.test(await page.locator('body').innerText()));
      if(pointerAbsent)assert.match(await page.locator('.archive-strip').innerText(),/Verified legacy capture/i);
      const rasterURLs=()=>requests.filter(u=>new URL(u).pathname.endsWith('.webp'));
      const initial=snapshot.suvi.find(i=>i.wavelength===195 && i.path) ?? snapshot.suvi.find(i=>i.path);
      const checkDemand=()=>assert(rasterURLs().every(u=>initial && u===data+prefix+initial.path),'unrequested raster before band selection');
      const canvasReady=w=>page.waitForFunction(w=>{const c=document.querySelector(`.live-disk-stage[data-band="${w}"] canvas`);return c?.width===768&&c?.height===768},String(w));
      if(initial)await canvasReady(initial.wavelength);
      checkDemand();
      async function refresh(selector){
        const count=responses.length;
        await page.getByRole('button',{name:'Refresh observation bulletin'}).click();
        await page.locator(selector).waitFor();
        for(const [name,file] of Object.entries(files)){
          if(name.startsWith('images/'))continue;
          const r=responses.slice(count).find(r=>r.url()===data+prefix+name);
          assert(r,`missing refresh response: ${name}`);assert.equal(sha(await r.body()),file.sha256,`mixed response: ${name}`);
        }
      }
      await refresh('.live-disk-stage');
      if(initial)await canvasReady(initial.wavelength);
      checkDemand();
      for(const item of snapshot.suvi){
        await page.getByRole('button',{name:new RegExp(`^${item.wavelength} Å`)}).click();
        if(!item.path){await page.getByText(new RegExp(`unavailable for ${item.wavelength} Å`)).waitFor();continue;}
        const raster=page.locator(`.live-disk-stage[data-band="${item.wavelength}"]`).getByRole('img');await raster.waitFor();
        await canvasReady(item.wavelength);
        const response=responses.findLast(r=>r.url()===data+prefix+item.path);
        assert(response,`missing selected raster: ${item.path}`);
        assert.equal(sha(await response.body()),files[item.path].sha256,`wrong raster: ${item.path}`);
        const geometry=await raster.evaluate(el=>{const r=el.getBoundingClientRect(),s=el.parentElement.getBoundingClientRect();return {width:r.width,height:r.height,uncropped:r.top>=s.top-1&&r.bottom<=s.bottom+1&&r.left>=s.left-1&&r.right<=s.right+1}});assert(geometry.uncropped);
        proof.bands.push({wavelength:item.wavelength,...geometry});
      }
      await surface('observatory');
      for(const [view,link] of [['forecast','Forecast'],['science','Science']]){
        const before=rasterURLs().length,selector=`.${view==='science'?'sci':'fc'}-view`;
        await page.getByRole('navigation').getByRole('link',{name:link,exact:true}).click();
        await page.locator(selector).waitFor();await refresh(selector);await surface(view);
        assert.equal(rasterURLs().length,before,`${link} fetched a raster`);
      }
      assert(!requests.some(u=>new URL(u).pathname.includes('/fallback-live/')),'silent fallback');
      assert.deepEqual(errors,[]);proof.errors=errors;proof.rawErrors=rawErrors;proof.requests=requests.length;
    }finally{await browser.close()}
  }
  return receipt;
}
