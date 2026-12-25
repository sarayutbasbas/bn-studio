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
  const show=(photoNodes)=>{preview(source,{...defaults,photoNodes});return pixel(screen)};
  const start=show([]);
  const nodes=[{wheelLX:50},{wheelMV:42},{wheelGX:50},{wheelOY:20},{recoverLights:90},{proInput:1,proGamut:2,proOutput:1},{proK0:70},{proPicked:1,proHue:15,proSat:55,proLight:50,proBoost:50},matchGrade(source,ref,[])].map(global=>({global}));
  const effects=nodes.map(n=>show([n])!==start);
  const skin=show([{global:{temp:85,protectSkin:100}}])!==show([{global:{temp:85}}]);
  const view=show(nodes);render(source,{...defaults,photoNodes:nodes});
  return {effects,skin,exportEqual:view===pixel(output),restored:start===show([])};
 });
 console.log(result);
 assert.ok(result.effects.every(Boolean)&&result.skin&&result.exportEqual&&result.restored);
}finally{await browser.close();await server.close()}
