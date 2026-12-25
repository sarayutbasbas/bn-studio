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
  const cdp=await p.context().newCDPSession(p);
  async function swipe(dy,expected){
    await p.waitForTimeout(280);
    const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:190,y}]:[]});
    await touch("touchStart",310);
    await touch("touchMove",310+dy/2);
    await touch("touchMove",310+dy);
    await touch("touchEnd");
    await p.waitForTimeout(310);
    console.log(expected,await p.locator("main").evaluate(m=>m.getAttributeNames().join(" ")),await p.locator("main").getAttribute("class"));
    assert.ok(await p.locator(expected).count());
    assert.equal(await p.locator("main > nav button > span:visible").count(),expected===idle?6:0);
  }
  const expanded="main[data-secondary] > .tabs button.selected", folded="main.folded > .tabs", idle="main[data-idle]";
  async function reverse(selector, distance) {
    await p.waitForTimeout(280);
    const el=p.locator("main > "+selector);
    const initial=await el.boundingBox();
    const y=async()=>{
      const box=await el.boundingBox();
      return box.y+(270-initial.y)*(box.height/initial.height-1);
    };
    const top=await y();
    const touch=(type,Y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:Y?[{x:190,y:Y}]:[]});
    await touch("touchStart",270);
    await touch("touchMove",270+distance);
    await p.waitForTimeout(90);
    const centered=async(dy)=>{
      const box=await el.boundingBox();
      assert.ok(Math.abs(box.x+box.width/2-initial.x-initial.width/2)<1);
      assert.ok(Math.abs(box.y+box.height/2-initial.y-initial.height/2-dy)<1);
    };
    const shrunk=await el.boundingBox();
    if(selector!=="aside"){
      await centered(distance);
      assert.ok(Math.abs(shrunk.width-initial.width*.5)<1);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:242,y:270+distance+30}]});
      await p.waitForTimeout(55);
      await centered(distance+30);
      assert.ok(Math.abs((await el.boundingBox()).width-shrunk.width)<1);
      assert.equal(await el.evaluate(n=>getComputedStyle(n).opacity),"1");
    } else assert.ok(Math.abs(await y()-top-distance)<2,selector+" tracks finger");
    assert.equal(await p.locator("main[data-library]").count(),0);
    await touch("touchMove",selector==="aside"?270+distance-29:330);
    await p.waitForTimeout(70);
    if(selector==="aside")assert.ok(Math.abs(await y()-top-distance+29)<2);
    else {
      await centered(60);
      assert.ok((await el.boundingBox()).width>shrunk.width);
    }
    await touch("touchEnd");
    await p.waitForTimeout(260);
    assert.equal(await p.locator("main[data-library]").count(),0);
    assert.ok(Math.abs(await y()-top)<2);
  }
  await tap("สี");
  await reverse("aside",85);
  await swipe(16,expanded);
  await swipe(105,folded);
  await swipe(105,idle);
  await swipe(60,idle);
  await reverse("article > .viewport",150);
  await swipe(-105,folded);
  await swipe(-105,expanded);
  assert.equal(await p.locator(expanded).getAttribute("aria-label"),"สี");
  await tap("แสง");
  await swipe(105,folded);
  await swipe(105,idle);
  await tap("ปรับแต่ง");
  assert.equal(await p.locator("main > nav button > span:visible").count(),0);
  await p.waitForTimeout(280);
  await tap("ปรับแต่ง");
  await p.waitForTimeout(280);
  const labels=p.locator("main > nav button > span:visible");
  assert.equal(await labels.count(),6);
  assert.ok(await labels.evaluateAll(nodes=>nodes.every(el=>el.offsetWidth<=el.parentElement.clientWidth &&
    el.getBoundingClientRect().top>=el.previousElementSibling.getBoundingClientRect().bottom)));
  await swipe(105,"main[data-library]");
}finally{await b.close()}
