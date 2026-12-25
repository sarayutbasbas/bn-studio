import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,serviceWorkers:"block",
    hasTouch: true,
  });
  p.setDefaultTimeout(30000);
  const outbound=[];
  p.on("request",r=>{if(/^https?:/.test(r.url()) && new URL(r.url()).hostname!=="localhost")outbound.push(r.url())});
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
  await p.locator("main[data-editing]").waitFor();
  p.setDefaultTimeout(7500);
  let count=0, release;
  const hold=new Promise(resolve=>release=resolve);
  const provider="OpenAI";
  await p.route("**/api/edit*",async route=>{
    const req=route.request();
    if(req.method()==="GET")return route.fulfill({body:"ready"});
    assert.equal(new URL(req.url()).searchParams.get("provider")??"openai",provider.toLowerCase());
    assert.match(req.postDataBuffer().toString(),/name="mode"\r\n\r\nflash/);
    assert.equal(req.headers()["x-studio-app"],"settings");
    if(++count===2)await hold;
    await route.fulfill({path:"public/Dolomites.jpg",contentType:"image/jpeg"}).catch(()=>{});
  });
  const pixels=async()=>{
    await p.waitForTimeout(430);
    return p.locator(".viewport>canvas").evaluate(c=>c.toDataURL().length);
  };
  const base=await pixels();
  await tap("แฟลช");
  const marker=()=>p.locator(".tabs button.selected").evaluate(el=>getComputedStyle(el,"::after").content);
  assert.equal(await marker(),"none");
  assert.equal(await p.locator(".flashTune,#flashCost").count(),0);
  assert.equal(await p.locator(".flashLaunch input").count(),0);
  await p.locator(".quickFlash:visible").tap();
  await p.locator("dialog[open]").getByText("สร้างแฟลช",{exact:true}).tap();
  const dialog=p.locator(".onlineEdit");
  assert.equal(await p.getByText("เพิ่มแฟลชอัตโนมัติ").count(),0);
  assert.equal(await dialog.locator("input").count(),0);
  assert.equal(await dialog.getByRole("button",{name:"ใช้แฟลช AI"}).count(),0);
  const name=await p.locator(".filename").innerText();
  assert.equal(name,"bn-person.jpg");
  await p.getByRole("button",{name:"ปิดแฟลช AI"}).waitFor();
  // Reload as soon as the filter appears, before any delayed thumbnail writes.
  await p.reload();
  await p.locator(".photoRow img:visible").first().tap();
  await p.locator("main[data-editing]").waitFor();
  await tap("แฟลช");
  await p.getByRole("button",{name:"ปิดแฟลช AI"}).waitFor();
  await p.getByRole("button",{name:"สร้างแฟลชใหม่ด้วย OpenAI"}).waitFor();
  assert.equal(await marker(),'""');
  const [regen,off,,done]=await p.locator(".title .flashLayerActions button:visible,.finishSecondary:visible")
    .evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().toJSON()));
  assert.ok(regen.x<off.x && off.x<done.x && Math.abs(regen.y-done.y)<2);
  assert.equal(count,1);
  const ai=await pixels();
  // Simulate slow decoding. Sample the displayed frame rather than only the final canvas.
  await p.evaluate(()=>{
    const decode=window.createImageBitmap.bind(window);
    window.createImageBitmap=async (source,...args)=>{
      if(source instanceof Blob && !source.type)await new Promise(r=>setTimeout(r,350));
      return decode(source,...args);
    };
    const tiny=document.createElement("canvas");
    tiny.width=tiny.height=8;
    window.sampleFlash=()=>{
      const c=document.querySelector(".viewport>canvas");
      tiny.getContext("2d").drawImage(c,0,0,8,8);
      return tiny.toDataURL();
    };
  });
  const expected=await p.evaluate(()=>window.sampleFlash());
  await p.locator(".title .finishSecondary").tap();
  await p.waitForTimeout(350);
  await p.keyboard.press("ArrowRight");
  await p.waitForFunction(()=>document.querySelector(".filename").innerText==="Dolomites.jpg");
  await p.waitForTimeout(450);
  await p.evaluate(()=>{
    window.framesSeen=new Set();
    function tick(){
      if(!window.framesSeen)return;
      if(document.querySelector(".filename")?.innerText==="bn-person.jpg")
        window.framesSeen.add(window.sampleFlash());
      requestAnimationFrame(tick);
    }
    tick();
  });
  await p.keyboard.press("ArrowLeft");
  await p.waitForFunction(()=>document.querySelector(".filename").innerText==="bn-person.jpg");
  await p.waitForTimeout(540);
  const stable=await p.evaluate(expected=>{
    const ok=window.framesSeen.size===1 && window.framesSeen.has(expected);
    window.framesSeen=null;
    return ok;
  },expected);
  assert.ok(stable,"no intermediate unlit preview");
  assert.equal(count,1);
  await tap("แฟลช");
  assert.equal(await pixels(),ai,"reopen flash tab");
  const amount=p.getByRole("slider",{name:"ความแรงแฟลช AI"});
  const grip=await p.locator(".aiLayer .thumbGrip").boundingBox();
  await p.mouse.move(grip.x+8,grip.y+8);
  await p.mouse.down();
  await p.mouse.move(grip.x-120,grip.y+8,{steps:10});
  await p.waitForTimeout(160);
  assert.notEqual(await pixels(),ai);
  await p.mouse.up();
  assert.ok(Number(await amount.inputValue())<95);
  await amount.press("End");
  await amount.press("ArrowLeft");
  const saved=await amount.inputValue();
  assert.notEqual(saved,"100");
  await tap("คลังภาพ");
  await p.locator(".photoRow img:visible").first().tap();
  await p.locator("main[data-editing]").waitFor();
  console.log("reopened",await p.locator(".filename").innerText(),base,ai,await pixels());

  await tap("แฟลช");
  await p.getByRole("button",{name:"ปิดแฟลช AI"}).waitFor();
  assert.equal(await amount.inputValue(),saved);
  await amount.press("End");
  assert.equal(await pixels(),ai,"reopen photo");
  assert.notEqual(ai,base);
  await tap("สร้างแฟลชใหม่ด้วย OpenAI");
  await p.getByRole("dialog").getByText(/คิดค่าบริการ/).waitFor();
  await p.getByRole("dialog").getByText("ยกเลิก",{exact:true}).tap();
  assert.equal(count,1);
  assert.equal(await p.locator(".aiLayer input[type=range]").count(),1);
  const beforeOff=await p.locator(".aiLayer").boundingBox();
  await tap("ปิดแฟลช AI");
  assert.equal(await amount.inputValue(),"0");
  for(const name of ["ขนตา","แก้ม","สีปาก"]){
    const button=p.locator(".aiLayer").getByRole("button",{name,exact:true});
    assert.equal(await button.count(),0);
  }
  assert.equal((await p.locator(".aiLayer").boundingBox()).height,beforeOff.height);
  assert.equal(await pixels(),base);
  await tap("เปิดแฟลช AI");
  assert.equal(await pixels(),ai);
  assert.equal(await p.getByRole("button",{name:"ดูก่อนใช้แฟลช"}).count(),0);
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.locator(".stageOverlay.split canvas").waitFor();
  const labels = await p.locator(".stageOverlay.split span").evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().top - document.querySelector(".editorHead").getBoundingClientRect().bottom));
  assert.equal(labels.length,2);
  assert.ok(labels.every(gap=>gap>=0),JSON.stringify(labels));
  await tap("เปรียบเทียบแบบเลื่อน");
  await tap("ส่งออก");
  const dl=p.waitForEvent("download");
  await p.getByText("บันทึกลงในอุปกรณ์",{exact:false}).first().tap();
  assert.equal(await (await dl).failure(),null);
  console.log("Toggle, hold, split and export OK");
  await p.reload();
  await p.waitForTimeout(900);
  await p.locator("img:visible").first().tap();
  await p.locator("main[data-editing]").waitFor();
  assert.equal(await pixels(),ai);
  await tap("แฟลช");
  await tap("ลบฟิลเตอร์ AI");
  await p.getByRole("dialog").getByText("ยกเลิก",{exact:true}).tap();
  assert.equal(await pixels(),ai);
  await tap("ลบฟิลเตอร์ AI");
  await tap("ลบแฟลช");
  assert.equal(await pixels(),base);
  assert.equal(count,1);
  await p.locator(".quickFlash:visible").tap();
  await p.locator("dialog[open]").getByText("สร้างแฟลช",{exact:true}).tap();
  assert.equal(await dialog.getByRole("button",{name:"ใช้แฟลช AI"}).count(),0);
  await dialog.getByText(/กำลังเติม/).waitFor();
  await p.waitForFunction(()=>document.querySelector(".flashDialog progress")?.value>10);
  assert.match(await dialog.locator(".aiMeter b").innerText(),/\d+%/);
  assert.match(await dialog.locator(".aiEta").innerText(),/ประมาณ .* วินาที/);
  assert.ok(await dialog.locator(".aiMeter b").isVisible());
  await p.touchscreen.tap(10,10);
  assert.ok(await dialog.isVisible());
  await dialog.getByRole("button",{name:"ยกเลิก"}).tap();
  release();
  await p.waitForTimeout(500);
  assert.equal(await p.locator(".filename").innerText(),name);
  assert.equal(count,2);
  assert.deepEqual(outbound,[]);
  console.log("Quick flash, loading, saved filter and cancellation OK");
}finally{await b.close()}
