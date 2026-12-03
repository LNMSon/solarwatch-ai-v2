import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { bands, jsonNames } from './verify_public_deploy.mjs';
const require=createRequire(new URL('../frontend/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const mars='?view=orbits&planet=mars&date=2026-12-31';
const percentage=n=>(100*n).toFixed(1)+'%';

export async function inspectBrowser({app,data,files,snapshot,shots,spki,historical=false}) {
  const receipt={};
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1440,height:900};
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || 'chromium',args:[
      '--disable-background-networking',...(spki?[`--ignore-certificate-errors-spki-list=${spki}`]:[])]});
    try {
      const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',timezoneId:'UTC'});
      const page=await ctx.newPage(); page.setDefaultTimeout(10000);
      const errors=[],requests=[],responses=[];
      const origins=[new URL(app).origin,new URL(data).origin];
      await ctx.route('**/*',async r=>{
        const url=r.request().url(); requests.push(url);
        if(!origins.includes(new URL(url).origin)){ errors.push('unexpected origin '+url); return r.abort(); }
        await r.continue();
      });
      page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
      page.on('pageerror',e=>errors.push(e.message));
      page.on('requestfailed',r=>errors.push(`${r.failure()?.errorText}: ${r.url()}`));
      page.on('response',r=>{responses.push(r); if(r.status()>=400)errors.push(`${r.status()}: ${r.url()}`);});
      if(historical) await page.clock.setFixedTime(new Date(snapshot.forecast.issued_at));
      const label=historical?(mobile?'historicalMobile':'historical'):mobile?'mobile':'desktop';
      const proof=receipt[label]={viewport,chromium:browser.version(),overflow:{},screenshots:{}};
      async function surface(view){
        const box=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
        assert.deepEqual(box,[viewport.width,viewport.width],view+' horizontal overflow'); proof.overflow[view]=box;
        const region=page.locator({live:'.bulletin-column',orbits:'.orb-map',forecast:'.fc-summary',science:'.sci-lead'}[view]).first();
        const color=await region.evaluate(el=>getComputedStyle(el).backgroundColor);
        assert.equal(color,'rgb(35, 33, 29)',`${view}: expected warm charcoal surface`);
        assert.equal(await page.locator('.mast').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(238, 235, 223)','cream masthead');
        assert.match(await page.locator('main h1').evaluate(el=>getComputedStyle(el).fontFamily),/^Georgia\b/,'shared editorial heading');
        if(mobile){
          const targets=await page.locator('nav a,button,input:not([type=checkbox]),label:has(input[type=checkbox]),select,summary').evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>{
            const {width,height}=el.getBoundingClientRect();return {name:el.getAttribute('aria-label')||el.textContent.trim()||el.type,width,height};
          }));
          for(const t of targets)assert(t.width>=44&&t.height>=44,`${view} target: ${JSON.stringify(t)}`);
          (proof.targets??={})[view]=targets;
        }
      }
      async function fold(name,selector){
        const el=page.locator(selector);await el.waitFor({state:'visible'});
        const box=await el.boundingBox(),mast=await page.locator('.mast').boundingBox();
        assert(box && box.y>=mast.y+mast.height-1 && box.y+box.height<=viewport.height && box.x>=0 && box.x+box.width<=viewport.width,`${name} outside visible fold: ${JSON.stringify(box)}`);
        return {...box,bottom:box.y+box.height};
      }
      async function screenshot(name){
        if(!shots)return;
        await mkdir(shots,{recursive:true});
        const png=await page.screenshot({path:join(shots,name),animations:'disabled'});
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[viewport.width,viewport.height]); assert(png.length<400000);
        proof.screenshots[name]={bytes:png.length,sha256:createHash('sha256').update(png).digest('hex')};
      }
      async function bound(names,since=0){
        for(const name of names){
          const expected=new URL(data+name);
          const fetched=responses.slice(since).find(r=>{
            const u=new URL(r.url());return u.origin===expected.origin && u.pathname===expected.pathname;
          });
          assert(fetched,`app did not load ${name} from ${data}`);
          assert.equal(createHash('sha256').update(await fetched.body()).digest('hex'),files[name].sha256,`app bytes differ: ${name}`);
        }
      }
      const entry=await page.goto(app+(mobile?mars:''));
      proof.contentSecurityPolicy=entry.headers()['content-security-policy'] || null;
      const outlook=page.locator('.live-outlook');
      if(mobile){
        const play=page.getByRole('button',{name:'Play',exact:true});await play.waitFor();
        assert.equal(page.url(),app+mars); assert.equal(await page.locator('input[type=date]').inputValue(),'2026-12-31');
        assert.equal(await page.getByRole('button',{name:'Mars',exact:true}).getAttribute('aria-pressed'),'true');
        await page.getByRole('heading',{name:'Follow the Light',exact:true}).waitFor();
        assert.match(await page.locator('.orb-earth.orb-readout').innerText(),/Earth/);
        assert.match(await page.locator('.orb-dest.orb-readout').innerText(),/Mars/);
        assert.match(await page.locator('.orb-pulse ol').innerText(),/Earth[\s\S]+Mars/);
        proof.light=await fold('Follow the Light','.orb-pulse');
        proof.play=await fold('Play','.orb-play');
        assert.equal(await page.evaluate(()=>scrollY),0);await surface('orbits');if(!historical)await screenshot('mobile-mars-orbits.png');
        await play.click();await page.getByRole('button',{name:'Pause',exact:true}).click();
        await page.getByRole('link',{name:'Live Observatory'}).click();
      }
      await page.getByText('PUBLISHED',{exact:true}).waitFor();await bound(jsonNames);await surface('live');
      const now=await page.evaluate(()=>Date.now()); proof.viewingClock=new Date(now).toISOString();
      const age=now-Date.parse(snapshot.generated_at_utc),dated=age<0||age>30*60000;
      proof.dated=dated;
      if(dated){
        assert.match(await page.locator('.archive-strip').innerText(),/Dated published bulletin · not current/);
        assert.match(await outlook.innerText(),/No current forecast/); assert(!/\d+(?:\.\d+)?%/.test(await outlook.innerText()));
      }else if(snapshot.forecast.status==='ok'){
        assert.equal(await outlook.locator('.live-prob strong').innerText(),percentage(snapshot.forecast.probability));
      }else assert.equal(await outlook.locator('.live-prob').count(),0);
      if(historical)assert(!dated && snapshot.forecast.status==='ok' && (await outlook.innerText()).includes('Window open'),'expected qualified historical issue');
      proof.outlook=dated?'suppressed':snapshot.forecast.status==='ok'?percentage(snapshot.forecast.probability):snapshot.forecast.status;
      assert.equal(await page.evaluate(()=>scrollY),0);
      assert.equal(await page.locator('.live-disk h1').innerText(),'The Sun');
      assert.equal(await outlook.locator('h2').innerText(),'Six-hour M1+ flare outlook');
      assert.equal(await page.locator('.live-status p').innerText(),snapshot.plain_english_brief.headline);
      assert.equal(await page.locator('.live-status h2').innerText(),`${snapshot.plain_english_brief.overall_status} at capture`);
      const sun=await fold('Sun','.live-disk-stage img'),headline=await fold('bulletin headline','.live-status p');
      const reading=await fold('outlook',dated||snapshot.forecast.status!=='ok'?'.live-outlook [role=status] strong':'.live-meter-key');
      if(!dated&&snapshot.forecast.status==='ok')await fold('issued probability','.live-prob strong');
      const impacts=await page.locator('.impact-strip').boundingBox(),system=await page.locator('.system-spread').boundingBox();
      assert(impacts.y>=reading.bottom-1 && system.y>=impacts.y+impacts.height-1,'system must follow the bulletin and Earth impacts');
      assert(mobile?headline.y>=sun.bottom:headline.x>=sun.x+sun.width,'unexpected Sun/bulletin layout');
      assert.deepEqual(await page.locator('.impact-strip dd').allTextContents(),['R','S','G'].map(k=>k+(snapshot.geomagnetic.scales?.[k]??' —')));
      proof.landing={sun,headline,reading,systemTop:system.y};
      proof.bands=[];
      for(const band of bands){
        await page.getByRole('button',{name:`${band} Å`,exact:true}).click();
        const path=`images/suvi-${band}.webp`,img=page.locator('.live-disk-stage img');
        await page.waitForFunction(path=>new URL(document.querySelector('.live-disk-stage img')?.currentSrc || location.href).pathname===path,new URL(data+path).pathname);
        await img.evaluate(el=>el.decode());
        const start=responses.length;
        await page.getByRole('button',{name:'Refresh observation bulletin'}).click();
        await page.getByText('PUBLISHED',{exact:true}).waitFor();
        const size=await img.evaluate(async el=>{await el.decode();return [el.naturalWidth,el.naturalHeight]});
        assert.deepEqual(size,[768,768]);await bound([...jsonNames,path],start);proof.bands.push({band,size,refreshed:true});
        const intact=await img.evaluate(el=>{
          const r=el.getBoundingClientRect(),s=el.parentElement.getBoundingClientRect();
          if(getComputedStyle(el).objectFit!=='contain'||r.top<s.top-1||r.bottom>s.bottom+1||r.left<s.left-1||r.right>s.right+1)return false;
          // The NOAA caption occupies the bottom strip of the raster. Hit-test it for overlays.
          return [.1,.5,.9].every(f=>document.elementFromPoint(r.left+r.width*f,r.bottom-2)===el);
        });
        assert(intact,`${band} Å default frame crops or obscures NOAA caption`);
        if(historical && band===195)await screenshot(mobile?'mobile-observatory.png':'desktop-observatory.png');
      }
      if(!historical){
        await page.getByRole('link',{name:'AI Forecast & Track Record'}).click(); await page.getByRole('button',{name:'Reveal outcome'}).waitFor();await surface('forecast');
        if(!mobile){await page.getByRole('link',{name:'Solar System & Light'}).click();await page.locator('.orb-readouts').waitFor();await surface('orbits');}
        await page.getByRole('link',{name:'Model Card & Science'}).click();await page.locator('.sci-candidate').waitFor();await surface('science');
        if(!mobile && shots){
          const graph=page.locator('.sci-chart-wrap svg');
          await graph.evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().bottom-innerHeight+24));
          for(const [s,selector] of Object.entries({benchmark:'.sci-candidate',reliability:'.sci-chart-wrap svg',stress:'.sci-evidence section:last-child tbody tr:first-child'})){
            const box=await page.locator(selector).boundingBox();assert(box.y>0&&box.y+box.height<900,`${s}: ${JSON.stringify(box)}`);proof[s]=box;
          }
          await screenshot('desktop-model-card.png');
        }
      }
      assert(!requests.some(u=>new URL(u).pathname.includes('/fallback-live/')),'silent fallback was requested');
      assert.deepEqual(errors,[]);proof.errors=errors;proof.requests=requests.length;
    } finally {await browser.close();}
  }
  return receipt;
}
