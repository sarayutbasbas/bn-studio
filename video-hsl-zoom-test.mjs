import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.locator(".veFilm canvas").waitFor();
  const tap = (label) =>
    p.getByRole("button", { name: label, exact: true }).first().tap();
  if (process.env.AMBER) {
    await tap("โหนดสี");
    await tap("Amber & Teal");
    await p.locator('input[aria-label="สมดุลแสง"]').waitFor();
  }
  await tap("สี");
  await p.waitForTimeout(260);
  const colorHeight = (await p.locator(".veStage").boundingBox()).height;
  await tap("เลือกสี HSL");
  assert.equal((await p.locator(".veStage").boundingBox()).height, colorHeight);
  await p.locator(".hslTarget").waitFor();
  await p.waitForTimeout(300);
  const box = await p.locator(".veStage > canvas").first().boundingBox();
  const view = p.locator(".veStage > canvas").first();
  if (!process.env.WK) {
    const session = await p.context().newCDPSession(p);
    const pinch = (type, r) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: r
          ? [
              { x: 195 - r, y: 220, id: 1 },
              { x: 195 + r, y: 220, id: 2 },
            ]
          : [],
      });
    await pinch("touchStart", 24);
    await pinch("touchMove", 55);
    const percent = p.locator(".veZoomPercent");
    await percent.waitFor();
    assert.equal(await percent.innerText(), "229%");
    await pinch("touchEnd", 0);
  }
  const pose = await view.boundingBox();
  await p.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await p.locator(".hslTarget").waitFor({ state: "hidden" });
  assert.deepEqual(await view.boundingBox(), pose);
  const grips = p.locator(".hslSliders .thumbGrip");
  assert.equal(await grips.count(), 6);
  for (const i of [1, 0, 2, 3, 4, 5]) {
    const grip = grips.nth(i);
    await grip.scrollIntoViewIfNeeded();
    const r = await grip.boundingBox();
    await p.mouse.move(r.x + 7, r.y + 7);
    await p.mouse.down();
    await p.mouse.move(r.x + 52, r.y + 7, { steps: 6 });
    await p.locator(".rangeTrack[data-adjusting]").waitFor();
    assert.deepEqual(await view.boundingBox(), pose);
    await p.mouse.up();
    await p.waitForTimeout(90);
    assert.deepEqual(await view.boundingBox(), pose);
  }
  await p.waitForTimeout(800);
  assert.deepEqual(await view.boundingBox(), pose);
  console.log("HSL pick + all six sliders retained preview framing");
} finally {
  await b.close();
}
