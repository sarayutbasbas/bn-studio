import {chromium,webkit} from "playwright";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import assert from "node:assert/strict";
const source=stripTypeScriptTypes(readFileSync("FlashLayer.ts","utf8"));
for(const engine of [chromium,webkit]){
 const b=await engine.launch(engine===chromium?{channel:"chrome"}:{});
 try{
  const p=await b.newPage();
  const result=await p.evaluate(async src=>{
    const {flashLight,flashSource}=await import(URL.createObjectURL(new Blob([src],{type:"text/javascript"})));
    const canvas=new OffscreenCanvas(320,240);
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#777";ctx.fillRect(0,0,320,240);
    ctx.fillStyle="black";ctx.fillRect(80,60,12,12);
    ctx.fillStyle="white";ctx.fillRect(200,80,12,12);
    const orig=canvas.transferToImageBitmap();
    ctx.fillStyle="#ff80ff";ctx.fillRect(0,0,320,240);
    ctx.fillStyle="green";ctx.fillRect(45,40,12,12);
    const generated=canvas.transferToImageBitmap();
    const map=flashLight(orig,generated);
    const saved=await createImageBitmap(await map.convertToBlob());
    ctx.drawImage(flashSource(orig,saved,100,true),0,0);
    const px=ctx.getImageData(0,0,320,240).data;
    let gray=true;
    for(let i=0;i<px.length;i+=4)if(px[i]!==px[i+1]||px[i]!==px[i+2])gray=false;
    // At full strength OpenAI color and fine details should survive exactly.
    for(const amount of [100,50,0]){
      ctx.drawImage(flashSource(orig,generated,amount,false,true),0,0);
      const [r,g,b]=ctx.getImageData(0,0,1,1).data;
      const expected=119+(255-119)*amount/100;
      if(Math.abs(r-expected)>1 || r!==b || Math.abs(g-(119+9*amount/100))>1)
        throw Error("Full-color layer blend failed at "+amount);
    }
    return [gray,px[4*(320*65+85)],px[4*(320*85+205)],px[0],map.width];
  },source);
  assert.deepEqual(result.slice(0,3),[true,0,255]);
  assert.ok(result[3]>119 && result[4]===32);
  console.log(engine.name(),"Luminance-only transfer OK",result);
 }finally{await b.close()}
}
