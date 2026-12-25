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
  await p.addInitScript(()=>{
    window.uploads=[];
    const gl=WebGL2RenderingContext.prototype;
    const upload=gl.texImage2D;
    gl.texImage2D=function(...args){
      const frame=args.at(-1);
      if(frame instanceof OffscreenCanvas && this.canvas instanceof HTMLCanvasElement)
        window.uploads.push(frame.width);
      return upload.apply(this,args);
    };
  });
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const tap = (name) => btn(name).tap();
  const positions = async (tool) => {
    await tap(tool);
    const boxes = [];
    for (const width of [320,390,430,1200]) {
      await p.setViewportSize({width,height:844});
      await p.waitForTimeout(350);
      boxes.push(await p.locator(".maskFooter button:first-child, .maskFooter button:last-child").evaluateAll(
        els => els.map(el => {
          const {x,y,width,height} = el.getBoundingClientRect();
          return [x,y,width,height];
        })
      ));
    }
    await p.setViewportSize({width:390,height:844});
    return boxes;
  };
  const mask = await positions("มาสก์");
  console.log(mask);
  await tap("ยกเลิกมาสก์");
  const presets = await positions("พรีเซ็ต");
  await tap("ยกเลิกการเลือกพรีเซ็ต");
  assert.deepEqual(presets, mask);
  await tap("รีทัช");
  for (const width of [320,390,430]) {
    await p.setViewportSize({width,height:844});
    await p.waitForTimeout(350);
    const buttons=await p.locator("aside .brushHeader button.outline").evaluateAll(els=>els.map(el=>[el.innerText,getComputedStyle(el).borderRadius]));
    assert.deepEqual(buttons.map(b=>b[0]),["ปรับรอย","เสร็จสิ้น"]);
    assert.equal(buttons[0][1],buttons[1][1]);
    const tabs=await p.locator(".retouchTabs").boundingBox();
    const first=await btn("แก้ไข").boundingBox(), last=await btn("ทำสำเนา").boundingBox();
    assert.ok(Math.abs(first.x+last.x+last.width-width)<2);
    const panel=await p.locator("aside").boundingBox();
    const nav=await p.locator("nav").boundingBox();
    assert.ok(panel.height<=844*.23+1 && panel.y+panel.height<=tabs.y+1 && tabs.y+tabs.height<=nav.y+1);
    assert.deepEqual(await p.locator(".retouchTabs button").allTextContents(),["แก้ไข","นำออก","ทำสำเนา"]);
  }
  await p.touchscreen.tap(145,310);
  const ring=p.locator(".sampleRing");
  const old=await ring.boundingBox();
  let track=await p.locator(".retouchControls .rangeTrack").boundingBox();
  const cdp=await p.context().newCDPSession(p);
  const drag=(type,x)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x?[{x,y:track.y+14}]:[]});
  await drag("touchStart",track.x+track.width*.1);
  await drag("touchMove",track.x+track.width*.45);
  await p.waitForTimeout(150);
  const current=await ring.boundingBox();
  assert.ok(await ring.isVisible());
  assert.ok(await p.locator("[data-adjusting]").count());
  assert.ok(current.width>old.width);
  assert.ok(Math.abs(old.x+old.width/2-current.x-current.width/2)<1);
  assert.equal(await p.locator(".sizePreview").count(),0);
  await drag("touchEnd");
  const originalSize=await p.getByRole("slider",{name:"ขนาด",exact:true}).inputValue();
  await p.touchscreen.tap(250,350);
  await p.touchscreen.tap(310,395);
  await tap("ปรับรอย");
  await btn("รอยก่อนหน้า").waitFor();
  await p.evaluate(()=>window.uploads=[]);
  track=await p.locator(".retouchControls .rangeTrack").first().boundingBox();
  await drag("touchStart",track.x+track.width*.45);
  await drag("touchMove",track.x+track.width*.3);
  const outline=p.locator("#rt-edge-0 path").first();
  await p.waitForTimeout(120);
  const size=Number(await outline.getAttribute("stroke-width"));
  assert.ok(await p.locator(".cursorLayer svg").isVisible());
  await drag("touchMove",track.x+track.width*.55);
  await p.waitForTimeout(120);
  assert.ok(Number(await outline.getAttribute("stroke-width"))>size);
  await drag("touchEnd");
  await p.waitForFunction(()=>window.uploads.includes(2048));
  const widths=await p.evaluate(()=>window.uploads);
  console.log("Retouch texture widths",widths);
  assert.ok(widths.some(w=>w>=576 && w<=1024));
  for (const index of [1,2]){
    await p.locator(".retouchControls .rangeTrack").nth(index).evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await p.waitForTimeout(250);
    track=await p.locator(".retouchControls .rangeTrack").nth(index).boundingBox();
    const slider=p.locator(".retouchControls input").nth(index);
    const start=await slider.inputValue();
    await drag("touchStart",track.x+track.width*.75);
    await drag("touchMove",track.x+track.width*.55);
    await p.waitForTimeout(100);
    await drag("touchMove",track.x+track.width*.4);
    await p.waitForTimeout(100);
    assert.notEqual(await slider.inputValue(),start);
    await drag("touchEnd");
  }
  await tap("รอยก่อนหน้า");
  assert.equal(await p.getByRole("slider",{name:"ขนาด",exact:true}).inputValue(),originalSize);
  await tap("เสร็จสิ้น");
  await btn("ปรับรอย").waitFor();
  assert.equal(await p.locator(".brushHeader .restoreSpot").count(),0);
  await tap("รีเซ็ตรอยแก้ไข");
  await p.locator("dialog[open]").getByText("รีเซ็ต",{exact:true}).tap();
  await btn("รีเซ็ตรอยแก้ไข").waitFor({state:"hidden"});
  await tap("เสร็จสิ้น");
  assert.equal(await p.locator("aside:visible").count(),0);
  assert.equal(await btn("แก้ไข").getAttribute("data-edited"),null);
  await tap("นำออก");
  await p.waitForTimeout(300);
  const launch=await p.locator(".peopleLaunch").boundingBox();
  assert.ok(launch.y+launch.height<=(await p.locator("aside").boundingBox()).y);
  console.log("Retouch layout, anchored resizing and cancel OK");
} finally {
  await browser.close();
}
