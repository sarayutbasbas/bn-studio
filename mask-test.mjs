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
  const thumb = () =>
    p.locator(".maskRail .marked canvas").evaluate((c) => c.toDataURL());
  await tap("สี");
  await p.waitForTimeout(350);
  const reference=await p.locator("aside > .title").evaluate(el=>[el.parentElement.offsetHeight,el.offsetHeight,getComputedStyle(el).borderBottom,el.querySelector(".finishSecondary").offsetWidth]);
  const checkPanel=async()=>{
    const current=await p.locator(".panelSlot .title").evaluate(el=>[el.parentElement.offsetHeight,el.offsetHeight,getComputedStyle(el).borderBottom,el.querySelector(".finishSecondary").offsetWidth]);
    console.log({reference,current});
    assert.deepEqual(current,reference);
  };
  await tap("มาสก์");
  assert.equal(await p.locator(".maskTabs").count(), 0);
  await tap("สร้างมาสก์");
  await checkPanel();
  assert.ok(await p.locator(".brushModesRow").evaluate(row =>
    row.getBoundingClientRect().bottom <= document.querySelector('input[aria-label="ขนาดแปรง"]').getBoundingClientRect().top
  ));
  assert.ok(await p.locator(".maskTabs").isVisible());
  assert.equal(await p.locator(".maskRail .components").count(), 0);
  const trackSize = p
    .locator(".rangeTrack")
    .filter({ has: p.getByRole("slider", { name: "ขนาดแปรง" }) });
  await trackSize.scrollIntoViewIfNeeded();
  await p.waitForTimeout(350);
  const pos = await trackSize.boundingBox();
  const ring = p.locator(".sizePreview");
  await send("touchStart", [110, pos.y + 12]);
  await ring.waitFor();
  const size = (await ring.boundingBox()).width;
  await send("touchMove", [155, pos.y + 12]);
  await p.waitForTimeout(200);
  assert.ok(await ring.isVisible());
  assert.ok((await ring.boundingBox()).width > size);
  await send("touchEnd");
  await ring.waitFor({ state: "hidden" });
  await p.waitForTimeout(250);
  const rect = await canvas.boundingBox(),
    y = rect.y + rect.height / 2;
  const blank = await thumb();
  await send("touchStart", [150, y]);
  await send("touchMove", [155, y]);
  await send("touchStart", [155, y], [235, y]);
  await send("touchMove", [95, y], [295, y]);
  await send("touchEnd");
  assert.equal(await thumb(), blank);
  assert.ok((await canvas.boundingBox()).width > rect.width * 2);
  await p.touchscreen.tap(195, y);
  assert.notEqual(await thumb(), blank);
  const painted = await thumb();
  const highlight = p.locator('.brushHeader [aria-label="แสดงมาสก์"][aria-pressed="true"]');
  await highlight.waitFor();
  // Pink overlay stays composited while pinching in and back out.
  await p.waitForTimeout(250);
  const startWidth=(await canvas.boundingBox()).width;
  await send("touchStart",[150,y],[240,y]);
  await p.waitForTimeout(160);
  await canvas.evaluate(c=>{
    const gl=c.getContext("webgl2");
    window.maskDraws=0;
    const draw=gl.drawArrays;
    gl.drawArrays=function(...args){window.maskDraws++;return draw.apply(this,args)};
  });
  for(const d of [10,20,30,40])await send("touchMove",[150-d,y],[240+d,y]);
  await p.waitForTimeout(100);
  assert.ok((await canvas.boundingBox()).width>startWidth*1.7);
  for(const d of [30,20,10,0])await send("touchMove",[150-d,y],[240+d,y]);
  await p.waitForTimeout(100);
  assert.equal(await p.evaluate(()=>window.maskDraws),0);
  await send("touchEnd");
  assert.ok(Math.abs((await canvas.boundingBox()).width-startWidth)<1);
  assert.equal(await thumb(),painted);
  async function holdBrush() {
    await p.waitForTimeout(850);
    assert.ok(await highlight.isVisible());
    await send("touchStart", [195, y]);
    await p.locator(".brushLens").waitFor({timeout: 2000});
    const glass = p.locator(".brushLens");
    const frame = await glass.boundingBox();
    assert.equal(frame.width,168);
    assert.equal(frame.height,168);
    assert.ok(await glass.evaluate(c=>{
      const center=c.width/2;
      const pixels=c.getContext("2d").getImageData(center,center,center,1).data;
      return pixels[3]===255 && pixels[center*4-1]===255 &&
        Array.from({length:Math.floor(center*.46)},(_,i)=>i+2)
          .some(i=>pixels.slice(i*4,i*4+3).every(v=>v>=250));
    }));
    assert.equal(await p.locator(".maskActions:visible, .maskRail:visible, .panelSlot:visible, .maskTabs:visible, .maskFooter:visible").count(), 0);
    assert.equal(await p.getByText("ก่อนแต่ง", {exact:true}).count(), 0);
    await send("touchMove",[195,70]);
    await p.waitForTimeout(90);
    assert.deepEqual(await glass.boundingBox(),frame);
    // A second finger cancels the pending stroke.
    await send("touchStart", [195, y], [270, y]);
    await send("touchEnd");
    assert.equal(await thumb(), painted);
    console.log("Brush zoom and persistent overlay OK");
  }
  async function holdOriginal() {
    const menus = p.locator(".maskRail, .maskActions");
    assert.equal(await menus.count(), 2);
    await send("touchStart", [195, y]);
    await p.getByText("ก่อนแต่ง", {exact:true}).waitFor({timeout:2000});
    const badge = await p.getByText("ก่อนแต่ง",{exact:true}).boundingBox();
    assert.ok(badge.y >= 0);
    assert.ok(await p.locator(".editorHead").isHidden());
    assert.equal(await menus.count(), 0);
    await send("touchEnd");
    await p.locator(".maskRail").waitFor();
    assert.equal(await menus.count(), 2);
    assert.equal(await thumb(), painted);
    console.log("Original hold and restore OK");
  }
  await holdBrush();
  if (!(await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).isVisible()))
    await tap("แก้ไขมาสก์");
  await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
  await holdBrush();
  await send("touchStart", [195, y]);
  await send("touchStart", [195, y], [270, y]);
  await send("touchMove", [195, y], [260, y]);
  await send("touchMove", [205, y]);
  await send("touchEnd");
  assert.equal(await thumb(), painted);
  await p.touchscreen.tap(195, y);
  assert.notEqual(await thumb(), painted);
  await tap("ประวัติการแก้ไข");
  await tap("ย้อนกลับ");
  await p.keyboard.press("Escape");
  assert.equal(await thumb(), painted);
  await tap("เสร็จสิ้น");
  await highlight.waitFor({state:"hidden", timeout: 2000});
  await p.locator(".panelSlot.shut").waitFor({ state: "attached" });
  assert.equal(await p.locator("aside input").count(), 0);
  const tile = p.locator(".maskRail .marked");
  const tint = p.locator('.maskActions [aria-label="แสดงพื้นที่"].selected');
  await tint.waitFor({ state: "hidden" });
  await tile.tap();
  await tint.waitFor({ timeout: 600 });
  const anchor = await tile.boundingBox();
  const menu = await p.locator(".maskOptions").boundingBox();
  assert.ok(Math.abs(menu.x + menu.width + 8 - anchor.x) < 2);
  const remove = await p.locator(".maskOptions button:last-child").boundingBox();
  const headerBox = await p.locator(".editorHead").boundingBox();
  assert.ok(menu.y >= headerBox.y + headerBox.height);
  assert.ok(Math.abs(remove.y + remove.height/2 - anchor.y - anchor.height/2) < 2, JSON.stringify({menu,remove,anchor,headerBox}));
  await tint.waitFor({ state: "hidden", timeout: 2000 });
  await p.touchscreen.tap(8, 80);
  await tap("เอฟเฟกต์");
  assert.equal(await p.locator("aside input").count(), 3);
  await tap("แสง");
  await p.waitForTimeout(320);
  await checkPanel();
  assert.equal(await p.locator("aside input").count(), 7);
  const track = p.locator(".rangeTrack").nth(1);
  const box = await track.boundingBox();
  async function swipe(x, y, dx, dy) {
    await send("touchStart", [x, y]);
    for (let i = 1; i <= 6; i++)
      await send("touchMove", [x + (dx * i) / 6, y + (dy * i) / 6]);
    await send("touchEnd");
  }
  await swipe(87, box.y + 14, 50, 0);
  const changed = await track.locator("input").inputValue();
  assert.ok(+changed > 0);
  await holdOriginal();
  await swipe(270, box.y + 14, 0, -100);
  await p.waitForTimeout(400);
  assert.ok(await p.locator(".special").evaluate((el) => el.scrollTop > 0));
  assert.equal(await track.locator("input").inputValue(), changed);
  const grip = p.locator(".thumbGrip").last();
  await grip.scrollIntoViewIfNeeded();
  const g = await grip.boundingBox();
  await swipe(g.x + 13, g.y + 13, 55, 0);
  assert.ok(+(await p.locator(".rangeTrack input").last().inputValue()) > 0);
  assert.equal(
    await p.locator(".maskTabs [aria-label=แสง]").getAttribute("data-edited"),
    "true",
  );
  await tap("เพิ่มมาสก์");
  assert.equal(await p.locator(".maskTabs").count(), 0);
  await tap("สร้างมาสก์");
  assert.ok(await p.locator(".maskTabs").isVisible());
  await tap("มาสก์ 1");
  await tap("แสง");
  await p.waitForTimeout(320);
  assert.ok(+(await p.locator(".rangeTrack input").last().inputValue()) > 0);
  const reset = p.getByRole("button",{name:"รีเซ็ตสีของมาสก์นี้"});
  await tap("สี");
  await p.locator(".special input[type=range]").first().fill("32");
  await tap("มิกซ์สี");
  const colorSlider = p.locator(".special input[type=range]").first();
  await colorSlider.fill("45");
  await p.locator("aside > .title").getByText("เสร็จสิ้น").tap();
  await tap("การเกลี่ย");
  const zoneValue = p.locator(".zoneDetails input[type=range]").nth(1);
  await zoneValue.fill("54");
  await p.locator(".gradeHead").getByText("เสร็จสิ้น").tap();
  await tap("มิกซ์สี");
  assert.equal(await colorSlider.inputValue(),"45");
  await colorSlider.fill("-21");
  await p.locator("aside > .title").getByText("ยกเลิก").tap();
  await tap("การเกลี่ย");
  assert.equal(await zoneValue.inputValue(),"54");
  await p.locator(".gradeHead").getByText("ยกเลิก").tap();
  await tap("มิกซ์สี");
  assert.equal(await colorSlider.inputValue(),"45");
  await p.locator("aside > .title").getByText("ยกเลิก").tap();
  await reset.tap();
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await reset.count(),0);
  assert.equal(await p.locator(".maskTabs [aria-label=สี]").getAttribute("data-edited"),"false");
  assert.equal(await p.locator(".maskTabs [aria-label=แสง]").getAttribute("data-edited"),"true");
  await tap("ประวัติการแก้ไข");
  await tap("ย้อนกลับ");
  await p.keyboard.press("Escape");
  await reset.waitFor();
  await tap("ยกเลิกมาสก์");
  const borders = await p.locator("dialog button").evaluateAll((buttons) =>
    buttons.map((b) => {
      const css = getComputedStyle(b);
      return [css.width, css.height, css.borderRadius, css.borderWidth];
    }),
  );
  assert.deepEqual(borders[0], borders[1]);
  await tap("ยกเลิกการเปลี่ยนแปลง");
  await tap("มาสก์");
  assert.equal(await p.locator(".maskRail").count(), 0);
  for (const kind of ["เกรเดียนท์แบบตรง", "เกรเดียนท์แบบวงกลม"]) {
    await tap(kind);
    await p.waitForTimeout(350);
    const handles = p.locator(".gradientHandles circle[fill='#4088ee']");
    for (let i = 0; i < 2; i++) {
      const beforeDrag = await handles.boundingBox();
      await swipe(80, 160, 28, 16);
      await p.touchscreen.tap(300, 340);
      assert.equal(await handles.count(), 1);
      assert.deepEqual(await handles.boundingBox(), beforeDrag);
      if (!i) {
        await tap("เสร็จสิ้น");
        await tap("แก้ไขมาสก์");
        await p.waitForTimeout(320);
      }
    }
    const center = await handles.boundingBox();
    await swipe(center.x + 7, center.y + 7, 24, -15);
    await p.waitForTimeout(250);
    assert.ok(Math.abs((await handles.boundingBox()).x - center.x - 24) < 2);
    if (kind === "เกรเดียนท์แบบตรง") await tap("เพิ่มมาสก์");
  }
  assert.equal(await p.locator(".maskRail canvas").count(), 2);
  await tap("ลบมาสก์");
  assert.ok(await p.locator(".maskTabs").isVisible());
  await tap("ลบมาสก์");
  assert.equal(await p.locator(".maskTabs,.maskActions").count(), 0);
  assert.ok(
    await p.getByRole("button", { name: "สร้างมาสก์", exact: true }).isVisible(),
  );
  console.log("mask gestures, groups, scrolling, layers, cancel OK");
} finally {
  await b.close();
}
