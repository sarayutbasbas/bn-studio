import {chromium} from "playwright";
import assert from "node:assert/strict";
const b=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
try{
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(12000);
  p.on("pageerror",console.error);
  await p.goto("http://localhost:9001");
  const gray=async n=>Buffer.from(await p.evaluate(n=>{
    const c=document.createElement("canvas");
    c.width=c.height=800;
    const ctx=c.getContext("2d");
    ctx.fillStyle="rgb("+[n,n,n].join(",")+")";
    ctx.fillRect(0,0,800,800);
    return c.toDataURL("image/jpeg").split(",")[1];
  },n),"base64");
  const raw=await gray(90),flash=await gray(150),second=await gray(130);
  const calls=[];
  await p.route("**/api/edit*",async route=>{
    if(route.request().method()==="GET")return route.fulfill({body:"ready"});
    const mode=route.request().postDataBuffer().includes('name="mask"')?"expand":"flash";
    calls.push(mode);
    await route.fulfill({body:mode==="expand"?raw:calls.length===1?flash:second,contentType:"image/jpeg"});
  });
  const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
  await p.locator("input[type=file]").first().setInputFiles({name:"test.jpg",mimeType:"image/jpeg",buffer:raw});
  await tap("แฟลช");
  await p.locator(".quickFlash:visible").tap();
  await p.getByText(/หากขยายภาพภายหลัง/).waitFor();
  await p.locator("dialog[open]").getByText("ยกเลิก",{exact:true}).tap();
  assert.deepEqual(calls,[]);
  await p.locator(".quickFlash:visible").tap();
  await p.locator("dialog[open]").getByText("สร้างแฟลช",{exact:true}).tap();
  await p.getByRole("button",{name:"ปิดแฟลช AI"}).waitFor();
  const expand=async()=>{
    await tap("ครอป");
    await p.getByRole("switch",{name:"ขยาย"}).tap();
    await tap("สร้าง");
    await p.locator(".expandStage").waitFor({state:"detached"});
    await p.waitForTimeout(600);
  };
  await expand();
  assert.deepEqual(calls,["flash","expand"]);
  const sample=()=>p.locator(".viewport>canvas").evaluate(c=>{
    const ctx=document.createElement("canvas").getContext("2d");
    ctx.drawImage(c,0,0,100,100);
    return [2,50].map(x=>ctx.getImageData(x,50,1,1).data[0]);
  });
  const lit=await sample();
  console.log("Edge and center",lit);
  assert.ok(lit.every(n=>Math.abs(n-90)<6));
  if(!await p.getByRole("button",{name:"แฟลช",exact:true}).count())await tap("ปรับแต่ง");
  await tap("แฟลช");
  await p.locator(".quickFlash:visible").tap();
  await p.locator("dialog[open]").getByText("สร้างแฟลช",{exact:true}).tap();
  await tap("ปิดแฟลช AI");
  await p.waitForTimeout(400);
  assert.ok((await sample()).every(n=>Math.abs(n-90)<6));
  await expand();
  assert.deepEqual(calls,["flash","expand","flash","expand"]);
  if(!await p.getByRole("button",{name:"แฟลช",exact:true}).count())await tap("ปรับแต่ง");
  await tap("แฟลช");
  await p.locator(".quickFlash:visible").waitFor();
  assert.ok((await sample()).every(n=>Math.abs(n-90)<6));
  console.log("Expansion clears active and disabled flash");
}finally{await b.close()}
