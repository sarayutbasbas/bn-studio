import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Worst case: one whole vector per scalar, sampler or vector, one per matrix column.
const source=readFileSync("grade.frag","utf8");
let slots=0;
for(const [,type,fields] of source.matchAll(/^uniform\s+(?:(?:highp|lowp|mediump)\s+)?(\w+)\s+([^;]+);/gm)){
  for(const field of fields.split(",")){
    slots+=Number(field.match(/\[(\d+)\]/)?.[1]??1)*Number(type.match(/^mat(\d)/)?.[1]??1);
  }
}
console.log("Conservative vector budget",slots);
assert.ok(slots<=256);
for(const engine of [chromium,webkit]){
  const b=await engine.launch(engine===chromium?{channel:"chrome",args:["--enable-unsafe-swiftshader"]}:{});
  try{
    const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await p.goto("http://localhost:9001");
    await p.locator("input[type=file]").first().setInputFiles("public/Dolomites.jpg");
    await p.waitForFunction(()=>document.querySelector(".viewport > canvas")?.width===2048,null,{timeout:12000});
    const result=await p.locator(".viewport > canvas").evaluate(canvas=>{
      const gl=canvas.getContext("webgl2");
      const program=gl.getParameter(gl.CURRENT_PROGRAM);
      const names=["faceBoxes","ambientField","eyeData","chinData","faceLevels","warpDabs"];
      const indices=gl.getUniformIndices(program,names.map(k=>k+"[0]"));
      const offsets=gl.getActiveUniforms(program,indices,gl.UNIFORM_OFFSET);
      return {offsets:Array.from(offsets),error:gl.getError(),limit:gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)};
    });
    console.log(engine.name(),result);
    assert.deepEqual(result.offsets,[0,160,320,960,1120,1168]);
    assert.equal(result.error,0);
  }finally{await b.close()}
}
