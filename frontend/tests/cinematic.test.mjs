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
          box.height >= 44 && (width !== 390 || box.y + box.height <= height),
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
        await page.locator(".fc-summary").first().waitFor();
      }
      if (view === "science")
        for (const s of ["0.499", "0.840", "+40.1%", "95.7%"])
          assert((await page.locator("main").innerText()).includes(s));
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      if (capture) {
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
  for (const mode of ["static", "no-webgl", "loss"]) {
    const page = await browser.newPage({
      reducedMotion: mode === "static" ? "reduce" : "no-preference",
    });
    if (mode === "no-webgl")
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (k, ...args) {
          return k === "webgl2" ? null : get.call(this, k, ...args);
        };
      });
    for (const query of ["?band=archive", "?view=orbits"]) {
      await page.goto(origin + "/" + query);
      if (mode === "loss")
        await page
          .locator("canvas[data-frame]")
          .evaluate((c) =>
            c
              .getContext("webgl2")
              .getExtension("WEBGL_lose_context")
              .loseContext(),
          );
      await page.locator("[data-static-scene]").waitFor();
    }
    await page.close();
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
