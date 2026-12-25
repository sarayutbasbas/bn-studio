import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit")? await webkit.launch() : await chromium.launch({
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
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  const back = () => tap("เสร็จสิ้น");
  await p.waitForTimeout(750);
  assert.equal(await p.locator(".beautyTabs button").first().innerText(),"ปรับรูปอิสระ");
  await tap("ปรับรูปอิสระ");
  const pixels=async()=>{
    await p.waitForTimeout(480);
    return p.locator(".viewport > canvas").evaluate(c=>c.toDataURL().length);
  };
  const base=await pixels();
  const b1=await p.locator(".viewport > canvas").boundingBox();
  console.log("canvas",b1);
  await p.mouse.move(176,287);
  await p.mouse.down();
  await p.mouse.move(199,295,{steps:8});
  await p.mouse.up();
  const moved=await pixels();
  assert.notEqual(moved,base);
  await tap("ย่อ");
  await p.touchscreen.tap(200,285);
  const shrink=await pixels();
  assert.notEqual(shrink,moved);
  await tap("ขยาย");
  await p.touchscreen.tap(170,283);
  assert.notEqual(await pixels(),shrink);
  await tap("ย้อนรอยล่าสุด");
  assert.equal(await pixels(),shrink);
  await tap("รีเซ็ตการปรับรูปทรง");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await pixels(),base);
  await p.touchscreen.tap(182,286);
  await p.locator("aside > .brushHeader").getByText("เสร็จสิ้น").tap();
  await tap("ส่งออก");
  const dl=p.waitForEvent("download");
  await p.getByText("บันทึกลงในอุปกรณ์",{exact:false}).first().tap();
  assert.equal(await (await dl).failure(),null);
  console.log("Push, shrink, expand, undo, reset and export OK");
}finally{await b.close()}
