import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { once } from "node:events";
const request=global.fetch;
const source=readFileSync("online-ai.mjs","utf8").replace("./ai-storage.mjs",new URL("./ai-storage.mjs",import.meta.url).href)
 .replace('import {record,totals,keyQuota} from "./usage.mjs";','const record=async()=>{},totals=async()=>({}),keyQuota=async()=>({});')
 .replace(/const \[key,code\] = .*;/,'const [key,code]=["dummy","12345678901234567890"];')
 .replace('if(process.env.VERCEL!=="1")createServer(edit)',"export const server=createServer(edit)")
 .replace(".listen(8080)",'.listen(0,"127.0.0.1")');
const calls=[];
global.fetch=async(url,{headers,body})=>{
  calls.push({url,headers,body});
  if(url.endsWith("/responses")){
    const q=JSON.parse(body);
    assert.equal(q.input[0].content.length,2);
    assert.equal(q.store,false);
    const values=Object.fromEntries(q.text.format.schema.required.map(k=>[k,40]));
    return Response.json({output:[{content:[{type:"output_text",text:JSON.stringify(values)}]}]});
  }
  if(calls.length===4)return Response.json({error:{code:"insufficient_quota"}},{status:429});
  if(calls.length===5)return Response.json({error:{}},{status:429,headers:{"retry-after":"12.5"}});
  if(calls.length===6)return Response.json({error:{}},{status:401});
  if(calls.length===3)return Response.json({data:[]});
  return Response.json({data:[{b64_json:"YWJj"}]});
};
const {server}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
if(!server.listening)await once(server,"listening");
try{
  const body=new FormData();
  body.set("image",new Blob(["test"],{type:"image/jpeg"}),"a.jpg");
  body.set("prompt","light test");
  const send=(code="12345678901234567890")=>request("http://127.0.0.1:"+server.address().port,{method:"POST",headers:{"x-studio-code":code},body});
  assert.equal((await send("wrong")).status,403);
  assert.equal((await send()).headers.get("content-type"),"image/png");
  body.set("mode","flash");
  assert.equal(await (await send()).text(),"abc");
  assert.equal((await send()).status,422);
  const free=await send();
  assert.equal(free.status,429);
  assert.match(await free.text(),/เครดิต/);
  const rate=await send();
  assert.equal(rate.headers.get("retry-after"),"13");
  assert.match(await rate.text(),/13 วินาที/);
  assert.match(await (await send()).text(),/API key/);
  body.set("mode","people");
  assert.equal((await send()).status,400);
  body.set("mask",new Blob(["test-mask"],{type:"image/png"}),"mask.png");
  assert.equal((await send()).status,200);
  assert.equal(calls.length,7);
  assert.equal(calls[6].body.get("quality"),"medium");
  assert.equal(calls[6].body.get("output_format"),"jpeg");
  assert.equal(calls[1].body.has("quality"),false);
  assert.equal(await calls[6].body.get("mask").text(),"test-mask");
  for(const call of calls){
    assert.equal(call.url,"https://api.openai.com/v1/images/edits");
    assert.equal(call.headers.Authorization,"Bearer dummy");
    assert.equal(await call.body.get("image[]").text(),"test");
  }
  assert.equal(calls[0].body.get("model"),"gpt-image-2.5-sunburst");
  assert.equal(calls[1].body.get("model"),"gpt-image-2.5-flare");
  assert.match(calls[0].body.get("prompt"),/light test/);
  const prompt=calls[1].body.get("prompt");
  assert.match(prompt,/direct camera flash/);
  assert.match(prompt,/face, neck and hands/);
  assert.match(prompt,/Protect white fabric detail/);
  assert.match(prompt,/retain bokeh, color and lights/);
  assert.match(prompt,/exact visible teeth/);
  assert.match(prompt,/only the lashes visible in the source: same count, length, thickness, curl and darkness/);
  assert.match(prompt,/If unseen, keep invisible/);
  assert.match(prompt,/original cheek hue and saturation/);
  assert.match(prompt,/No added blush or lip tint/);
  assert.doesNotMatch(prompt,/eye catchlights|sheen on cheekbones/);
  assert.match(prompt,/Never add or whiten teeth/);
  assert.ok(prompt.length<750);
  body.set("mode","expand");
  body.delete("prompt");
  body.delete("mask");
  assert.equal((await send()).status,400);
  body.set("mask",new Blob(["test-mask"],{type:"image/png"}),"mask.png");
  assert.equal((await send()).status,200);
  assert.equal(calls.length,8);
  assert.match(calls[7].body.get("prompt"),/Outpaint/);
  assert.equal(await calls[7].body.get("mask").text(),"test-mask");
  body.set("mode","videoGrade");
  body.append("frame",body.get("image"));
  assert.equal((await (await send()).json()).exposure,1.25);
  body.append("frame","invalid");
  assert.equal((await send()).status,400);
  console.log("OpenAI mock OK");
}finally{server.close();global.fetch=request}
