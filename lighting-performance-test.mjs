import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const b=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(40000);
 await p.addInitScript(()=>{
   window.draws=0;
   const proto=WebGL2RenderingContext.prototype,draw=proto.drawArrays;
   proto.drawArrays=function(...args){if(this.canvas.matches?.('.viewport>canvas'))window.draws++;return draw.apply(this,args)};
 });
 await p.goto('http://localhost:9001');
 await p.locator('input[type=file]').first().setInputFiles(process.env.PORTRAIT||'/tmp/bn-person.jpg');
 const photo=p.locator('.viewport>canvas');
 const hash=async()=>createHash('sha256').update(await photo.evaluate(c=>c.toDataURL())).digest('hex').slice(0,16);
 await p.getByRole('button',{name:'จัดแสง',exact:true}).first().waitFor();
 await p.waitForTimeout(700);
 for(const [name,label] of [['จัดแสง','ความแรงไฟ'],['แฟลช','ความแรงแฟลช']]){
   const t=Date.now();
   await p.getByRole('button',{name,exact:true}).first().tap();
   const slider=p.getByRole('slider',{name:label,exact:true}).first();
   await slider.waitFor();
   const open=Date.now()-t;
   await p.waitForTimeout(700);
   const grip=p.locator('.rangeTrack').filter({has:slider}).locator('.thumbGrip').first();
   await grip.scrollIntoViewIfNeeded();
   const r=await grip.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
   const initial=await slider.inputValue(),before=await hash();
   const times=[];
   for(let i=0;i<3;i++){
     const start=x-(i%2)*55;
     await p.mouse.move(start,y);
     await p.evaluate(()=>window.draws=0);
     const time=Date.now();
     await p.mouse.down();
     await p.mouse.move(start+(i%2?55:-55),y,{steps:16});
     await p.mouse.up();
     const ms=Date.now()-time;
     await p.waitForTimeout(450);
     times.push([ms,await p.evaluate(()=>window.draws)]);
   }
   const after=await hash();
   assert.notEqual(initial,await slider.inputValue());
   assert.notEqual(before,after);
   console.log({name,open,times,before,after});
   if(name==='แฟลช'){
     assert.ok(times.every(([,draws])=>draws<=20), "unexpected repeated base render");
     const button=name=>p.getByRole("button",{name,exact:true}).first();
     await button("ลบแฟลช").tap();
     await button("เพิ่มแฟลชอัตโนมัติ").waitFor();
     const t0=Date.now();
     await button("เพิ่มแฟลชอัตโนมัติ").tap();
     await slider.waitFor();
     console.log("reapply",Date.now()-t0);
     await p.waitForTimeout(600);
     assert.equal(await hash(),before);
     await button("จัดแสง").tap();
     const power=p.getByRole("slider",{name:"ความแรงไฟ",exact:true}).first();
     await power.press("Home");
     await p.waitForTimeout(500);
     assert.notEqual(await hash(),before);
     console.log("base invalidation OK");
   }
 }
}finally{await b.close()}
