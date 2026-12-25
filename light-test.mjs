import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.argv.includes("--webkit")
  ? webkit.launch()
  : chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    }));
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 400));
  });
  p.setDefaultTimeout(9000);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.locator("main[data-editing]").waitFor();
  const sample = async () => {
    await p.waitForTimeout(450);
    return p.locator(".viewport>canvas").evaluate(canvas=>{
      const c=document.createElement("canvas");
      c.width=100;c.height=100;
      const ctx=c.getContext("2d");
      ctx.drawImage(canvas,0,0,100,100);
      const pixels=ctx.getImageData(0,0,100,100).data;
      let left=0,right=0;
      for(let i=0;i<10000;i++) {
        if(i%100<50)left+=pixels[i*4+1];else right+=pixels[i*4+1];
      }
      function area(x,y,w,h){
        let sum=0;
        for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)sum+=pixels[4*(100*j+i)+1];
        return sum/(w*h);
      }
      return [left/5000,right/5000,area(40,17,7,7),area(51,17,7,7),area(5,10,16,70)];
    });
  };
  const original=await sample();
  await tap("จัดแสง");
  const aim=p.locator(".lightPoint");
  await aim.waitFor({timeout:45000});
  await p.waitForTimeout(450);
  const b=await aim.boundingBox();
  console.log("light",b,"canvas",await p.locator(".viewport>canvas").boundingBox());
  await p.screenshot({path:"/tmp/bn-light.png"});
  const move=async x=>{
    const handle=await aim.locator("button").boundingBox();
    await p.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
    await p.mouse.down();
    await p.mouse.move(b.x+b.width*x,b.y+b.height*.20,{steps:8});
    await p.mouse.up();
  };
  const pos=()=>aim.locator("button").getAttribute("style");
  const initial=await pos();
  const photo=p.locator(".viewport>canvas");
  await photo.tap();
  await p.locator("main[data-clean]").waitFor();
  await photo.tap();
  await aim.waitFor();
  assert.equal(await pos(),initial);
  await p.waitForTimeout(450);
  const control=name=>p.locator("section.current").getByRole("button",{name,exact:true}).tap();
  const baseline=await sample();
  await p.locator("aside .title").getByRole("button",{name:"แก้ไขมาสก์",exact:true}).tap();
  await control("แสดงมาสก์");
  await photo.tap({position:{x:b.width*.2,y:b.height*.25}});
  const added=await sample();
  console.log({baseline,added});
  assert.ok(added[0]>baseline[0]);
  await control("ลบ");
  await photo.tap({position:{x:b.width*.2,y:b.height*.25}});
  assert.ok((await sample())[0]<added[0]);
  await control("คืนมาสก์อัตโนมัติ");
  await control("เสร็จสิ้น");
  async function exported() {
    await tap("ส่งออก");
    const dl=p.waitForEvent("download",{timeout:30000});
    await p.getByText("บันทึกลงในอุปกรณ์",{exact:false}).first().tap();
    const fs=await import("node:fs/promises");
    const image=await fs.readFile(await (await dl).path());
    await p.getByRole("button",{name:"เสร็จสิ้น",exact:true}).last().tap();
    return p.evaluate(async src=>{
      const img = new Image();
      img.src="data:image/jpeg;base64,"+src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width=c.height=100;
      const ctx=c.getContext("2d");
      ctx.drawImage(img,0,0,100,100);
      const data=ctx.getImageData(0,0,100,100).data;
      const sum=[0,0];
      for(let i=0;i<10000;i++)sum[+(i%100>=50)]+=data[i*4+1]/5000;
      return sum;
    },image.toString("base64"));
  }
  await move(.92);
  const right=await sample();
  const jpegRight=await exported();
  await aim.waitFor();
  await p.waitForTimeout(400);
  await move(.08);
  const left=await sample();
  const jpegLeft=await exported();
  console.log({original,left,right,jpegLeft,jpegRight});
  for(const [l,r] of [[left,right],[jpegLeft,jpegRight]])assert.ok(l[0]>r[0] && r[1]>l[1]);
  await aim.waitFor();
  await p.waitForTimeout(550);
  await p.getByRole("slider",{name:"ความเข้มเงา"}).press("Home");
  const shadowless=await sample();
  console.log({shadowless});
  assert.ok(left[2]>right[2] && right[3]>left[3]);
  assert.ok(shadowless[3]>left[3]);
  assert.ok(Math.abs(shadowless[4]-left[4])<.1);
  const adjust=async(name,key)=>{
    await p.getByRole("slider",{name}).press(key);
    await p.waitForTimeout(600);
  };
  await adjust("ลดเงาเดิม","Home");
  const prior=await sample();
  await adjust("ลดเงาเดิม","End");
  const reduced=await sample();
  console.log({prior,reduced});
  assert.notDeepEqual(prior,reduced);
  assert.equal(prior[4],reduced[4]);
  await adjust("แสงกระจายใต้ผิว","Home");
  const noScatter=await sample();
  await adjust("แสงกระจายใต้ผิว","End");
  const scatter=await sample();
  assert.notDeepEqual(noScatter,scatter);
  assert.equal(noScatter[4],scatter[4]);
  await adjust("เงาสัมผัส","Home");
  const withoutContact=await sample();
  await adjust("เงาสัมผัส","End");
  const withContact=await sample();
  console.log({withoutContact,withContact});
  assert.ok(withContact[0]+withContact[1]<withoutContact[0]+withoutContact[1]);
  assert.equal(withContact[4],withoutContact[4]);
  await adjust("ชดเชยแสงเดิม","Home");
  const unbalanced=await sample();
  await adjust("ชดเชยแสงเดิม","End");
  assert.notDeepEqual(await sample(),unbalanced);
  await adjust("ประกายในตา","Home");
  const diff=async()=>photo.evaluate(canvas=>{
    const c=document.createElement("canvas");
    c.width=canvas.width;c.height=canvas.height;
    const ctx=c.getContext("2d");
    ctx.drawImage(canvas,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    const prev=window.baseline;
    window.baseline=data;
    if(!prev)return;
    let eyes=0,outside=0,peak=0;
    for(let i=0;i<data.length;i+=4){
      const d=Math.abs(data[i]-prev[i]);
      if(d<3)continue;
      const x=(i/4%c.width)/c.width,y=Math.floor(i/4/c.width)/c.height;
      if(x>.36&&x<.62&&y>.13&&y<.21)eyes++;else outside++;
      peak=Math.max(peak,d);
    }
    return {eyes,outside,peak};
  });
  await diff();
  await adjust("ประกายในตา","End");
  const glints=await diff();
  console.log({glints});
  assert.ok(glints.eyes>0 && glints.outside===0);
  if (!process.argv.includes("--webkit")) {
    const cdp = await p.context().newCDPSession(p);
    const send = (type,...xs)=>cdp.send("Input.dispatchTouchEvent",{
      type, touchPoints:xs.map((x,id)=>({x,y:320,id})),
    });
    const location=await pos();
    await send("touchStart",140,250);
    await send("touchMove",100,290);
    await send("touchEnd");
    await p.waitForTimeout(400);
    assert.ok((await photo.boundingBox()).width>b.width*1.5);
    assert.equal(await pos(),location);
  }
  console.log("Lighting export OK");
} finally {await browser.close()}
