import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
const browser=process.argv.includes("--webkit")?await webkit.launch():await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(16000);
 const workers=[],models=[],errors=[];
 p.on("worker",w=>workers.push(w.url().split("/").pop()));
 p.on("request",r=>{if(/(face.task|hair.tflite)$/.test(r.url()))models.push(r.url())});
 p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(()=>{
   const proto=WebGL2RenderingContext.prototype;
   const upload=proto.texImage2D;
   window.uploads=0;
   proto.texImage2D=function(...args){
     if(args.at(-1)!=null)window.uploads++;
     return upload.apply(this,args);
   };
 });
 await p.goto("http://localhost:9001");
 await p.locator("input[type=file]").first().setInputFiles("/tmp/bn-person.jpg");
 const btn=name=>p.getByRole("button",{name,exact:true}).first();
 const tap=name=>btn(name).tap();
 const canvas=p.locator(".viewport>canvas");
 const hash=async()=>{
   await p.waitForTimeout(570);
   return canvas.evaluate(c=>c.toDataURL().length);
 };
 async function check(name){
   const slider=p.getByRole("slider",{name,exact:true}).first();
   await slider.press("Home");
   const off=await hash();
   await slider.press("End");
   assert.notEqual(await hash(),off,name);
   console.log(name,"OK");
 }
 await tap("จัดแสง");
 await p.locator(".lightPoint").waitFor({timeout:40000});
 for(const key of ["ไฟเติม","ไฟขอบ"]) {
   await tap(key);
   await check("ความแรง"+key);
 }
 await tap("ไฟหลัก");
 for(const name of ["ขนาดไฟหลัก","รักษาสีผิว","รายละเอียดผิว","แสงใบหน้า 1","อุณหภูมิไฟ","ป้องกันไฮไลต์ล้น"]) await check(name);
 const before=btn("กดค้างดูภาพก่อนใช้เครื่องมือนี้");
 await before.scrollIntoViewIfNeeded();
 const rect=await before.boundingBox(),lit=await hash();
 await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
 await p.mouse.down();assert.notEqual(await hash(),lit);
 await p.mouse.up();assert.equal(await hash(),lit);
 await tap("แฟลช");
  await tap("เพิ่มแฟลชอัตโนมัติ");
 await btn("สตูดิโอ").waitFor({timeout:40000});
 await tap("สตูดิโอ");
 for(const name of ["รักษาสีผิว","รายละเอียดผิว","อุณหภูมิแฟลช","ขนาดแฟลช","ตำแหน่งแฟลช ซ้าย–ขวา","ป้องกันไฮไลต์ล้น"]) await check(name);
 const grip=p.locator(".rangeTrack").filter({has:p.getByRole("slider",{name:"ความแรงแฟลช",exact:true})}).locator(".thumbGrip").first();
 await grip.scrollIntoViewIfNeeded();
 await p.waitForTimeout(400);
 const g=await grip.boundingBox();
 await p.mouse.move(g.x+g.width/2,g.y+g.height/2);
 await p.evaluate(()=>window.uploads=0);
 await p.mouse.down();
 await p.mouse.move(g.x-50,g.y+g.height/2,{steps:12});
 await p.mouse.up();
 await p.waitForTimeout(500);
 const uploads=await p.evaluate(()=>window.uploads);
 console.log({workers,models,errors,uploads});
 assert.equal(uploads,0);
 assert.equal(errors.length,0);
 assert.ok(workers.filter(k=>k.includes("lighting.worker")).length>=2);
}finally{await browser.close()}
