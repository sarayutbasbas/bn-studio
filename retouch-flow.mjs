import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const tap = (name) => btn(name).tap();
  await tap("รีทัช");
  for (const name of [
    "ส่งออก",
    "ดาวน์โหลด",
    "เพิ่มเติม",
    "ประวัติการแก้ไข",
    "เปรียบเทียบแบบเลื่อน",
  ])
    assert.ok(await btn(name).isVisible());
  assert.equal(await p.locator("nav:visible").count(),1);
  assert.equal(await p.locator(".retouchTabs .selected").innerText(), "แก้ไข");
  await p.waitForTimeout(600);
  const photo = p.locator(".viewport > canvas");
  const compare = async () => {
    await tap("เปรียบเทียบแบบเลื่อน");
    await p.waitForTimeout(300);
    const a = await photo.boundingBox();
    const b = await p.locator(".split canvas").boundingBox();
    for (const key of ["x", "y", "width", "height"])
      assert.ok(Math.abs(a[key] - b[key]) < 1, JSON.stringify({ a, b }));
    const divider = p.locator(".split .divider");
    const mid = await divider.boundingBox();
    assert.ok(Math.abs(mid.x - 195) < 2);
    await p.mouse.move(195, 340);
    await p.mouse.down();
    await p.mouse.move(90, 340, { steps: 5 });
    await p.mouse.up();
    assert.ok(Math.abs((await divider.boundingBox()).x - 90) < 2);
    await tap("เปรียบเทียบแบบเลื่อน");
    assert.equal(await p.locator(".split").count(), 0);
  };
  await compare();
  const cdp = await p.context().newCDPSession(p);
  const event = (type, ...pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  const box = await photo.boundingBox(),
    y = box.y + box.height / 2;
  console.log(box);
  await event("touchStart", [150, y], [240, y]);
  await event("touchMove", [95, y], [295, y]);
  await event("touchEnd");
  await p.waitForTimeout(200);
  assert.ok((await photo.boundingBox()).width > 2 * box.width);
  await tap("ประวัติการแก้ไข");
  assert.ok(await btn("ย้อนกลับ").isDisabled());
  await p.keyboard.press("Escape");
  await p.screenshot({ path: "/tmp/rtmenu.png" });
  await tap("ทำสำเนา");
  assert.equal(await p.locator(".retouchTabs .selected").innerText(), "ทำสำเนา");
  await event("touchStart", [135, y]);
  await p.waitForSelector(".brushLens");
  await event("touchMove", [155, y]);
  await event("touchEnd");
  const ring = p.locator(".sampleRing");
  await ring.waitFor();
  const left = (await ring.boundingBox()).x;
  await event("touchStart", [155, y]);
  await event("touchMove", [205, y]);
  await event("touchEnd");
  await p.waitForTimeout(150);
  assert.ok(Math.abs((await ring.boundingBox()).x - left - 50) < 2);
  await tap("ประวัติการแก้ไข");
  assert.ok(await btn("ย้อนกลับ").isDisabled());
  await p.keyboard.press("Escape");
  await event("touchStart", [270, y]);
  await event("touchMove", [300, y + 20]);
  await p.waitForSelector(".brushLens");
  await event("touchEnd");
  await p.waitForTimeout(250);
  await tap("ปรับรอย");
  await p.screenshot({ path: "/tmp/rtadjust.png" });
  await compare();

  await p.getByRole("slider", { name: "ขอบฟุ้ง" }).press("End");

  await p.getByRole("slider", { name: "ความเข้ม" }).press("Home");
  const restore=btn("เรียกคืน");
  assert.equal(await restore.innerText(),"");
  assert.equal(await restore.evaluate(el=>el.previousElementSibling.innerText),"ยกเลิก");
  await tap("เรียกคืน");
  await tap("เสร็จสิ้น");
  await btn("ปรับรอย").waitFor();
  assert.equal(await p.locator(".retouchControls .rangeTrack").count(),1);
  await tap("เสร็จสิ้น");
  await tap("ประวัติการแก้ไข");
  assert.ok(await btn("ย้อนกลับ").isEnabled());
  for (let i = 0; i < 4; i++) await tap("ย้อนกลับ");
  assert.ok(await btn("ย้อนกลับ").isDisabled());
  await p.keyboard.press("Escape");
  console.log("retouch OK");
  await tap("แก้ไข");
  await p.touchscreen.tap(140, 270);
  await p.touchscreen.tap(195, 320);
  await tap("ปรับรอย");
  await tap("เสร็จสิ้น");
  await tap("ส่งออก");
  const farRight = async (selector) => {
    const el = p.locator(selector);
    const box = await el.boundingBox();
    console.log(selector, box);
    assert.ok(box.width > 290);
    await el.tap({ position: { x: box.width - 6, y: box.height / 2 } });
  };
  await farRight(".sheet > .exportAction");
  await p.waitForSelector(".borderPreview");
  await tap("ปิด");
  await p.waitForSelector(".saveRow");
  const download = p.waitForEvent("download");
  await farRight(".saveRow .exportAction");
  assert.equal(await (await download).failure(), null);
  console.log("export rows OK");
} finally {
  await browser.close();
}
