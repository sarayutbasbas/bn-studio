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
  p.on("console", (m) => console.log(m.text().slice(0, 1900)));
  p.on("pageerror", console.error);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(process.argv[3]||"public/Dolomites.jpg");
  await p.locator("header").waitFor();
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.waitForFunction(
    () => Math.max(...["width","height"].map(k=>document.querySelector(".viewport > canvas")[k])) >= 1024,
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
  const controls=p.locator(".maskCreateActions button");
  const [ai,manual]=await Promise.all([controls.first().boundingBox(),controls.last().boundingBox()]);
  assert.ok(ai.x<manual.x && ai.y===manual.y && manual.x+manual.width<=390);
  assert.ok(await controls.evaluateAll(els=>els.every(el=>Math.abs(el.querySelector("svg").getBoundingClientRect().left-el.getBoundingClientRect().left-11)<3)));
  const sent=[];
  p.on("request",r=>{if(r.method()==="POST")sent.push(r.url())});
  await tap(process.argv[4]||"AI เลือกตัวแบบ");
  if(!process.argv[4])await p.getByText("AI กำลังแยกตัวแบบออกจากพื้นหลัง…").waitFor();
  await p.locator(".maskRail .marked canvas").first().waitFor({timeout:30000}).catch(async error=>{
    console.log((await p.locator("body").innerText()).slice(-280));throw error;
  });
  const pixels=await p.locator(".maskRail .marked canvas").first().evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    if(c.width<c.height){
      let grid="";
      for(let y=0;y<c.height;y+=4){
        for(let x=0;x<c.width;x+=2)grid+=" .+#"[data[(y*c.width+x)*4]>>6];
        grid+="\n";
      }
      console.log(grid);
    }
    return new Set(data.filter((_,i)=>i%4===0)).size;
  });
  assert.ok(pixels>1);
  assert.deepEqual(sent,[]);
  console.log("Smart subject OK",ai,manual,pixels);
}finally{await b.close()}
