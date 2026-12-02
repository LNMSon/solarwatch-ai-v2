// Run against a built, locally served preview. PLAYWRIGHT_MODULE can point at an external install.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin=process.env.PREVIEW_URL || 'http://127.0.0.1:4178';
assert(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || 'chromium',args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const query='?view=forecast&band=195&planet=mars&date=2026-12-31&case=0';
  const base=origin+'/'+query;
  async function visible(label,id){
    await page.waitForFunction(id=>document.activeElement?.id===id,id);
    assert.equal(page.url(),base+'#'+id);
    const bounds=await page.locator('#'+id).evaluate(el=>{
      const {top,bottom}=el.getBoundingClientRect();return {headerBottom:document.querySelector('.mast').getBoundingClientRect().bottom,top,bottom,viewport:innerHeight};
    });
    assert(bounds.headerBottom<=bounds.top && bounds.bottom<=bounds.viewport,`${label}: ${JSON.stringify(bounds)}`);
    console.log(label,JSON.stringify(bounds));
  }
  await page.goto(base+'#track-record');
  await page.getByRole('button',{name:'Reveal outcome'}).waitFor(); // Full trace changes the maximum scroll distance.
  await visible('direct load','track-record');
  await page.goto(base+'#recorded-cases');
  await visible('fully mounted native fragment','recorded-cases');
  await page.goBack();await visible('native Back','track-record');
  await page.getByRole('link',{name:'Live Observatory',exact:true}).click();
  await page.getByRole('link',{name:'Recorded cases',exact:true}).click();
  await visible('cross-view link','recorded-cases');
  await page.getByRole('link',{name:'Model Card & Science',exact:true}).click();
  await page.goBack();await visible('cross-view Back','recorded-cases');
  await page.goto(base);await page.getByRole('button',{name:'Reveal outcome'}).waitFor();
  assert.equal(await page.evaluate(()=>scrollY),0);assert.deepEqual(errors,[]);
  console.log('Hashless load at y=0; no page errors.');
} finally {await browser.close();}
