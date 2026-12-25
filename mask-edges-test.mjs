import assert from "node:assert/strict";
import {refineEdges} from "./MaskEdges.ts";
const w=512,h=640;
const a=new Uint8Array(w*h), rgba=new Uint8ClampedArray(w*h*4);
let before=0,after=0;
for(let i=0;i<a.length;i++){
  const x=i%w, d=x-256;
  a[i]=Math.min(255,Math.max(0,128-40*d));
  const v=d<0||d===2?25:230;
  rgba.set([v,v,v,255],4*i);
}
const start=performance.now();
const out=refineEdges(a,rgba,w,h);
console.log("ms",performance.now()-start);
for(let i=0;i<a.length;i++){
  const target=rgba[i*4]===25?255:0;
  before+=Math.abs(a[i]-target);
  after+=Math.abs(out[i]-target);
  if(a[i]===0||a[i]===255)assert.equal(out[i],a[i]);
}
assert.ok(after<before);
assert.ok(out[258]>a[258]);
rgba.fill(255);
assert.deepEqual(refineEdges(a,rgba,w,h),new Uint8ClampedArray(a));
console.log({before,after,strand:[a[258],out[258]]});
