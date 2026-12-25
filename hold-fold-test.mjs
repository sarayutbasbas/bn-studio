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
  await tap("แสง");
  await p.getByRole("slider",{name:"การรับแสง",exact:true}).press("ArrowRight");
  await p.waitForTimeout(350);
  const rect=await canvas.boundingBox();
  await send("touchStart",[195,335]);
  await p.getByText("ก่อนแต่ง",{exact:true}).waitFor({timeout:2200});
  assert.deepEqual(await canvas.boundingBox(),rect);
  assert.equal(await p.locator("aside:visible,header:visible,nav:visible,.secondaryTabs:visible").count(),0);
  await send("touchEnd");
  await p.locator("aside").waitFor();
  assert.deepEqual(await canvas.boundingBox(),rect);
  await tap("มาสก์");
  await tap("สร้างมาสก์");
  await p.waitForTimeout(350);
  const slot=p.locator(".panelSlot");
  const header=p.locator(".panelSlot .brushHeader");
  for(const width of [390,320,430]){
    await p.setViewportSize({width,height:844});
    await tap("หุบเมนูมาสก์");
    await p.waitForTimeout(320);
    const box=await slot.boundingBox(), bar=await header.boundingBox();
    console.log(width,box,bar);
    assert.ok(box.height<=bar.height+1 && box.y+box.height>=843);
    assert.equal(await p.locator(".maskTabs:visible,.maskFooter:visible,.special:visible").count(),0);
    await header.getByRole("button",{name:"ลบ",exact:true}).tap();
    await header.getByRole("button",{name:"เพิ่ม",exact:true}).tap();
    await tap("กางเมนูมาสก์");
    await p.waitForTimeout(300);
    assert.ok(await p.locator(".maskTabs").isVisible());
  }
  await tap("แสดงมาสก์");
  await tap("หุบเมนูมาสก์");
  await p.waitForTimeout(300);
  await tap("เสร็จสิ้น");
  await p.locator(".maskTabs").waitFor();
  assert.equal(await p.getByRole("button",{name:"แสดงพื้นที่"}).getAttribute("class"),"");
} finally {await b.close()}
