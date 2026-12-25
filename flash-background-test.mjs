import {webkit} from "playwright";
import assert from "node:assert/strict";
const browser=await webkit.launch();
try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
  p.setDefaultTimeout(7500);
  p.on("pageerror",console.error);
  let release,count=0;
  const gate=new Promise(resolve=>release=resolve);
  await p.route("**/api/edit*",async route=>{
    if(route.request().method()==="GET")return route.fulfill({body:"ready"});
    count++;
    await gate;
    await route.fulfill({path:"public/Forest.jpg",contentType:"image/jpeg",headers:{"X-Flash-Ms":"1000"}});
  });
  const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
  await p.goto("http://localhost:9001");
  for(const image of ["Dolomites.jpg","Alps.jpg"]){
    await p.locator("input[type=file]").first().setInputFiles("public/"+image);
    await p.waitForFunction(n=>document.querySelector(".filename")?.innerText===n,image);
  }
  await tap("แฟลช");
  await tap("แฟลช AI");
  await p.locator("dialog[open]").getByText("สร้างแฟลช",{exact:true}).tap();
  await tap("แต่งรูปอื่น");
  await p.locator(".flashStatus").waitFor();
  const oldThumb=await p.locator('[data-tile][aria-label="Alps.jpg"] img').getAttribute("src");
  await p.locator('[data-tile][aria-label="Dolomites.jpg"]').tap();
  await p.locator("main[data-editing]").waitFor();
  await tap("แฟลช");
  await tap("แฟลช AI");
  await tap("แต่งรูปอื่น");
  await tap("แสง");
  const exposure=p.getByRole("slider",{name:"การรับแสง",exact:true});
  await exposure.fill("1");
  release();
  await p.locator(".flashDialog").waitFor({state:"detached"});
  assert.equal(await exposure.inputValue(),"1");
  assert.equal(await p.locator(".filename").innerText(),"Dolomites.jpg");
  assert.equal(count,1);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("studio-flash-timing")).generation),1000);
  await tap("คลังภาพ");
  assert.notEqual(await p.locator('[data-tile][aria-label="Alps.jpg"] img').getAttribute("src"),oldThumb);
  await p.reload();
  await p.locator('[data-tile][aria-label="Alps.jpg"]').tap();
  await tap("แฟลช");
  await p.getByRole("button",{name:"ปิดแฟลช AI"}).waitFor();
  console.log("background flash, duplicate guard, timing, independent edits and reopen OK");
}finally{await browser.close()}
