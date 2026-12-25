import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(12000);
  p.on("console", (m) => console.log(m.text().slice(0, 150)));
  p.on("pageerror", console.error);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  const canvas = p.locator(".viewport > canvas");

  async function checkBrush(label) {
    await p.waitForTimeout(400);
    const track = p
      .locator(".rangeTrack")
      .filter({ has: p.getByRole("slider", { name: label, exact: true }) });
    await track.scrollIntoViewIfNeeded();
    const box = await track.boundingBox();
    const y = box.y + box.height / 2;
    const photo = await canvas.boundingBox();
    await send("touchStart", [120, y]);
    const ring = p.locator(".sizePreview");
    await ring.waitFor();
    const initial = await ring.boundingBox();
    await send("touchMove", [160, y]);
    await p.waitForTimeout(200);
    const r = await ring.boundingBox();
    assert.ok(r.width > initial.width);
    assert.ok(
      Math.abs(r.x + r.width / 2 - 195) < 1 &&
        Math.abs(r.y + r.height / 2 - (label === "ขนาด" ? 332 : 422)) < 1,
    );
    assert.deepEqual(await canvas.boundingBox(), photo);
    assert.equal(await p.locator(".brushRing:visible").count(), 1);
    await send("touchEnd");
    await ring.waitFor({ state: "hidden" });
  }
  await tap("รีทัช");
  await tap("ทำสำเนา");
  await p.touchscreen.tap(185, 390);
  await p.touchscreen.tap(200, 400);
  await send("touchStart", [130, 290], [250, 290]);
  await send("touchMove", [40, 200], [340, 200]);
  await send("touchEnd");
  await p.waitForTimeout(400);
  assert.ok((await canvas.boundingBox()).width > 780);
  const old = await p.locator(".brushRing").first().boundingBox();
  const track = await p.locator(".retouchControls .rangeTrack").boundingBox();
  await send("touchStart",[140,track.y+14]);
  await p.locator("#rt-edge-0").waitFor({state:"attached"});
  assert.equal(await p.locator(".sizePreview").count(),0);
  await send("touchEnd");
  const restored = await p.locator(".brushRing").first().boundingBox();
  assert.ok(
    Math.abs(old.y + old.height / 2 - restored.y - restored.height / 2) < 1,
  );
  await tap("เสร็จสิ้น");
  await tap("มาสก์");
  await tap("สร้างมาสก์");
  await checkBrush("ขนาดแปรง");
  console.log("centered brush previews OK");
} finally {
  await b.close();
}
