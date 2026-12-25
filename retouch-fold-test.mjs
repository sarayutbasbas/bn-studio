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
  const cdp=await p.context().newCDPSession(p);
  const touch=(type,x)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x?[{x,y:310}]:[]});
  const canvas=p.locator(".viewport > canvas");
  for(const mode of ["แก้ไข","นำออก","ทำสำเนา"]){
    if(mode!=="แก้ไข")await tap(mode);
    await p.waitForTimeout(320);
    const box=await canvas.boundingBox();
    await tap("หุบเมนูรีทัช");
    await p.waitForTimeout(350);
    const bar=p.locator("aside .brushHeader");
    const bounds=await bar.boundingBox();
    console.log(mode,bounds);
    assert.ok(Math.abs(bounds.y+bounds.height-844)<2);
    assert.equal(await p.locator("main > nav:visible,.retouchTabs:visible,.peopleLaunch:visible,.retouchControls:visible").count(),0);
    const folded=await canvas.boundingBox(); assert.equal(folded.width,box.width); assert.equal(folded.height,box.height);
    await touch("touchStart",180);
    await bar.waitFor({state:"hidden"});
    assert.deepEqual(await canvas.boundingBox(),folded);
    await touch("touchEnd");
    await tap("กางเมนูรีทัช");
    await p.waitForTimeout(320);
    assert.ok(await p.locator(".retouchTabs").isVisible());
    assert.ok(await p.locator(".retouchControls").isVisible());
  }
}finally{await browser.close()}
