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
    if(mode!=="แก้ไข") await tap(mode);
    await p.waitForTimeout(320);
    const items=p.locator("main > header,main > aside,main > nav,.retouchTabs,.peopleLaunch");
    const visible=()=>items.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).visibility));
    const original=await visible();
    assert.ok(original.length>=4 && original.every(v=>v==="visible"));
    const pinch=(type,spread)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:[-1,1].map((dir,id)=>({id,x:195+dir*spread,y:310}))});
    for(const folded of [false,true]){
      if(folded)await tap("หุบเมนูรีทัช");
      await p.waitForTimeout(350);
      const start=await visible(),box=await canvas.boundingBox();
      await pinch("touchStart",55);
      await p.waitForTimeout(120);
      assert.deepEqual(await visible(),start);
      await pinch("touchMove",90);
      await p.waitForTimeout(120);
      assert.ok((await canvas.boundingBox()).width>box.width);
      assert.deepEqual(await visible(),start);
      await pinch("touchMove",55);
      await p.waitForTimeout(100);
      await touch("touchEnd");
      assert.deepEqual(await visible(),start);
      if(folded)await tap("กางเมนูรีทัช");
      await p.waitForTimeout(320);
    }
    console.log(mode,"zoom OK");
  }
}finally{await browser.close()}
