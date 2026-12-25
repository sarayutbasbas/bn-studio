import { webkit, chromium } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit")
  ? await webkit.launch()
  : await chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(12000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/bnb-" + name + ".png" });
  };
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bn-person.jpg",
  );
  await tap("Beauty");
  await p.locator(".beautyLoading").waitFor();
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();

  async function drag(name) {
    const track = p.locator("aside .rangeTrack").first();
    await track.scrollIntoViewIfNeeded();
    await snap(name);
    const box = await track.boundingBox(),
      photo = p.locator(".viewport > canvas"),
      before = await photo.boundingBox();
    await p.mouse.move(box.x + 40, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + 110, box.y + box.height / 2, { steps: 4 });
    await snap(name + "drag");
    assert.ok(await p.locator(".adjustPreview").isVisible());
    assert.deepEqual(await track.boundingBox(), box);
    assert.deepEqual(await photo.boundingBox(), before);
    assert.equal(
      await p.locator("header").evaluate((e) => getComputedStyle(e).opacity),
      "0",
    );
    assert.ok(await track.isVisible());
    assert.equal(await p.locator("aside .rangeTrack:visible").count(), 1);
    await p.mouse.up();
    await p.locator(".adjustPreview").waitFor({ state: "hidden" });
  }
  await drag("beauty");
  await tap("มาสก์");
  await tap("สร้างมาสก์");
  await tap("เสร็จสิ้น");
  await tap("แสง");
  await drag("mask");
  assert.ok(await p.locator(".maskFooter").isVisible());
  await tap("ยืนยันมาสก์");
  await tap("ครอป");
  await snap("crop");
  assert.equal(
    await p
      .locator(".cropEnd")
      .evaluate((e) => e.getBoundingClientRect().bottom),
    844,
  );
  console.log("overlay OK");
} finally {
  await b.close();
}
