// Use a 1920x1080 clip, e.g. a 170 MB H.264 file.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(15000);
  p.on("pageerror", console.error);
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const start = Date.now();
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  const video = p.locator(".veStage video");
  await video.waitFor();
  await p.waitForFunction(
    () => document.querySelector(".veStage video")?.readyState >= 2,
  );
  console.log("open ms", Date.now() - start);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.locator('.veControls input[aria-label="การรับแสง"]').fill("0.5");
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width === 1280,
  );
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width === 1920,
  );
  assert.equal(await p.locator(".veHD").getAttribute("aria-pressed"), "false");
  await video.evaluate((v) => (v.currentTime = 4));
  await p.waitForFunction(
    () => !document.querySelector(".veStage video").seeking,
  );
  await tap("พรีวิว HD");
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width === 1920,
  );
  assert.equal(await video.evaluate((v) => v.currentTime), 4);
  await p.locator(".vePlay button").first().tap();
  await p.waitForFunction(() => {
    const w = document.querySelector(".veStage > canvas").width;
    return w >= 1280 && w <= 1600;
  });
  await p.waitForTimeout(900);
  await video.evaluate((v) => v.pause());
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width === 1920,
  );
  await p.locator(".vePlay button").first().tap();
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width <= 1600,
  );
  assert.ok(await video.evaluate((v) => v.currentTime > 4.3));
  await tap("พรีวิว HD");
  await p.waitForFunction(() => {
    const { width, height } = document.querySelector(".veStage > canvas");
    return width <= 1280 && height >= 480;
  });
  assert.ok(await video.evaluate((v) => !v.paused && v.currentTime > 4.3));
  await video.evaluate((v) => v.pause());
  await p.waitForFunction(
    () => document.querySelector(".veStage > canvas").width === 1920,
  );
  await tap("ส่งออกวิดีโอ");
  await tap("ส่งออกเป็น");
  assert.equal(await p.getByLabel("ความละเอียดวิดีโอ").inputValue(), "1080");
  assert.equal(
    await p.getByLabel("เฟรมเรต", { exact: true }).inputValue(),
    "0",
  );
  console.log("HD ok");
} finally {
  await browser.close();
}
