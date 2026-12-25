import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.argv.includes("--webkit")
  ? webkit.launch()
  : chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    }));
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 400));
  });
  p.setDefaultTimeout(9000);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.locator("main[data-editing]").waitFor();
  await tap("สี");
  const headerStyle=()=>p.locator("aside > .title .finishSecondary:visible").evaluate(b=>{
    const bar=getComputedStyle(b.parentElement);
    return [bar.borderBottom,bar.padding,b.offsetWidth,b.offsetHeight];
  });
  const colorHeader=await headerStyle();
  assert.equal(await p.getByText("สมดุลแสงสีขาว").count(), 0);
  await tap("เบลอ");
  assert.deepEqual(await headerStyle(),colorHeader);
  await tap("เอฟเฟคเบลอ");
  assert.deepEqual(await headerStyle(),colorHeader);
  await tap("เบลอ");
  assert.deepEqual(await headerStyle(),colorHeader);
  const slider = p.getByRole("slider", { name: "ปริมาณความเบลอ" });
  const hash = async () => {
    await p.waitForTimeout(550);
    return p.locator(".viewport>canvas").evaluate((c) => c.toDataURL().length);
  };
  const start = await hash();
  assert.equal(await p.locator(".noBokeh").locator("..").getAttribute("aria-pressed"),"true");
  await tap("วงกลม");
  assert.equal(await slider.inputValue(),"20");
  await slider.press("End");
  await p.waitForSelector(".busy");
  await p.waitForSelector(".busy", { state: "hidden", timeout: 45000 });
  console.log((await p.locator("body").innerText()).slice(-350));
  await p.waitForTimeout(600);
  await p.screenshot({ path: "/tmp/bnl.png" });
  const blur = await hash();
  assert.notEqual(blur, start);

  const reset=async name=>{
    await tap("รีเซ็ต"+name);
    await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  };
  await tap("เอฟเฟคเบลอ");
  await tap("ซูม");
  const both=await hash();
  console.log({start,blur,both});
  assert.notEqual(both,blur);
  await reset("เอฟเฟคเบลอ");
  assert.equal(await hash(),blur);
  await tap("ซูม");
  await tap("เบลอ");
  assert.equal(await slider.inputValue(),"100");
  await reset("เบลอ");
  const zoom=await hash();
  console.log({zoom});
  assert.notEqual(zoom,start);
  assert.notEqual(both,zoom);
  await tap("วงกลม");
  await p.waitForSelector(".busy", { state:"hidden",timeout:45000 });
  await p.waitForTimeout(600);
  await p.locator(".secondaryTabs button[data-edited=true]").nth(1).waitFor({timeout:45000});
  assert.notEqual(await hash(),zoom);
  console.log("stacked blur and scoped reset OK");
  await tap("เสร็จสิ้น");
  await tap("ส่งออก");
  const d = p.waitForEvent("download", {timeout:30000});
  await tap("บันทึกลงในอุปกรณ์");
  await (await d).saveAs("/tmp/stacked-export.jpg");
  console.log("stacked export OK");
}finally{await browser.close()}
