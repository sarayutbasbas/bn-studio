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
  await p.locator('.veControls input[aria-label="การรับแสง"]').fill("-0.5");
  await tap("เสียง");
  await p.getByRole("slider", { name: "ระดับเสียง" }).fill("50");
  const head = p.locator(".audioHead");
  assert(
    await head.evaluate(
      (h) =>
        h.scrollWidth <= h.clientWidth &&
        h.querySelector(".veMute").previousElementSibling.textContent ===
          "คลื่นเสียง",
    ),
  );
  await tap("คลื่นเสียง");
  await tap("คลื่นเสียง");
  const film = p.locator(".veFilm");
  const handle = p.locator(".veBounds button").first();
  await p.waitForTimeout(300);
  const before = await film.boundingBox();
  const box = await handle.boundingBox();
  await p.mouse.move(box.x + 12, box.y + 15);
  await p.mouse.down();
  await p.mouse.move(box.x + 52, box.y + 15, { steps: 6 });
  const during = await film.boundingBox();
  assert(Math.abs(before.y - during.y) < 1, JSON.stringify({ before, during }));
  await p.mouse.up();
  await tap("ยกเลิก");
  const strip = await film.boundingBox();
  const x = (f) => strip.x + strip.width * f,
    y = strip.y + 20;
  await p.mouse.move(x(0.1), y);
  await p.mouse.down();
  const samples = new Set();
  for (let i = 1; i <= 25; i++) {
    await p.mouse.move(x(0.1 + 0.03 * i), y);
    const color = await p
      .locator(".veStage > canvas")
      .first()
      .evaluate((el) => {
        const c = document.createElement("canvas");
        c.width = 8;
        c.height = 8;
        c.getContext("2d").drawImage(el, 0, 0, 8, 8);
        return c.toDataURL();
      });
    samples.add(color);
  }
  await p.mouse.up();
  await p.waitForFunction(() => {
    const v = document.querySelector(".veStage video");
    return !v.seeking && Math.abs(v.currentTime / v.duration - 0.85) < 0.015;
  });
  console.log(
    "scrub samples",
    samples.size,
    "stationary trim",
    before.y,
    during.y,
  );
  assert(samples.size >= 3);
} finally {
  await browser.close();
}
