import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
const server = process.env.PREVIEW_URL
  ? null
  : await createServer({
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "error",
    });
await server?.listen();
const origin =
  process.env.PREVIEW_URL ||
  `http://127.0.0.1:${server.httpServer.address().port}`;
assert(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const dir = "../docs/screenshots";
const capture = process.env.CAPTURE === "1";
try {
  for (const [width, height, prefix] of [
    [1440, 900, "desktop"],
    [390, 844, "mobile"],
    [320, 740, "mobile-320"],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    await page.clock.setFixedTime(new Date("2026-12-03T12:00:00Z"));
    for (const [view, query, file] of [
      ["live", "", "observatory"],
      ["archive", "?band=archive", "archive"],
      ["orbits", "?view=orbits&planet=mars&date=2026-12-31", "mars-orbits"],
      ["forecast", "?view=forecast", "forecast"],
      ["science", "?view=science", "model-card"],
    ]) {
      await page.goto(origin + "/" + query);
      await page.locator("main h1:not(.empty-state h1)").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page
          .getByRole("navigation")
          .innerText()
          .then((t) => t.replace(/\s+/g, " ").trim()),
        "Observatory Forecast Solar System Science",
      );
      if (width === 320 && (view === "archive" || view === "live")) {
        const boxes = await page.locator(".live-band-controls button").evaluateAll(buttons =>
          buttons.map(button => {
            const range = document.createRange();
            range.selectNodeContents(button.querySelector("span") || button);
            const label = range.getBoundingClientRect(), target = button.getBoundingClientRect();
            return { label: label.toJSON(), target: target.toJSON() };
          }));
        for (const { label, target } of boxes) {
          assert(target.width >= 44 && target.height >= 44);
          assert(label.left >= target.left && label.right <= target.right, JSON.stringify({label, target}));
        }
        console.log("320px Chromosphere label and target", boxes[2]);
      }
      if (view === "live") {
        await page.locator(".live-disk-stage img").evaluate((i) => i.decode());
        assert(!page.url().includes("?"));
        if (width >= 390) {
          const b = await page.locator(".live-meter-key").boundingBox();
          assert(b.y + b.height <= height, JSON.stringify(b));
        }
      }
      if (view === "live") {
        for (const selector of [
          ".live-disk-stage img",
          ".live-status h2",
          ".live-meter-key",
          ".impact-note",
        ]) {
          const box = await page.locator(selector).boundingBox();
          console.log(width, selector, box);
          if (width === 1440) assert(box.y + box.height <= height);
        }
      }
      if (view === "orbits" || view === "archive") {
        const c = page.locator(
          view === "archive"
            ? "canvas[data-texture=loaded][data-frame]"
            : "canvas[data-frame]",
        );
        await c.waitFor();
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        const proof = await c.evaluate((el) => ({
          frame: el.dataset.frame,
          webgl: !!el.getContext("webgl2"),
          w: el.width,
          h: el.height,
        }));
        assert(proof.webgl);
        await page.waitForTimeout(250);
        assert.equal(await c.getAttribute("data-frame"), proof.frame);
        console.log(width, view, proof);
      }
      if (view === "orbits") {
        for (const s of ["0.36×", "8m 11s", "13m 41s", "5m 31s"])
          assert((await page.locator("main").innerText()).includes(s));
        const play = page.getByRole("button", { name: "Play", exact: true });
        const box = await play.boundingBox();
        console.log(width, "Play", box);
        assert(
          box.width >= 44 && box.height >= 44 && box.y >= 0 && box.y + box.height <= height,
        );
      }
      if (view === "forecast") {
        for (let j = 1; j <= 6; j++) {
          await page
            .getByRole("button", { name: `Case ${String(j).padStart(2, "0")}` })
            .click();
          await page.getByRole("button", { name: "Reveal outcome" }).click();
          await page.locator(".fc-reveal [role=status] h3").waitFor();
        }
        await page.goto(origin + "/" + query);
        await page.locator(".fc-tally").waitFor();
        const outcomes = page.locator("summary").filter({hasText:"outcomes and retrospective backfill"});
        await outcomes.click();
        await page.locator(".fc-summary").first().waitFor();
        await outcomes.click();
        await page.evaluate(() => scrollTo(0,0));
      }
      if (view === "science") {
        const methods = page.locator("summary").filter({hasText:"Technical Details · methods"});
        await methods.click();
        for (const s of ["0.499", "0.840", "+40.1%", "95.7%"])
          assert((await page.locator("main").innerText()).includes(s), `Missing science evidence: ${s}`);
        await methods.click();
        await page.evaluate(() => scrollTo(0,0));
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      if (capture || (process.env.CAPTURE === "320" && width === 320 && ["live", "archive", "orbits"].includes(view))) {
        await mkdir(dir, { recursive: true });
        await page.screenshot({
          path: `${dir}/${width === 320 && view === "live" ? "mobile-observatory-320" : width === 390 && view === "archive" ? "mobile-archive-globe" : prefix + "-" + file}.png`,
        });
      }
      if(view==="orbits" && width===390){
        const viewport=page.locator(".space-viewport"), marker=page.locator('.planet-label').filter({hasText:'Mars'});
        const initial=await marker.getAttribute("style");await viewport.press("+");await page.waitForFunction(before=>Array.from(document.querySelectorAll('.planet-label')).find(n=>n.textContent==='Mars').getAttribute('style')!==before,initial);
        await viewport.press("Home");
        await page.locator('.orb-playback select').selectOption('2');await page.getByRole('button',{name:'Play',exact:true}).tap();
        await page.locator('.planet-label[data-hit=true]').filter({hasText:'Earth'}).waitFor();
        assert.equal(await marker.getAttribute("data-hit"),"false");await page.getByRole('button',{name:'Pause',exact:true}).tap();
        const paused=await page.locator('.orb-clock').innerText();await page.waitForTimeout(100);assert.equal(await page.locator('.orb-clock').innerText(),paused);
        await page.getByRole('button',{name:'Resume',exact:true}).tap();await page.locator('.planet-label[data-hit=true]').filter({hasText:'Mars'}).waitFor();
        await page.getByRole('button',{name:'Reset',exact:true}).tap();await page.getByText('Compressed time · 0m 0s elapsed',{exact:true}).waitFor();
        const box=await viewport.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,400);await page.waitForFunction(()=>scrollY>40);
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  for (const mode of ["static", "no-webgl", "loss", "motion-change"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: mode === "static" ? "reduce" : "no-preference",
    });
    if (mode === "no-webgl")
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (k, ...args) {
          return k === "webgl2" ? null : get.call(this, k, ...args);
        };
      });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
    for (const archive of [true, false]) {
      const query = archive ? "?band=archive" : "?view=orbits&planet=mars&date=2026-12-31";
      const surface = page.locator(archive ? ".live-globe" : ".orb-map");
      const fallback = surface.locator(archive ? ".flat-map" : "svg.ephemeris");
      const canvas = surface.locator("canvas[data-frame]");
      const east = page.getByRole("button", {name:"Rotate east 30 degrees"});
      const grid = page.getByRole("button", {name:"Grid", exact:true});
      const speed = page.locator(".orb-playback select");
      await page.goto(origin + "/" + query);
      const liveChange = mode === "loss" || mode === "motion-change";
      if (liveChange) await canvas.waitFor();
      if (archive) {
        await east.click();
        await grid.click();
      } else {
        await speed.selectOption("2");
      }
      // Sample every paint opportunity from the browser's loss notification through teardown,
      // or through the live preference change and warm-up. loseContext() invalidates the
      // JS context before the notification; that alone does not describe a composited frame.
      if (liveChange) await surface.evaluate((el, loss) => {
        window.blankFrames = window.sampledFrames = 0;
        function sample() {
          if (!el.isConnected) return;
          window.sampledFrames++;
          const visible = node => node?.checkVisibility({visibilityProperty:true}) && node.getBoundingClientRect().height > 0;
          const c = el.querySelector("canvas[data-frame]");
          const staticArt = el.querySelector(".flat-map, svg.ephemeris .ephemeris-body circle");
          if (!(visible(c) && !c.getContext("webgl2").isContextLost()) && !visible(staticArt)) window.blankFrames++;
          requestAnimationFrame(sample);
        }
        if (loss) el.addEventListener("webglcontextlost", () => requestAnimationFrame(sample), {capture:true, once:true});
        else sample();
      }, mode === "loss");
      if (mode === "loss")
        await page
          .locator("canvas[data-frame]")
          .evaluate((c) =>
            c
              .getContext("webgl2")
              .getExtension("WEBGL_lose_context")
              .loseContext(),
          );
      if (mode === "motion-change") await page.emulateMedia({reducedMotion:"reduce"});
      await fallback.waitFor();
      if (archive) {
        assert.match(await fallback.innerText(), /offset 30°/);
        assert.match(await fallback.evaluate(n => getComputedStyle(n).backgroundImage), /svs-3851\.webp/);
        assert.equal(await grid.getAttribute("aria-pressed"), "true");
        await east.click();
        assert.match(await fallback.innerText(), /offset 60°/);
      } else {
        assert.equal(await fallback.locator(".ephemeris-body").count(), 8);
        assert.match(await fallback.getAttribute("aria-label"), /Focused on Mars/);
        assert.equal(await speed.inputValue(), "2");
        assert.match(await page.locator(".orb-pulse").innerText(), /13m 41s/);
        assert.equal(await page.locator("input[type=date]").inputValue(), "2026-12-31");
        assert.equal(await page.getByRole("button", {name:"Play", exact:true}).isEnabled(), !["static","motion-change"].includes(mode));
        await page.getByText("Display settings",{exact:true}).click();
        await page.getByRole("button", {name:"System overview", exact:true}).click();
        assert.match(await fallback.getAttribute("aria-label"), /System overview/);
      }
      if (mode === "motion-change") {
        await page.emulateMedia({reducedMotion:"no-preference"});
        await canvas.waitFor();
        await fallback.waitFor({state:"hidden"});
        assert.equal(await surface.locator("canvas").count(), 1);
        if (archive) {
          assert.match(await page.getByRole("button", {name:"Reset globe rotation"}).innerText(), /60°/);
          assert.equal(await grid.getAttribute("aria-pressed"), "true");
        } else {
          assert.equal(await speed.inputValue(), "2");
          assert.equal(await surface.locator(".planet-label").count(), 8);
          assert(await page.getByRole("button", {name:"Focus Mars"}).isVisible());
        }
      }
      if (liveChange) {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert(await page.evaluate(() => window.sampledFrames >= 2));
        assert.equal(await page.evaluate(() => window.blankFrames), 0, `${mode} ${query}: blank frame`);
      }
      if (mode === "loss") {
        if (capture || process.env.CAPTURE === "320") {
          await page.evaluate(() => scrollTo(0, 0));
          await fallback.evaluate(el => Promise.all(el.getAnimations({subtree:true}).map(animation => animation.finished)));
          await page.screenshot({path:`${dir}/mobile-context-loss-${archive ? "archive" : "mars"}.png`});
        }
        // A lost context stays static until the user remounts the view. Never resurrect a disposed renderer.
        await page.getByRole("link", {name:"Forecast", exact:true}).click();
        await page.goBack();
        await canvas.waitFor();
        assert.equal(await surface.locator("canvas").count(), 1);
      }
      console.log(mode, query, "populated static art, preserved controls and readouts");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  if (server) {
    // A development root replays effect setup/cleanup under StrictMode.
    const page = await browser.newPage();
    await page.goto(origin + "/tests/strict-scene.html");
    const canvas = page.locator("canvas[data-frame]");
    await canvas.waitFor();
    const old = await canvas.evaluateHandle(el => el.getContext("webgl2"));
    await page.getByRole("button", {name:"Rotate east 30 degrees"}).click();
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.getByText("Static map · central meridian offset 30°").waitFor();
    assert(await old.evaluate(gl => gl.isContextLost()));
    await page.emulateMedia({reducedMotion:"no-preference"});
    await canvas.waitFor();
    assert.equal(await page.locator("canvas").count(), 1);
    await canvas.evaluate(el => el.parentNode.focus());
    await page.keyboard.press("ArrowRight");
    assert.match(await page.getByRole("button", {name:"Reset globe rotation"}).innerText(), /60°/);
    await old.dispose();
    await page.close();
    console.log("StrictMode: disposed old GL context, restored one interactive globe at retained longitude");
  }
  if (capture) {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
    });
    await page.goto(origin);
    await page.locator(".live-disk-stage img").evaluate((i) => i.decode());
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "public/og-preview.png" });
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
