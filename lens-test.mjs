import {checkMaskFold} from "./check-mask-fold.mjs";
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
  const maskTap=name=>p.locator("aside > .title, .lensPanel").getByRole("button",{name,exact:true}).tap();
  const paint=async(x,y)=>{
    const box=await p.locator(".viewport>canvas").boundingBox();
    await p.touchscreen.tap(box.x+box.width*x,box.y+box.height*y);
  };
  await tap("โฟกัส");
  assert.deepEqual(await headerStyle(),colorHeader);
  assert.equal(await p.getByRole("button",{name:"โฟกัสตัวแบบ"}).count(),0);
  await maskTap("แก้ไขมาสก์");
  await checkMaskFold(p);
  assert.ok(await p.locator(".brushModesRow").evaluate(row =>
    row.getBoundingClientRect().bottom <= document.querySelector('input[aria-label="ขนาดแปรง"]').getBoundingClientRect().top
  ));
  assert.deepEqual(await headerStyle(),colorHeader);
  assert.equal(await p.getByText("สีชมพูแสดงส่วนที่อยู่ในโฟกัส").count(),0);
  await p.locator(".focusTools input[type=range]").waitFor({state:"attached"});
  assert.notEqual(await hash(),blur);
  await maskTap("แสดงมาสก์");
  assert.equal(await hash(),blur);
  const rectFocus=await p.locator(".viewport>canvas").boundingBox();
  await p.mouse.move(rectFocus.x+rectFocus.width*.1,rectFocus.y+rectFocus.height*.28);
  await p.mouse.down();
  await p.locator("main[data-focus-stroke]").waitFor();
  assert.equal((await p.locator(".brushLens").boundingBox()).width,168);
  for(const selector of ["aside","nav",".tabs","header"])
    assert.equal(await p.locator("main > "+selector).first().isVisible(),false);
  await p.mouse.up();
  await p.locator(".focusTools").waitFor();
  const sharp=await hash();
  assert.notEqual(sharp,blur);
  await maskTap("ลบ");
  await paint(.1,.28);
  assert.notEqual(await hash(),sharp);
  await maskTap("ย้อนรอยล่าสุด");
  assert.equal(await hash(),sharp);
  await maskTap("เพิ่ม");
  await maskTap("ลบ");
  await paint(.5,.18);
  assert.notEqual(await hash(),sharp);
  await maskTap("ย้อนรอยล่าสุด");
  assert.equal(await hash(),sharp);
  await maskTap("ล้างรอยแปรง");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await hash(),blur);
  await maskTap("เสร็จสิ้น");
  await maskTap("เสร็จสิ้น");
  assert.equal(await hash(),blur);
  console.log("focus brush, undo, clear and finish OK");
  const styles = new Set([blur]);
  for (const name of ["ฟองอากาศ", "5 เบลด", "รูปไข่", "ตาแมว"]) {
    await tap(name);
    styles.add(await hash());
  }
  await tap("แหวน");
  const ring = await hash();
  styles.add(ring);
  assert.equal(styles.size, 6);
  await tap("โฟกัส");
  assert.equal(await p.locator(".lensAim span").count(), 0);
  await p.locator(".lensAim").tap({ position: { x: 110, y: 190 } });
  await maskTap("เสร็จสิ้น");
  await p.locator(".lensAim").waitFor({ state: "detached" });
  assert.notEqual(await hash(), ring);
  await tap("โฟกัส");
  await p.locator(".lensAim").tap({ position: { x: 80, y: 100 } });
  const moved = await hash();
  console.log({ start, blur, ring, moved });
  assert.notEqual(moved, ring);
  const range = p.locator(".depthRange div");
  const area = await range.boundingBox();
  await p.mouse.move(area.x + area.width / 2, area.y + 12);
  await p.mouse.down();
  await p.mouse.move(
    area.x + area.width / 2 + (area.x > 150 ? -55 : 55),
    area.y + 12,
    { steps: 3 },
  );
  await p.mouse.up();
  assert.ok(Math.abs((await range.boundingBox()).x - area.x) > 20);
  assert.equal(await p.getByRole("button",{name:"โฟกัสตัวแบบ"}).count(),0);
  await maskTap("แก้ไขมาสก์");
  await maskTap("แสดงมาสก์");
  const unpainted=await hash();
  await paint(.5,.18);
  await maskTap("ลบ");
  await paint(.1,.28);
  const painted=await hash();
  assert.notEqual(painted,unpainted);
  await maskTap("เสร็จสิ้น");
  await maskTap("เสร็จสิ้น");
  assert.equal(await hash(),painted);
  await p.locator(".lensAim").waitFor({ state: "detached" });
  await tap("เสร็จสิ้น");
  assert.equal(await hash(),painted);
  await tap("เบลอ");
  await tap("ไม่เบลอ");
  assert.equal(await hash(), start);
  await tap("แหวน");
  assert.equal(await slider.inputValue(),"20");
  await slider.press("End");
  assert.equal(await hash(), painted);
  await tap("เสร็จสิ้น");
  await tap("ส่งออก");
  await tap("เพิ่มเส้นขอบและแชร์…");
  const preview = p.locator('.borderPreview img[src^="blob:"]');
  await preview.waitFor();
  await p.waitForTimeout(400);
  const prev = await preview.getAttribute("src");
  const width = (await preview.boundingBox()).width;
  await p.getByRole("slider", { name: "ความหนา" }).press("End");
  await p.waitForTimeout(220);
  assert.equal(prev, await preview.getAttribute("src"));
  assert.ok((await preview.boundingBox()).width < width * 0.85);
  await p.locator(".exportSheet .sheetHead button").first().tap();
  const d = p.waitForEvent("download", { timeout: 30000 });
  await tap("บันทึกลงในอุปกรณ์");
  await (await d).saveAs("/tmp/lens-export.jpg");
  console.log("export OK");
} finally {
  await browser.close();
}
