import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir=mkdtempSync(tmpdir()+'/limits-')
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const usage=uri(readFileSync('usage.mjs','utf8').replace('./ai-storage.mjs',new URL('./ai-storage.mjs',import.meta.url).href).replaceAll('/usage/',dir+'/'))
const src=readFileSync('online-ai.mjs','utf8').replace('./ai-storage.mjs',new URL('./ai-storage.mjs',import.meta.url).href).replace('./usage.mjs',usage).replace(/const \[key,code\] = .*;/,'const [key,code]=["mock","12345678901234567890"];').replace('if(process.env.VERCEL!=="1")createServer(edit)','export const server=createServer(edit)').replace('.listen(8080)','.listen(0,"127.0.0.1")')
const request=fetch;let calls=0
global.fetch=async()=>{calls++;return Response.json({data:[{b64_json:'YWJj'}],candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:'YWJj'}}]}}]})}
const {server}=await import(uri(src));await once(server,'listening')
try{
for(const provider of ['openai']){
const url='http://127.0.0.1:'+server.address().port+'/api/edit?provider='+provider
const headers={'X-Studio-Code':'12345678901234567890','X-Studio-Daily':'1','X-Studio-Monthly':'2'}
assert.equal((await request(url+'&usage',{method:'POST',headers})).status,200)
const body=new FormData();body.set('image',new Blob(['test'],{type:'image/jpeg'}));body.set('prompt','test')
for(const status of [200,429])assert.equal((await request(url,{method:'POST',headers,body})).status,status)
}
assert.equal(calls,1);
const url='http://127.0.0.1:'+server.address().port+'/api/edit?provider=gemini'
assert.equal((await request(url)).status,400);
}finally{server.close();global.fetch=request;rmSync(dir,{recursive:true})}
