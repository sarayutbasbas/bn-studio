// Use a continuous clip at least 5 seconds long, 30 fps or higher.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(6000);
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
    const v = p.locator(".veStage video");
    await v.waitFor();
    await p.locator(".veFilm canvas").waitFor();
    await p.waitForFunction(
      () => document.querySelector(".veStage video").readyState >= 2,
    );
    const pos = await p.locator(".vePlay > button").boundingBox();
    await p.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2);
    for (const paused of [false, true]) {
      await p.mouse.down();
      assert.equal(await v.evaluate((v) => v.paused), paused);
      await p.mouse.up();
      assert.equal(await v.evaluate((v) => v.paused), paused);
    }
    for (const grade of [false, true]) {
      if (grade)
        await p.locator(".veControls input[type=range]").first().fill("1");
      await p.waitForTimeout(250);
      for (let i = 0; i < 3; i++) {
        const data = await v.evaluate(async (v) => {
          const button = document.querySelector(".vePlay button");
          const sleep = (n) => new Promise((r) => setTimeout(r, n));
          let times = [];
          function tick(t, f) {
            times.push([t, f.mediaTime]);
            cb = v.requestVideoFrameCallback(tick);
          }
          let cb = v.requestVideoFrameCallback(tick);
          const start = v.currentTime,
            t = performance.now();
          button.click();
          await sleep(500);
          button.click();
          const end = v.currentTime,
            elapsed = (performance.now() - t) / 1000;
          v.cancelVideoFrameCallback(cb);
          await sleep(180);
          return {
            maxLead: Math.max(
              ...times.map(([at, pts]) => pts - start - (at - t) / 1000),
            ),
            rate: v.playbackRate,
            advance: end - start,
            elapsed,
            drift: v.currentTime - end,
            frames: times.length,
            canvas: document.querySelector(".veStage canvas").width,
          };
        });
        console.log(engine.name(), grade, data);
        assert.equal(data.rate, 1);
        assert(Math.abs(data.drift) < 0.04);
        assert(data.advance > 0.1 && data.advance < data.elapsed + 0.06);
        assert(data.frames >= 2);
        assert(data.maxLead < 0.067);
      }
    }
  } finally {
    await b.close();
  }
}
