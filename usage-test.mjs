import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const dir=await mkdtemp(tmpdir()+"/studio-usage-");
try{
  const src=(await readFile("usage.mjs","utf8")).replace("./ai-storage.mjs",new URL("./ai-storage.mjs",import.meta.url).href).replaceAll("/usage/",dir+"/");
  const {totals,record,keyQuota}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
  await record(true,{input_tokens_details:{text_tokens:100,image_tokens:1000},output_tokens:1000});
  await record(false,{total_tokens:250});
  const data=await totals();
  assert.equal(data.priced,1);
  assert.equal(data.usd,.0385);
  assert.equal(data.tokens,1250);
  assert.deepEqual(await totals(),data);
  const test=(action,iso)=>keyQuota("openai","test",action,new Date(iso));
  const start="2026-12-30T16:59:00Z",next="2026-12-30T17:00:00Z";
  await test({daily:1,monthly:2},start);
  assert.equal((await test("reserve",start)).today,1);
  assert.equal(await test("reserve",start),null);
  assert.equal((await test("reserve",next)).thisMonth,2);
  await test({daily:5,monthly:2},next);
  assert.equal(await test("reserve",next),null);
  assert.equal((await test("reserve","2026-12-31T17:00:00Z")).thisMonth,1);
  assert.equal((await keyQuota("openai","other")).today,0);
  await keyQuota("openai","disabled",{daily:0,monthly:30});
  assert.equal(await keyQuota("openai","disabled","reserve"),null);
}finally{await rm(dir,{recursive:true})}
