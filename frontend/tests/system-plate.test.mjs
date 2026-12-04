// Run against a built, locally served archive preview via scripts/check_frontend.sh.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:4178';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
// Nearest whole degrees from the committed Horizons vectors for 2026-12-01 00:00 UTC.
const bearings = Object.entries({ Mercury: 186, Venus: 91, Earth: 68, Mars: 114,
  Jupiter: 136, Saturn: 13, Uranus: 63, Neptune: 3 });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  for (const [width,height] of [[320,568],[320,740],[390,844],[1440,900]]) {const navName='Solar System';
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 500 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'));
    await page.goto(`${origin}/?date=2026-12-01`);
    const atlas = page.getByRole('region', { name: 'Solar System', exact: true });
    await atlas.getByRole('link', { name: '4 Mars', exact: true }).waitFor();
    const image=page.locator('.live-disk-stage img');
    await image.evaluate(el=>el.decode());
    const frame=await image.evaluate(el=>{const r=el.getBoundingClientRect(),s=el.parentElement.getBoundingClientRect();return {fit:getComputedStyle(el).objectFit,bottom:r.bottom,intact:r.top>=s.top-1 && r.bottom<=s.bottom+1};});
    assert.equal(frame.fit,'contain'); assert(frame.intact);
    if(width===390) assert((await page.locator('.live-meter-key').boundingBox()).y+(await page.locator('.live-meter-key').boundingBox()).height<=height);
    assert((await page.locator('.system-spread').boundingBox()).y>(await page.locator('.live-outlook').boundingBox()).y);
    const ax = await context.newCDPSession(page);
    async function checkBearings(expected) {
      const { nodes } = await ax.send('Accessibility.getFullAXTree');
      for (const [name, degrees] of expected) {
        const link = nodes.find(node => !node.ignored && node.role?.value === 'link' && new RegExp(`^\\d ${name}$`).test(node.name?.value));
        assert.match(link?.description?.value || '', new RegExp(`\\b${degrees} degrees\\b`), `${width}px ${name}: no matching bearing in Chromium accessibility tree`);
      }
      const plot = nodes.find(node => node.role?.value === 'image' && /eight planetary bearings/.test(node.name?.value));
      assert.match(plot?.description?.value || '', /J2000.*0°.*right.*counterclockwise/i);
      assert.equal(await page.locator('nav').getByRole('link', { name: navName, exact: true }).count(), 1, `${width}px: navigation label in name`);
    }
    await checkBearings(bearings);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    async function activate(locator) {
      if (width < 500) await locator.tap(); else await locator.press('Enter');
    }
    await activate(page.locator('.live-band-controls button').filter({hasText:'304 Å'}));
    await page.getByRole('img',{name:/304 angstroms/}).evaluate(el=>el.decode());
    const overhead = atlas.getByRole('button', {name:'Overhead'});
    await activate(overhead);
    await atlas.getByRole('img', {name:/Overhead diagram/}).waitFor();
    // A touch on the lower arc selects its planet, not the overlapping SVG viewport.
    const orbit = atlas.locator('.ephemeris-track').nth(3).locator('ellipse').last();
    await orbit.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.ephemeris-camera').getAnimations().length === 0);
    const pt = await orbit.evaluate(el => new DOMPoint(0, el.ry.baseVal.value).matrixTransform(el.getScreenCTM()).toJSON());
    if (width < 500) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y);
    await page.getByRole('img', {name:/Focused on Mars/}).waitFor();
    await page.goBack();
    await atlas.getByRole('link', {name:'4 Mars',exact:true}).waitFor();
    await activate(page.getByRole('button', {name:'3D archive'}));
    const east = page.getByRole('button', {name:'Rotate east 30 degrees'});
    await activate(east);
    assert.match(await page.getByRole('button', {name:'Reset globe rotation'}).innerText(), /30°/);
    await page.getByRole('img', {name:/Historical Sun globe/}).press('Home');
    assert.match(await page.getByRole('button', {name:'Reset globe rotation'}).innerText(), /0°/);
    await atlas.getByRole('link', { name: '4 Mars', exact: true }).press('Enter');
    assert.match(page.url(), /view=orbits.*planet=mars.*date=2026-12-01/);
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const box = await play.boundingBox();
    assert(box && (width!==390 || box.y + box.height <= height), `${width}px: Mars Play below the fold`);
    await play.press('Enter');
    await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await activate(page.getByText('Display settings', {exact:true}));
    await activate(page.getByRole('button', {name:'System overview'}));
    await page.getByRole('img', {name:/System overview/}).waitFor();
    await activate(page.getByRole('button', {name:'Saturn', exact:true}));
    await page.getByRole('img', {name:/Focused on Saturn/}).waitFor();
    assert.match(page.url(), /planet=saturn/);
    await page.reload();
    await page.getByRole('img', {name:/Focused on Saturn/}).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.getByText('Static arrival sequence').waitFor();
    assert(await page.getByRole('button',{name:'Play',exact:true}).isDisabled());
    await activate(page.getByRole('button',{name:'Year-end',exact:true}));
    assert.equal(await page.locator('input[type=date]').inputValue(),'2026-12-31');
    await page.locator('nav').getByRole('link', { name: 'Observatory', exact: true }).press('Enter');
    await atlas.getByRole('link', { name: '4 Mars', exact: true }).waitFor();
    await checkBearings([['Mars', 128]]); // Independent DE405 reference for the changed date.
    await page.goto(`${origin}/?view=orbits&planet=mars&date=2026-12-31`);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await play.waitFor();
    const settings = page.locator('summary').filter({hasText:'Display settings'});
    const canvas = page.locator('.space-viewport canvas[data-camera=idle]');
    const marker = page.locator('.planet-label[data-selected=true]');
    for (const expanded of [true, false]) {
      await activate(settings);
      assert.equal(await settings.evaluate(el => el.parentElement.open), expanded);
      if (expanded) {
        const controls = await page.locator('nav a,.orb-view summary,.orb-view button,.orb-view select,.orb-view input[type=date],.orb-display-options label').evaluateAll(ns =>
          ns.map(el => ({name: el.textContent || el.type, w: el.offsetWidth, h: el.offsetHeight})));
        controls.forEach(c => assert(c.w >= 44 && c.h >= 44, JSON.stringify(c)));
      }
      await page.locator('.space-surface').scrollIntoViewIfNeeded();
      await canvas.waitFor();
      const {x, y, w, h, hit} = await canvas.evaluate(el => {
        const r = el.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
        return {x, y, w: r.width, h: r.height, hit: document.elementFromPoint(x,y)?.tagName};
      });
      assert.equal(hit, 'CANVAS', `${width}×${height} expanded=${expanded}: center intercepted by ${hit}`);
      assert(w >= 280 && h >= 200);
      const before = await marker.evaluate(el => el.style.transform);
      if (width < 500) {
        for (const [type, dx] of [['touchStart',0], ['touchMove',25], ['touchMove',50], ['touchEnd',0]])
          await ax.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x:x+dx, y}]});
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x+50, y, {steps:4});
        await page.mouse.up();
      }
      await page.waitForFunction(previous => document.querySelector('.planet-label[data-selected=true]').style.transform !== previous, before);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      console.log(`${width}×${height} settings ${expanded ? 'expanded' : 'dismissed'}: ${w}×${h} stage, ${hit} center (${x}, ${y}), projected planet moved.`);
    }
    assert.deepEqual(errors, []);
    console.log(`${width}×${height}: eight Horizons bearings exposed in AX, dated Mars bearing 114° → 128°, nav “${navName}”, keyboard Play and no overflow or errors.`);
    await context.close();
  }
} finally {
  await browser.close();
}
