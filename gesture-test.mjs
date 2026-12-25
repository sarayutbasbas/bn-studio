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
  await tap("มาสก์");
  await tap("เลือกคน");
  await p.locator(".busy").waitFor({ state: "hidden", timeout: 40000 });
  const result = await p.locator(".toast,.maskFooter").allTextContents();
  console.log("person", result);
  assert.ok(result.join("").match(/เลือกคน|ตรวจไม่พบพื้นที่/));
  if (await p.locator(".maskRail").count()) await tap("เพิ่มมาสก์");
  for (const label of ["เกรเดียนท์แบบวงกลม", "เกรเดียนท์แบบตรง"]) {
    await tap(label);
    await p.waitForTimeout(400);
    let h = p.locator(".gradientHandles circle[fill='#4088ee']").last();
    const box = await h.boundingBox();
    const x = box.x + 7,
      y = box.y + 7;
    await send("touchStart", [x, y]);
    await send("touchMove", [x - 40, y - 20]);
    await send("touchEnd");
    await p.waitForTimeout(200);
    assert.ok(Math.abs((await h.boundingBox()).x - box.x + 40) < 2, label);
    await tap("เสร็จสิ้น");
    await tap("เพิ่มมาสก์");
  }
  await tap("ยกเลิกมาสก์");
  await p.locator("dialog").getByText("ยกเลิกการเปลี่ยนแปลง").tap();
  await tap("ครอป");
  await tap("Instagram");
  await p.getByText("ภาพเหมือน").tap();
  await tap("ใช้การครอป");
  await p.waitForTimeout(450);
  const c = await canvas.boundingBox(),
    y = c.y + c.height / 2;
  await send("touchStart", [150, y], [230, y]);
  await send("touchMove", [100, y], [280, y]);
  await send("touchEnd");
  await p.waitForTimeout(180);
  const zoomed = await canvas.boundingBox();
  assert.ok(zoomed.width > c.width * 1.5);
  await send("touchStart",[180,y]);
  await p.waitForTimeout(550);
  await send("touchEnd");
  await p.waitForTimeout(200);
  assert.deepEqual(await canvas.boundingBox(), zoomed);
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.waitForTimeout(200);
  const split = await p.locator(".split").boundingBox();
  assert.ok(Math.abs(split.width - zoomed.width) < 1);
  await tap("ปรับแต่ง");
  assert.equal(await p.locator(".split").count(), 0);
  await tap("แสง");
  await tap("พอดีจอ");
  const track=p.locator(".rangeTrack:visible").first();
  await track.tap({trial:true});
  const t = await track.boundingBox();
  const u = t.x + t.width / 2,
    v = t.y + t.height / 2;
  await send("touchStart", [u, v]);
  await send("touchMove", [u + 50, v + 12]);
  await send("touchEnd");
  assert.ok(
    +(await p.locator(".rangeTrack:visible input").first().inputValue()) > 0.5,
  );
  await tap("Beauty");
  await p.locator(".busy .peopleProgress button").tap();
  await p.waitForSelector(".busy .peopleProgress", { state: "hidden" });
  console.log("gestures OK");
} finally {
  await b.close();
}
