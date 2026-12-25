import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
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
  await p.locator("main[data-beauty]").waitFor();
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  const back = () => tap("เสร็จสิ้น");
  await p.locator(".resetZoom").waitFor();
  await snap("categories");
  const previewZoom = () => p.locator(".viewport > canvas").evaluate(
    c => new DOMMatrix(getComputedStyle(c).transform).a,
  );
  const focused = await previewZoom();
  assert.ok(focused > 1, "Beauty should zoom to the detected face");
  const reset = p.locator(".resetZoom");
  const menu = await p.locator(".editorActions").boundingBox();
  const resetBox = await reset.boundingBox();
  assert.ok(resetBox.y >= menu.y + menu.height + 8);
  await tap("พอดีจอ");
  await tap("Beauty");
  await p.locator("main[data-idle]").waitFor();
  assert.equal(await previewZoom(), 1);
  await tap("ปรับแต่ง");
  await tap("Beauty");
  await p.waitForFunction(() => !!document.querySelector(".resetZoom"));
  assert.ok(await previewZoom() > 1);
  await tap("ปรับแต่ง");
  assert.equal(await previewZoom(), 1);
  await tap("Beauty");
  await tap("พอดีจอ");
  await tap("ใบหน้า");
  await tap("หน้าเรียว");
  assert.equal(await previewZoom(), 1, "Keep the manual zoom");
  const hash = async () => {
    await p.waitForTimeout(320);
    return p
      .locator(".viewport > canvas")
      .evaluate((c) => c.toDataURL().length);
  };
  const area = p.locator(".viewport > canvas");
  const gripBeauty = await p.locator("aside .thumbGrip").first().boundingBox();
  await p.waitForTimeout(400);
  const initial = await area.boundingBox();
  await p.mouse.move(gripBeauty.x + 10, gripBeauty.y + 10);
  await p.mouse.down();
  await p.waitForTimeout(400);
  assert.ok(await p.locator(".precisionHUD").isHidden());
  assert.deepEqual(await area.boundingBox(), initial);
  await p.mouse.up();
  let prev = await hash();
  for (const name of ["หน้าเรียว", "จมูกโด่ง", "แดงเชอร์รี"]) {
    if (name === "จมูกโด่ง") {
      await back();
      await tap("จมูก");
      await tap(name);
    }
    if (name === "แดงเชอร์รี") {
      await back();
      for (const [category, shade] of [
        ["ผม", 4],
        ["โทน", 5],
        ["ดวงตา", 1],
      ]) {
        await tap(category);
        if (category === "ดวงตา") await tap("สี");
        await tap(category + " สี " + shade);
        await snap(category);
        await back();
      }
      await tap("ริมฝีปาก");
      await tap("ความเข้มสีปาก");
      await tap(name);
    } else await p.getByRole("slider", { name }).press("End");
    const after = await hash();
    console.log(name, prev, after);
    assert.notEqual(after, prev);
    prev = after;
  }
  await tap("ไม่ใช้สี");
  const lip = p.getByRole("slider", { name: "ความเข้มสีปาก" });
  assert.equal(await lip.inputValue(), "0");
  await tap("เลือกสีปากเอง");
  await p.locator(".lipPicker input").first().press("Home");
  await tap("เลือกสีปากเอง");
  assert.equal(await lip.inputValue(), "50");
  await tap("ไม่ใช้สี");
  assert.equal(await lip.inputValue(), "0");
  await tap("พีช");
  await snap("lips");
  await tap("ส่งออก");
  const dl = p.waitForEvent("download");
  await p.getByText("บันทึกลงในอุปกรณ์", { exact: false }).first().tap();
  await (await dl).saveAs("/tmp/bnb-export.jpg");
  await p.getByRole("button",{name:"เสร็จสิ้น",exact:true}).last().tap();
  await tap("ปรับแต่ง");
  await tap("เบลอ");
  await snap("short");
  await tap("แสง");
  await snap("light");
  const grip = await p
    .locator("section.current .thumbGrip")
    .first()
    .boundingBox();
  await p.mouse.move(grip.x + 13, grip.y + 13);
  await p.mouse.down();
  await p.waitForTimeout(340);
  await p.mouse.move(grip.x - 30, grip.y + 13);
  await snap("slider");
  assert.ok(await p.locator(".precisionHUD").isHidden());
  await p.mouse.up();
  await tap("เสร็จสิ้น");
  await snap("done");
  assert.equal(await p.locator("nav button").count(), 6);
  await area.dblclick();
  await p.waitForTimeout(300);
  const photo = p.locator(".viewport > canvas");
  const before = await photo.boundingBox();
  await p.mouse.move(190, 230);
  await p.mouse.down();
  await p.mouse.move(250, 410, { steps: 8 });
  await p.mouse.up();
  assert.ok((await photo.boundingBox()).x > before.x);
  await tap("มาสก์");
  await tap("สร้างมาสก์");
  await p.waitForTimeout(450);
  await p.mouse.move(195, 190);
  await p.mouse.down();
  await snap("lens");
  assert.ok(await p.locator(".brushLens").isVisible());
  await p.mouse.up();
  console.log("Beauty and press OK");
} finally {
  await b.close();
}
