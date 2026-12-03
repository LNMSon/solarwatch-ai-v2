import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Both possible bulletin sources are unreachable; the ephemeris must not even try them.
const server = await createServer({server:{host:'127.0.0.1',port:0}, logLevel:'error', define:{'import.meta.env.VITE_LIVE_DATA_BASE_URL': JSON.stringify('https://bulletin.invalid/')}});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true});
  page.setDefaultTimeout(5000);
  const requests = [];
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin || u.pathname.startsWith('/fallback-live/')) {
      requests.push(u.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2026-12-03T12:00:00Z'));
  await page.goto(origin + '/?view=orbits&planet=mars&date=2026-12-31');
  await page.locator('.orb-pulse').waitFor({timeout:5000});
  const readings = await page.locator('.orb-pulse').innerText();
  for (const value of ['8m 11s','13m 41s','5m 31s','0.36×']) assert(readings.includes(value));
  assert.deepEqual(requests, []);
  await page.getByText('Display settings',{exact:true}).click();
  const viewport = page.locator('.space-viewport');
  const canvas = viewport.locator('canvas[data-frame]');
  await canvas.waitFor();
  const labels = page.getByRole('checkbox',{name:'Planet labels (3D)'});
  await labels.uncheck();
  await page.waitForFunction(() => [...document.querySelectorAll('.planet-label')].every(n => n.hidden));
  await labels.check();
  await page.locator('.planet-label:visible').first().waitFor();
  for (const [event,button] of [['wheel','System overview'],['mouse','Focus Mars'],['touch','System overview']]) {
    await page.getByRole('button',{name:button,exact:true}).click();
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.camera === 'flying');
    const box = await viewport.boundingBox(), x = box.x+10, y = box.y+25;
    if (event === 'wheel') await viewport.dispatchEvent('wheel',{deltaY:1});
    else if (event === 'mouse') await page.mouse.click(x,y);
    else await page.touchscreen.tap(x,y);
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.camera === 'idle',null,{timeout:750});
    const frame = await canvas.getAttribute('data-frame');
    await page.waitForTimeout(150);
    assert.equal(await canvas.getAttribute('data-frame'),frame,`${event}: interrupted camera must stay still`);
  }
  await page.getByRole('button',{name:'Focus Mars',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.camera === 'flying');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('svg.ephemeris').waitFor();
  assert.equal(await canvas.count(),0);
  // Drive the actual renderer just below and at the independent Mars/Earth arrival
  // instants; comparing rounded clock labels would shift both by fractions of a second.
  const thresholds = await page.evaluate(async () => {
    const {mountSpace} = await import('/src/views/space-stage.ts');
    const {positions} = await import('/src/lib/geometry.ts');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;width:300px;height:240px';
    document.body.append(host);
    const state = {date:'2026-12-31',selected:3,focus:true,grid:false,elapsed:0,zoom:1,yaw:.28,tilt:.68};
    const stage = mountSpace(host,state,() => { throw Error('Fixture lost WebGL2'); });
    const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    try {
      await paint();
      const events = [];
      const p = positions(state.date);
      for (const i of [2,3]) {
        const seconds = p[i].distance * (149597870.7 / 299792.458);
        for (const elapsed of [seconds-0.000001,seconds]) {
          stage.update({...state,elapsed});
          await paint();
          events.push([...host.querySelectorAll('.planet-label[data-hit=true]')].map(n=>n.textContent).sort());
        }
      }
      return events;
    } finally { stage.dispose(); host.remove(); }
  });
  assert.deepEqual(thresholds,[[],['Earth'],['Earth'],['Earth','Mars']]);
  await page.getByRole('group',{name:'Compare Earth with a planet'}).getByRole('button',{name:'Venus',exact:true}).click();
  assert.equal(new URL(page.url()).searchParams.get('planet'),'venus');
  assert.equal(new URL(page.url()).searchParams.get('date'),'2026-12-31');
  assert.deepEqual(requests, []);
  console.log('PASS: cold Mars without either bulletin, controls, interrupted flight, runtime reduced motion and deep link');
} finally { await browser.close(); await server.close(); }
