import { chromium, webkit } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
const web = process.argv.includes("--webkit");
const b = await (web
  ? webkit.launch()
  : chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    }));
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 700 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(12000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p.waitForSelector(".forceUpdate");
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const version = () =>
    p.locator('[name="studio-build"]').getAttribute("content");
  const old = await version();
  const files = Array.from({ length: 96 }, (_, i) => ({
    name: i + ".png",
    mimeType: "image/png",
    buffer: fs.readFileSync("public/icon192.png"),
  }));
  await p.locator("input[type=file]").first().setInputFiles(files);
  await p.waitForSelector("[data-tile]");

  console.log("photos", await p.locator("[data-tile]").count(), old);
  if (!web) {
    const c = await p.context().newCDPSession(p);
    const touch = (type, x, y) =>
      c.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x ? [{ x, y }] : [],
      });
    const y=(await p.locator("[data-tile]").first().boundingBox()).y+20;
    await touch("touchStart", 30, y);
    await p.waitForTimeout(410);
    await touch("touchMove", 300, y);
    await p.waitForTimeout(80);
    const selected = () => p.locator("[data-tile][aria-pressed=true]").count();
    console.log("selected", await selected());
    assert.equal(await selected(), 5);
    await touch("touchMove", 300, 692);
    await p.waitForTimeout(420);
    await touch("touchEnd");
    await p.waitForTimeout(300);
    console.log(
      "range",
      await selected(),
      await p.locator(".galleryPage").evaluate((e) => e.scrollTop),
    );
    assert.ok((await selected()) > 60);
    await p.locator(".deletePhotos").tap();
    await p.waitForSelector("dialog");
    await p.keyboard.press("Escape");
    await p.locator('[aria-label="ยกเลิกการเลือก"]').tap();
  }
  if (process.argv.includes("--wait")) await p.waitForTimeout(35000);
  await p.locator(".forceUpdate").first().tap();
  await p.waitForSelector(".updateNotice", { timeout: 35000 });
  console.log(await p.locator(".updateNotice").innerText(), await version());
  assert.match(await p.locator(".updateNotice").innerText(), /ล่าสุด/);
  if (process.argv.includes("--wait")) assert.notEqual(old, await version());
  await p.waitForSelector("[data-tile]");
  if(await p.locator("[data-tile]").count()===12)await p.locator(".expandDay").first().tap();
  assert.equal(await p.locator("[data-tile]").count(), 96);
  await p.context().setOffline(true);
  await p.locator(".forceUpdate").first().tap();
  await p.getByText(/อัปเดตไม่สำเร็จ/).waitFor();
  console.log("offline ok");
} finally {
  await b.close();
}
