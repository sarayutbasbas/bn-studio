import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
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
    await p.waitForTimeout(450);
    await p.screenshot({ path: "/tmp/bnfx-" + name + ".png" });
  };
  const pixel = async () => {
    await p.waitForTimeout(350);
    return p.locator(".viewport>canvas").evaluate((c) => c.toDataURL().length);
  };
  await tap("พื้นผิว");
  const dimensions = await p.locator(".surfaceRow button").evaluateAll(nodes =>
    nodes.map(el => [el.offsetWidth, el.offsetHeight]));
  assert.deepEqual(dimensions[0], dimensions[1]);
  const base = await pixel();
  await tap("ฝุ่น 1");
  await snap("dust");
  assert.notEqual(await pixel(), base);
  await tap("ไม่ใช้พื้นผิว");
  assert.equal(await pixel(), base);
  const categories = await p
    .locator(".surfaceCategories button")
    .allTextContents();
  assert.equal(categories.length, 16);
  for (const name of categories) {
    await tap(name);
    assert.equal(await p.locator(".surfaceStrip canvas").count(), 8);
    await tap(name + " 4");
    const value = await pixel();
    console.log(name, value);
    assert.notEqual(value, base);
  }
  await tap("แสงแฟลร์");
  await tap("แสงแฟลร์ 2");
  await snap("flare");
  assert.equal(await p.locator(".surfaceActions").count(), 0);
  const result = await pixel();
  await tap("เอฟเฟค");
  assert.equal(await pixel(), result);
  await p.getByRole("slider",{name:"ความชัดเจน"}).press("End");
  assert.notEqual(await pixel(),result);
  await tap("รีเซ็ตเอฟเฟค");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await pixel(),result);
  await tap("พื้นผิว");
  await tap("รีเซ็ตพื้นผิว");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await pixel(),base);
  await tap("แสงแฟลร์");
  await tap("แสงแฟลร์ 2");
  await tap("เสร็จสิ้น");
  assert.equal(await pixel(), result);
  await tap("ส่งออก");
  const dl = p.waitForEvent("download");
  await p.getByText("บันทึกลงในอุปกรณ์", { exact: false }).first().tap();
  await (await dl).saveAs("/tmp/bn-surface.jpg");
  console.log("surface export OK");
} finally {
  await b.close();
}
