import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit")
  ? await webkit.launch()
  : await chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    });
try {
  let p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(6000);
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
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(360);
    await p.screenshot({ path: "/tmp/bnc-" + name + ".png" });
  };
  await p.locator("main[data-editing]").waitFor();
  await tap("สี");
  await snap("color");
  assert.equal(await p.getByText("สมดุลแสงสีขาว").count(), 0);
  assert.equal(await p.locator(".wb").count(), 0);
  await tap("การเกลี่ย");
  await snap("grade");
  assert.equal(await p.locator(".zoneLabel").innerText(),"เงา");
  const wheel = p.locator(".wheel");
  const r = await wheel.boundingBox();
  await p.mouse.move(r.x + r.width * 0.45, r.y + r.height * 0.33);
  await p.mouse.down();
  await p.mouse.move(r.x + r.width * 0.22, r.y + r.height * 0.18);
  await snap("active");
  assert.ok(["none",undefined].includes(await p.locator("aside").evaluate(e=>getComputedStyle(e).backdropFilter)));
  assert.ok(await p.locator(".gradeBadge").isVisible());
  assert.ok(await p.locator("header").isHidden());
  assert.deepEqual(await wheel.boundingBox(), r);
  await p.mouse.up();
  await tap("เสร็จสิ้น");
  await snap("returned");
  assert.ok(await p.locator("main[data-editing][data-secondary] .tabs .selected").isVisible());
  await tap("การเกลี่ย");
  const marker = () =>
    wheel.locator(":scope > i").evaluate((el) => el.style.left);
  const saved = await marker();
  assert.notEqual(saved, "50%");
  await wheel.dblclick({ position: { x: 65, y: 65 } });
  assert.equal(await marker(), "50%");
  await tap("ยกเลิก");
  await tap("การเกลี่ย");
  assert.equal(await marker(), saved);
  await wheel.tap({ position: { x: 60, y: 70 } });
  await wheel.tap({ position: { x: 60, y: 70 } });
  assert.equal(await marker(), "50%");
  await tap("เสร็จสิ้น");
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.locator(".split").waitFor();
  await tap("เพิ่มเติม");
  assert.equal(await p.locator(".morePanel").getByText("รีเฟรช").count(), 0);
  await p.keyboard.press("Escape");
  await tap("มิกซ์สี");
  await p.locator(".swatch").nth(5).tap();
  await snap("mix");
  await p.waitForTimeout(1050);
  await snap("normal");
  await tap("เสร็จสิ้น");
  await tap("รีทัช");
  await snap("retouch");
  assert.equal(
    await p.locator("aside").evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  console.log("color OK");
} finally {
  await b.close();
}
