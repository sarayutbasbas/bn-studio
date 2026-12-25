import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage();
 await page.goto(server.resolvedUrls.local[0]+'package.json');
 const result=await page.evaluate(async()=>{
  const {defaults,renderer}=await import('/engine.ts');
  const {matchGrade}=await import('/colorMatch.ts');
  const source=document.createElement('canvas');
  source.width=320;source.height=240;
  const ctx=source.getContext('2d');
  const grad=ctx.createLinearGradient(0,0,320,240);
  grad.addColorStop(0,'#301b13');grad.addColorStop(.5,'#cf7758');grad.addColorStop(1,'#fff');
  ctx.fillStyle=grad;ctx.fillRect(0,0,320,240);
  const ref=document.createElement('canvas');
  ref.getContext('2d').fillStyle='#5c8461';ref.getContext('2d').fillRect(0,0,300,150);
  const screen=document.createElement('canvas'),output=new OffscreenCanvas(1,1);
  const preview=renderer(screen,true),render=renderer(output);
  const pixel=(canvas)=>{const c=document.createElement('canvas');c.width=320;c.height=240;c.getContext('2d').drawImage(canvas,0,0);return c.toDataURL()};
  for(let x=0;x<320;x+=6){ctx.fillStyle=x%12?'#fff':'#df937d';ctx.fillRect(x,0,2,240)}
  const portrait={facePoints:[[.5,.93],[.36,.39],[.64,.39],[.5,.7],[.17,.5],[.83,.5],[.5,.1],[.5,.55]]};
  const show=opts=>{preview(source,{...defaults,portrait,...opts});return pixel(screen)};
  const start=show({});
  const keys="poreSmooth shineCut evenSkin eyeClarity underEye faceFill faceSide faceUp".split(" ");
  const effects=keys.filter(k=>show({[k]:80})===start);
  const opts={faceFill:65,portrait:{...portrait,index:0,faces:[portrait,{facePoints:portrait.facePoints.map(([x,y])=>[x+.4,y])}]},otherFaces:{1:{smoothSkin:35}}};
  const view=show(opts);
  render(source,{...defaults,...opts});
  return {effects,exportEqual:view===pixel(output),restored:start===show({}),independent:view===show({...opts,otherFaces:{1:{smoothSkin:35,faceFill:0}}})};
 });
 console.log(result);
 if(result.effects.length||!result.exportEqual||!result.restored||!result.independent)throw Error("Portrait regression");
}finally{await browser.close();await server.close()}
