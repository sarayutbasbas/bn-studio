import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir=mkdtempSync(tmpdir()+'/limits-')
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const usage=uri(readFileSync('usage.mjs','utf8').replace('./ai-storage.mjs',new URL('./ai-storage.mjs',import.meta.url).href).replaceAll('/usage/',dir+'/'))
const src=readFileSync('online-ai.mjs','utf8').replace('./ai-storage.mjs',new URL('./ai-storage.mjs',import.meta.url).href).replaceAll('/usage/',dir+'/').replace('./usage.mjs',usage).replace(/const \[key,code\] = .*;/,'const [key,code]=["mock","12345678901234567890"];').replace('if(process.env.VERCEL!=="1")createServer(edit)','export const server=createServer(edit)').replace('.listen(8080)','.listen(0,"127.0.0.1")')
const request=fetch;let calls=0
let auth;
global.fetch=async(url,options)=>{
  calls++;
  auth=options.headers.Authorization;
  if(auth==="Bearer sk-rejected")return Response.json({error:{code:"invalid_api_key"}},{status:401});
  return Response.json({usage:{total_tokens:123},usageMetadata:{totalTokenCount:123},data:[{b64_json:'YWJj'}],candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:'YWJj'}}]}}]})}
const {server}=await import(uri(src));await once(server,'listening')
try{
for(const provider of ['openai']){
 const url='http://127.0.0.1:'+server.address().port+'/api/edit?provider='+provider
 const device=()=>{
  const headers={'X-Studio-App':'settings','X-Studio-Tokens':'100','X-Studio-Daily':'5','X-Studio-Monthly':'30'}
  return async(path='',body)=>{
   const res=await request(url+path,{headers,method:body?'POST':'GET',body})
   if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
   return res
  }
 }
 const a=device(),b=device()
 const usage=async d=>(await (await d('&usage')).json()).quota
 const set=async(d,key)=>assert.equal((await d('&configure',key)).status,200)
 await set(a,'shared');await set(b,'shared')
 const photo=new FormData();photo.set('image',new Blob(['test'],{type:'image/jpeg'}));photo.set('prompt','test')
 assert.equal((await a('&usage','save')).status,200)
 assert.equal((await a('',photo)).status,200)
 assert.equal((await a('',photo)).status,429)
 assert.equal((await usage(a)).tokens,123)
 assert.equal((await usage(b)).tokens,0)
 await set(a,'shared');assert.equal((await usage(a)).today,1)
 if(provider==="openai"){
   await set(b,"Authorization: Bearer sk-FakeCase\u200b")
   assert.equal((await b("",photo)).status,200)
   assert.equal(auth,"Bearer sk-FakeCase")
   await set(b,"12345678901234567890")
   assert.equal((await b("",photo)).status,200)
   assert.equal(auth,"Bearer mock")
   await set(b,"12345678901234567891")
   const before=calls
   assert.equal((await b("",photo)).status,403)
   assert.equal(calls,before)
   await set(b,"sk-rejected")
   assert.equal((await b("",photo)).status,422)
   assert.equal((await usage(b)).today,0)
   assert.equal(calls,before+1)
 }
 await set(a,'different');await set(a,'shared');assert.equal((await usage(a)).tokens,0)
}
console.log("Independent shared-key accounts, tokens and rotation OK")
}finally{server.close();rmSync(dir,{recursive:true,force:true})}
