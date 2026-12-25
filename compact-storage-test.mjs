import {createServer} from "vite";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
const server=await createServer({configFile:false,server:{host:"127.0.0.1",port:5193}});
await server.listen();
try {
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch(engine===chromium?{channel:"chrome"}:{});
    try{
      const page=await browser.newPage();
      await page.goto(server.resolvedUrls.local[0]+"EditStorage.ts");
      const sizes=await page.evaluate(async()=>{
        const {packEdit,readEdit}=await import("/EditStorage.ts");
        const {editSize}=await import("/PhotoStorage.ts");
        const patch=new ImageData(2048,1536);
        patch.data.fill(153,0,512*1024);
        const alpha=new Uint8ClampedArray(1024*1024);
        alpha.fill(113,0,5000);
        const data=new ArrayBuffer(1024*1024);
        const expansion=new File([data],"expanded.jpg",{type:"image/jpeg"});
        const a={peopleRemoval:{patch},aiFlash:{data},expansion,lensDepth:{alpha}};
        const row={id:"test",a,past:[{...a,aiFlash:{data:data.slice(0)},expansion:expansion.slice()}],future:[a]};
        const packed=structuredClone(await packEdit(row));
        const restored=await readEdit(packed);
        const check=restored.a;
        if(check.peopleRemoval.patch.data[100]!==153 || check.peopleRemoval.patch.data.at(-1)!==0 ||
          check.lensDepth.alpha[4999]!==113 || !(check.lensDepth.alpha instanceof Uint8ClampedArray) ||
          check.expansion.size!==data.byteLength || restored.future[0]!==check ||
          restored.past[0].aiFlash.data!==check.aiFlash.data)throw Error("roundtrip");
        return [editSize(row).total,editSize(packed).total,editSize(await packEdit(restored)).total];
      });
      console.log(engine.name(),sizes);
      assert.ok(sizes[1]<sizes[0]/4);
      assert.equal(sizes[1],sizes[2]);
    }finally{await browser.close()}
  }
}finally{await server.close()}
