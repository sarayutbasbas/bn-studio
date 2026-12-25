import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]+'package.json');
  const sizes=await page.evaluate(async()=>{
    const {decodePhoto}=await import('/photoMemory.ts');
    const photo=new OffscreenCanvas(6192,4128);
    const ctx=photo.getContext('2d');
    for(let y=0;y<4128;y+=10){ctx.fillStyle=y%20?'#df3856':'#fcda99';ctx.fillRect(0,y,6192,10)}
    const jpeg=await photo.convertToBlob({type:'image/jpeg'});
    photo.width=1;
    const result=[];
    for(const mode of ['open','thumbnail']){
      const {img,width,height}=await decodePhoto(jpeg,mode);
      result.push([width,height,img.width,img.height]);img.close();
    }
    return result;
  });
  console.log(sizes);
  assert.equal(sizes[0][0],6192);
  assert.equal(sizes[0][1],4128);
  assert.ok(sizes[0][2]<=2048);
  assert.equal(sizes[1][2],260);
}finally{await browser.close();await server.close()}
