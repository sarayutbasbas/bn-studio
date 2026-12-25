import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(8000);
  p.on("pageerror", console.error);
  await p.addInitScript(() => {
    const create = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const gain = create.call(this);
      window.previewGain = gain;
      return gain;
    };
  });
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.waitForFunction(
    () => document.querySelector(".veStage video")?.readyState >= 2,
  );
  const tap = (name) =>
    p
      .locator(".videoEdit")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  const video = p.locator(".veStage video");
  const slider = p.getByRole("slider", { name: "ระดับเสียง" });
  assert.deepEqual(
    (await p.locator(".veTabs button").allInnerTexts()).slice(6, 8),
    ["กันสั่น", "เสียง"],
  );
  const row = p.locator(".veTabs");
  const metrics = await row.evaluate((nav) => {
    const { right } = nav.getBoundingClientRect();
    const items = [...nav.children].map((b) => b.getBoundingClientRect());
    return {
      full: items.filter((b) => b.right <= right).length,
      peek: right - items[6].left,
      width: items.at(-1).width,
      icon: nav.querySelector("svg").getBoundingClientRect().width,
    };
  });
  console.log(metrics);
  assert.equal(metrics.full, 6);
  assert(metrics.peek > 0 && metrics.peek < metrics.width);
  assert.equal(metrics.icon, 22);
  await p.locator(".veTabs[data-right]:not([data-left])").waitFor();
  await row.evaluate((nav) => (nav.scrollLeft = nav.scrollWidth));
  await p.locator(".veTabs[data-left]:not([data-right])").waitFor();
  await tap("เสียง");
  const ink = () =>
    p.locator(".veWave").evaluate((c) => {
      const rgba = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      for (let i = 0; i < rgba.length; i += 4) sum += Math.max(0, rgba[i] - 20);
      return sum;
    });
  await p.locator(".veWave").waitFor();
  await p.waitForTimeout(200);
  const full = await ink();
  assert(full > 0);
  await slider.fill("7");
  await p.waitForTimeout(100);
  assert((await ink()) < full * 0.25);
  await p.waitForFunction(
    () => Math.abs(window.previewGain?.gain.value - 0.0049) < 0.00001,
  );
  await tap("เล่น");
  await p.waitForFunction(() => window.previewGain.context.state === "running");
  await slider.fill("50");
  await p.waitForFunction(
    () => Math.abs(window.previewGain.gain.value - 0.25) < 0.001,
  );
  await tap("หยุด");
  await tap("ปิดเสียง");
  assert(await video.evaluate((v) => v.muted));
  await p.waitForTimeout(100);
  assert.equal(await ink(), 0);
  await tap("เปิดเสียง");
  assert.equal(await slider.inputValue(), "50");
  await tap("กลับ");
  const tile = p.locator(".photoRow button").first();
  await tile.waitFor();
  const page = p.locator(".galleryTabs");
  const selected = page.locator('button[aria-pressed="true"]');
  const initial = await selected.innerText();
  await p.mouse.move(305, 320);
  await p.mouse.down();
  await p.mouse.move(50, 320, { steps: 8 });
  await p.mouse.up();
  if (!process.env.WK) {
    const cdp = await p.context().newCDPSession(p);
    for (const [type, x] of [
      ["touchStart", 305],
      ["touchMove", 210],
      ["touchMove", 55],
      ["touchEnd", 0],
    ]) {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x ? [{ x, y: 320 }] : [],
      });
    }
    await p.waitForTimeout(350);
  }
  assert.equal(await selected.innerText(), initial);
  await tile.tap();
  await tap("เสียง");
  assert.equal(await slider.inputValue(), "50");
  await slider.fill("0");
  assert(await video.evaluate((v) => v.muted));
  console.log("volume controls and persistence OK");
} finally {
  await browser.close();
}
