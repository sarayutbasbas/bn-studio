import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({viewport:{width:+process.argv[3]||390,height:844},isMobile:true,hasTouch:true});
page.setDefaultTimeout(3000);
await page.goto(process.env.STUDIO_URL||'http://localhost:9001');
await page.locator('input[type=file]').first().setInputFiles(process.argv[2]);
await page.locator('.veFilm canvas').waitFor();
for(const name of ['แสง','สี','โหนดสี','Color Match','เอฟเฟค','กันสั่น','เสียง','แปลงสี','สโคป','พรีเซ็ต','ครอป']){
if(name!=='แสง')await page.getByRole('button',{name,exact:true}).first().tap();
await page.waitForTimeout(350);
if(name==='Color Match'){await page.locator('.matchTools input').setInputFiles('public/Forest.jpg');await page.waitForTimeout(300)}
if(process.env.SCREENSHOTS)await page.screenshot({path:'/tmp/menu'+name+'.png'});
if(!['พรีเซ็ต','ครอป'].includes(name)){
  const finish=page.locator('.vePanel .finishSecondary').first();
  assert.equal((await finish.boundingBox()).height,32,name);
  for(const [selector,size] of [['.nodeActions button,.matchRun button,.matchTools button,.veAnalyze',40],['.toolSegments button',36],['.nodeList button:not(.nodeName)',36]]){
    const boxes=await page.locator('.vePanel '+selector).evaluateAll(els=>els.map(e=>[e.offsetWidth,e.offsetHeight]));
    for(const [w,h] of boxes)assert.equal(h,size,name+' '+selector);
  }
}
if(name==='โหนดสี'){
 const [add,copy]=await page.locator('.nodeActions button').evaluateAll(els=>els.map(e=>e.offsetWidth));
 assert.ok(Math.abs(add-copy)<=1);
}
if(name==='Color Match'){
 const run=page.locator('.matchRun button').last();
 const box=await run.boundingBox(),tabs=await page.locator('.veTabs').boundingBox();
 assert.ok(box.y+box.height<=tabs.y+1);
 assert.equal(await run.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(55, 109, 209)');
}
console.log(name,'OK');
if(name==='พรีเซ็ต')await page.getByLabel('ยกเลิกการเลือกพรีเซ็ต').tap();
}
}finally{await browser.close()}
