import assert from "node:assert/strict";
import {sourceShading} from "./FaceLight.ts";
const n=192, mesh=new Uint8Array(n*n*4).fill(255), rgba=new Uint8ClampedArray(mesh.length);
for(let i=0;i<n*n;i++){
  const v=i%n<96?80:180;
  rgba.set([v,v,v,255],i*4);
}
const m=sourceShading(mesh,rgba,130/255);
const at=(x,y)=>m[(y*32+x)*4];
assert.ok(at(6,16)<128 && at(25,16)>128);
assert.ok(at(15,16)>at(6,16) && at(16,16)<at(25,16));
const flat=sourceShading(mesh,rgba.fill(255),.5);
assert.equal(flat[1],0);
console.log('Shadow transition', [6,15,16,25].map(x=>at(x,16)));
