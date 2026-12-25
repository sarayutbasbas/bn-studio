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
    const box=await canvas.boundingBox();
    for(const x of [120,190]){
      await touch("touchStart",x);
      await p.waitForSelector("main[data-focus-stroke]");
      assert.ok((await visible()).every(v=>v==="hidden"));
      await touch("touchMove",x+15);
      assert.deepEqual(await canvas.boundingBox(),box);
      await touch("touchEnd");
      await p.waitForSelector("main[data-focus-stroke]",{state:"detached"});
      assert.deepEqual(await visible(),original);
    }
    await touch("touchStart",160);
    await touch("touchCancel");
    await p.waitForSelector("main[data-focus-stroke]",{state:"detached"});
    assert.deepEqual(await visible(),original);
    console.log(mode,"OK");
  }
}finally{await browser.close()}
