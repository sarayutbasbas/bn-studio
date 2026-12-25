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
  await tap("แสง");
  const exposure=p.getByRole("slider",{name:"การรับแสง",exact:true});
  await exposure.press("End");
  const value=await exposure.inputValue();
  await tap("เบลอ");
  await tap("วงกลม");
  await p.waitForSelector(".busy");
  await p.waitForSelector(".busy",{state:"hidden",timeout:45000});
  await p.waitForFunction(()=>document.querySelector('[aria-label="ปริมาณความเบลอ"]')?.value>0,null,{timeout:45000});
  let calls=0;
  await p.route("**/api/edit*",async route=>{
    if(route.request().method()==="GET")return route.fulfill({body:"ready"});
    const data=route.request().postDataBuffer();
    assert.ok(data.includes('name="mask"') && data.includes("expand"));
    calls++;
    await new Promise(r=>setTimeout(r,650));
    await route.fulfill({path:"public/Alps.jpg",contentType:"image/jpeg"});
  });
  assert.deepEqual(await p.locator("nav button").evaluateAll(els=>els.map(el=>el.ariaLabel)),["พรีเซ็ต","ครอป","ปรับแต่ง","Beauty","มาสก์","รีทัช"]);
  await tap("ครอป");
  await p.waitForTimeout(450);
  await p.getByRole("switch",{name:"ขยาย"}).tap();
  await p.locator(".expandStage").waitFor();
  for(const width of [320,390,440]){
    await p.setViewportSize({width,height:844});
    await p.waitForTimeout(260);
    const buttons=await p.locator(".cropActions button").evaluateAll(els=>els.map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return [x,y,width,height,el.contains(document.elementFromPoint(x+width/2,y+height/2))];
    }));
    assert.ok(buttons.every((b,i)=>b[4] && (!i || buttons[i-1][0]+buttons[i-1][2]<=b[0])));
    await p.screenshot({path:"/tmp/expand-"+width+".png"});
  }
  await tap("อัตราส่วน");
  await p.getByText("1 × 1",{exact:true}).first().tap();
  await p.waitForTimeout(300);
  const frame=p.locator(".expandStage .cropFrame");
  const rect=await frame.boundingBox();
  assert.ok(Math.abs(rect.width-rect.height)<1);
  await p.mouse.move(200,300);await p.mouse.down();await p.mouse.move(175,320);await p.mouse.up();
  assert.equal(calls,0);
  await tap("สร้าง");
  await p.locator(".expandDialog .peopleProgress").waitFor();
  const square=()=>p.waitForFunction(()=>{
    const c=document.querySelector(".viewport > canvas");
    return !document.querySelector(".expandStage") && c.width===2048 && c.height===2048;
  });
  await square();
  assert.equal(calls,1);
  await tap("ประวัติการแก้ไข");
  await tap("ย้อนกลับ");
  await p.waitForFunction(()=>document.querySelector(".viewport > canvas").height!==2048);
  await tap("ทำซ้ำ");
  await square();
  await tap("ครอป");
  const toggle=p.getByRole("switch",{name:"ขยาย"});
  assert.equal(await toggle.innerText(),"ขยายแล้ว");
  await toggle.tap();
  await tap("สร้าง");
  await square();
  assert.equal(calls,2);
  await tap("คลังภาพ");
  await p.waitForSelector(".photoBytes");
  assert.equal(await p.locator(".photoBytes").count(),1);
  await p.reload();
  await p.locator(".photoBytes").first().tap();
  await square();
  await tap("แสง");
  assert.equal(await exposure.inputValue(),value);
  await tap("เบลอ");
  assert.equal(await p.getByRole("slider",{name:"ปริมาณความเบลอ"}).inputValue(),"20");
  const depth=await p.evaluate(async()=>{
    const db=await new Promise(resolve=>{
      const req=indexedDB.open("StudioBN");
      req.onsuccess=()=>resolve(req.result);
    });
    const row=await new Promise(resolve=>{
      const req=db.transaction("edits").objectStore("edits").getAll();
      req.onsuccess=()=>resolve(req.result[0]);
    });
    db.close();
    const d=row.a.lensDepth;
    const alpha=d.alpha.bnRaster===1
      ? new Uint8Array(await new Response(new Blob([d.alpha.bytes]).stream()
          .pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())
      : d.alpha;
    return [d.fullFrame,alpha.slice(0,d.w).some(v=>v>0),alpha.slice(-d.w).some(v=>v>0)];
  });
  assert.deepEqual(depth,[true,true,true]);
  console.log("expand OK");
}finally{await b.close()}
