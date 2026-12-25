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
  const edited = async (name) =>
    p
      .getByRole("button", { name, exact: true })
      .first()
      .getAttribute("data-edited");
  await p.locator("main[data-editing]").waitFor();
  await tap("แสง");
  await p.getByRole("slider", { name: "การรับแสง" }).press("End");
  assert.equal(await edited("แสง"), "true");
  assert.equal(await edited("ปรับแต่ง"), "true");
  assert.equal(await p.getByText("อัตโนมัติ", { exact: true }).count(), 0);
  await tap("ประวัติการแก้ไข");
  await tap("รีเซ็ต");
  await p.locator("dialog").getByRole("button", { name: "ยกเลิก" }).click();
  assert.equal(await edited("แสง"), "true");
  await tap("ประวัติการแก้ไข");
  await tap("รีเซ็ต");
  await p.locator("dialog").getByRole("button", { name: "ยืนยัน" }).click();
  assert.equal(await edited("แสง"), "false");
  await tap("ครอป");
  await tap("อิสระ");
  assert.equal(await p.getByLabel("ล็อกสัดส่วน").getAttribute("aria-pressed"), "false");
  await p.waitForTimeout(350);
  const free = p.locator(".cropFrame");
  const rect = await free.boundingBox();
  const edge = rect.x + rect.width, mid = rect.y + rect.height / 2;
  await send("touchStart", [edge,mid]);
  await send("touchMove", [edge-65,mid]);
  await send("touchEnd");
  await p.waitForTimeout(400);
  const resized = await free.boundingBox();
  assert.ok(resized.width/resized.height < rect.width/rect.height - .15);
  assert.equal(await p.getByLabel("อิสระ").getAttribute("aria-pressed"), "true");
  await tap("อัตราส่วน");
  await tap("16 × 9");
  await tap("สลับแนวตั้งและแนวนอน");
  await tap("อัตราส่วน");
  await tap("4 × 5");
  await tap("Instagram");
  await p.waitForTimeout(300);
  const pop = await p.locator(".cropMenu > div").boundingBox(),
    ig = await p.locator("[aria-label=Instagram]").boundingBox();
  await p.screenshot({ path: "/tmp/bn-menu.png" });
  assert.ok(Math.abs(pop.y + pop.height - ig.y + 10) < 2);
  await p.getByText("ภาพเหมือน").tap();
  await p.waitForTimeout(400);
  const frame = p.locator(".cropFrame");
  const box = await frame.boundingBox();
  assert.ok(Math.abs(box.width / box.height - 0.8) < 0.003);
  const y = box.y + box.height / 2;
  const size = async () => (await canvas.boundingBox()).width;
  const orig = await size();
  await send("touchStart", [140, y], [250, y]);
  await send("touchMove", [100, y - 15], [290, y + 15]);
  await send("touchEnd");
  assert.ok((await size()) > orig * 1.5);
  assert.ok(Math.abs((await frame.boundingBox()).width - box.width) < 1);
  await tap("ใช้การครอป");
  await p.waitForTimeout(350);
  await tap("ครอป");
  await p.waitForTimeout(400);
  assert.ok((await size()) > orig * 1.5);
  await p.screenshot({ path: "/tmp/reopen.png" });
  const fixed = await frame.boundingBox();
  const behind = await canvas.boundingBox();
  const mx = fixed.x + fixed.width / 2,
    my = fixed.y + fixed.height / 2;
  await send("touchStart", [mx, my]);
  await send("touchMove", [mx + 20, my]);
  await send("touchEnd");
  await p.waitForTimeout(350);
  assert.deepEqual(await frame.boundingBox(), fixed);
  assert.ok(Math.abs((await canvas.boundingBox()).x - behind.x - 20) < 1);
  assert.equal(await p.getByLabel("ตัวเลือกการครอป").count(), 0);
  await tap("พลิกแนวนอน");
  assert.equal(await p.getByLabel("รีเซ็ตรูปร่าง").count(),0);
  const sourceSize = () => canvas.evaluate(c => [c.width,c.height]);
  const initial = await sourceSize();
  await tap("หมุนซ้าย");
  await canvas.evaluate(c => Promise.all(c.getAnimations().map(a => a.finished)));
  assert.deepEqual(await sourceSize(),initial);
  assert.match(await canvas.evaluate(c => c.style.transform), /rotate\(270deg\)/);
  await tap("หมุนขวา");
  await canvas.evaluate(c => Promise.all(c.getAnimations().map(a => a.finished)));
  await tap("ต้นฉบับ");
  await canvas.evaluate(c => Promise.all(c.getAnimations().map(a => a.finished)));
  const start = await frame.boundingBox();
  const photo = await canvas.boundingBox();
  const drag = async (x, y, u, v) => {
    await send("touchStart", [x, y]);
    await send("touchMove", [u, v]);
    await send("touchEnd");
    await p.waitForTimeout(120);
  };
  await send("touchStart", [start.x + start.width, start.y + start.height]);
  await send("touchMove", [
    start.x + start.width - 92,
    start.y + start.height - 60,
  ]);
  await p.waitForTimeout(80);
  const smaller = await frame.boundingBox();
  assert.ok(
    smaller.width < start.width - 80 && Math.abs(smaller.x - start.x) < 1,
  );
  assert.deepEqual(await canvas.boundingBox(), photo);
  await send("touchEnd");
  await p.waitForTimeout(360);
  const fitted = await frame.boundingBox(),
    enlarged = await canvas.boundingBox();
  assert.ok(enlarged.width > photo.width * 1.25);
  assert.ok(Math.abs(fitted.width - start.width) < 1);
  assert.ok(
    Math.abs(fitted.width / enlarged.width - smaller.width / photo.width) <
      0.005,
  );
  await drag(fitted.x + 120, fitted.y + 70, fitted.x + 78, fitted.y + 93);
  assert.ok(Math.abs((await frame.boundingBox()).x - fitted.x) < 1);
  assert.ok(Math.abs((await canvas.boundingBox()).x - enlarged.x + 42) < 1);
  await tap("ต้นฉบับ");
  await p.locator(".dialArc input").press("End");
  await p.waitForTimeout(200);
  const tilted = await frame.boundingBox();
  await drag(tilted.x + tilted.width, tilted.y + tilted.height, 385, 620);
  await p.waitForTimeout(320);
  await p.screenshot({ path: "/tmp/bn-tilt.png" });
  const final = await frame.boundingBox();
  const finalPhoto = await canvas.boundingBox(),
    centerX = finalPhoto.x + finalPhoto.width / 2,
    centerY = finalPhoto.y + finalPhoto.height / 2;
  const factor = (finalPhoto.width * Math.SQRT2) / (photo.width + photo.height);
  for (const x of [final.x, final.x + final.width])
    for (const y of [final.y, final.y + final.height]) {
      const u = x - centerX,
        v = y - centerY;
      assert.ok(
        Math.abs(u + v) / Math.SQRT2 <= (factor * photo.width) / 2 + 0.1,
      );
      assert.ok(
        Math.abs(v - u) / Math.SQRT2 <= (factor * photo.height) / 2 + 0.1,
      );
    }
  await tap("ต้นฉบับ");
  await tap("รูปร่าง");
  const tilt = p.getByRole("slider", { name: "แนวตั้ง", exact: true });
  const pixels = () => canvas.evaluate((c) => c.toDataURL().length);
  await p.waitForTimeout(400);
  const initialPixels = await pixels();
  const row = p.locator(".cropBody .slider").first();
  const track = await row.locator(".rangeTrack").boundingBox();
  const label = await row.locator("span").boundingBox();
  assert.ok(track.height >= 28 && track.y >= label.y + label.height + 4);
  await p.screenshot({ path: "/tmp/bnshape-ui.png" });
  const midX = track.x + track.width / 2,
    midY = track.y + track.height / 2;
  await drag(midX, midY, midX + 75, midY);
  assert.ok(Number(await row.locator("input").inputValue()) > 30);
  assert.notEqual(await pixels(), initialPixels);
  await tap("อัตโนมัติ");
  await p.waitForTimeout(400);
  const corrected = await pixels();
  await tap("อัตโนมัติ");
  await p.waitForTimeout(400);
  assert.equal(await pixels(), corrected);
  await tilt.press("End");
  await p.waitForTimeout(400);
  assert.notEqual(await pixels(), initialPixels);
  await tap("ใช้การครอป");
  await tap("ครอป");
  await tap("รูปร่าง");
  assert.equal(await tilt.inputValue(), "100");
  await tap("ลักษณะ");
  await tap("ใช้การครอป");
  console.log("indicators and crop gestures OK");
} finally {
  await b.close();
}
