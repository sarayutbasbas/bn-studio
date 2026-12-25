import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]+'package.json');
  const stats=await page.evaluate(async()=>{
    const {defaults,renderer}=await import('/engine.ts');
    const img=new OffscreenCanvas(512,384);
    img.getContext('2d').fillRect(0,0,512,384);
    const out=document.createElement('canvas'),draw=renderer(out,true);
    const gl=out.getContext('webgl2');
    let area=0,calls=0;
    const upload=gl.texSubImage2D.bind(gl),render=gl.drawArrays.bind(gl);
    gl.texSubImage2D=(...args)=>{
      if(args.length===9 && args[8] instanceof OffscreenCanvas)area+=args[4]*args[5];
      upload(...args);
    };
    gl.drawArrays=(...args)=>{calls++;render(...args)};
    const first=[.32,.42];
    function paint(points,target=out,renderMask=draw){
      const brush={kind:'brush',points,radius:10,flow:100,soft:20};
      renderMask(img,{...defaults,masks:[{opacity:100,strokes:[brush]}]},null,0,false,-1,384);
      return target.toDataURL();
    }
    const initial=paint([first]);
    calls=0;
    const points=[first,[.41,.47]];
    const next=paint(points);
    const cachedCalls=calls;
    const fresh=document.createElement("canvas");
    const expected=paint(points,fresh,renderer(fresh,true));
    return {area,cachedCalls,changed:initial!==next,equal:next===expected,error:gl.getError()};
  });
  console.log(stats);
  assert.ok(stats.area>0 && stats.area<384*288);
  assert.ok(stats.changed && stats.equal && !stats.error && stats.cachedCalls===1);
}finally{
  await browser.close();
  await server.close();
}
