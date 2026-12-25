import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  const data = await p.evaluate(
    async (s) => {
      const img = new Image();
      img.src = s;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width * 2;
      c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      ctx.drawImage(img, img.width, 0);
      return c.toDataURL("image/jpeg", 0.96).split(",")[1];
    },
    "data:image/jpeg;base64," +
      fs.readFileSync(process.argv[2] || "/tmp/bn-person.jpg", "base64"),
  );
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "pair.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(data, "base64"),
    });
  await p.getByRole("button", { name: "Beauty", exact: true }).tap();
  await p
    .locator(".beautyLoading")
    .waitFor({ timeout: 4000 })
    .catch(() => {});
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  console.log(await p.locator("body").innerText());
  const faces = p.locator(".faceChoices button");
  assert.equal(await faces.count(), 2);
  const view = () => p.locator(".viewport > canvas").evaluate(c => {
    const matrix = new DOMMatrix(getComputedStyle(c).transform);
    return { zoom: matrix.a, x: matrix.e };
  });
  await p.locator(".resetZoom").waitFor();
  const left = await view();
  assert.ok(left.zoom > 1 && left.x > 0);
  await p.locator(".resetZoom").tap();
  await faces.first().tap();
  assert.equal((await view()).zoom, 1);
  await faces.nth(1).tap();
  const right = await view();
  assert.ok(right.zoom > 1 && right.x < 0);
  await faces.first().tap();
  assert.deepEqual(await view(), left);
  console.log("Face zoom OK", left, right);
  const tap = name => p.getByRole("button", { name, exact: true }).first().tap({timeout: 4000});
  const tabs=p.locator(".beautyTabs");
  assert.ok(await tabs.evaluate(el=>el.scrollWidth>el.clientWidth));
  const firstTab=await tabs.getByRole("button",{name:"เรียบเนียน"}).boundingBox();
  await tap("เรียบเนียน");
  assert.equal(await faces.count(),0);
  assert.equal((await tabs.getByRole("button",{name:"เรียบเนียน"}).boundingBox()).y,firstTab.y);
  await tap("เสร็จสิ้น");
  await faces.first().waitFor();
  assert.equal(await faces.count(),2);
  async function compareHalves() {
    return p.locator(".viewport > canvas").evaluate(c=>{
      const b=document.createElement("canvas");
      b.width=c.width; b.height=c.height;
      const ctx=b.getContext("2d");
      ctx.drawImage(c,0,0);
      const pixels=ctx.getImageData(0,0,b.width,b.height).data;
      const prev=window.lastPixels||pixels;
      const diff=[0,0];
      for(let i=0;i<pixels.length;i+=4){
        const side=(i/4)%b.width<b.width/2?0:1;
        for(let j=0;j<3;j++)diff[side]+=Math.abs(pixels[i+j]-prev[i+j]);
      }
      window.lastPixels=pixels;
      return diff.map(d=>d*2/(3*b.width*b.height));
    });
  }
  async function halves() {
    await p.waitForTimeout(400);
    return p.locator(".viewport > canvas").evaluate((c) =>
      [0, 1].map((i) => {
        let b = document.createElement("canvas");
        b.width = c.width / 2;
        b.height = c.height;
        b.getContext("2d").drawImage(c, -i * b.width, 0);
        return b.toDataURL().length;
      }),
    );
  }
  await p.getByRole("button", { name: "โทน", exact: true }).tap();
  await p.getByRole("button", { name: "ความสว่างผิว", exact: true }).tap();
  const baseline = await halves();
  await p.getByRole("slider", { name: "ความสว่างผิว" }).press("End");
  const first = await halves();
  await p.getByRole("button", { name: "เสร็จสิ้น" }).tap();
  await faces.nth(1).tap();
  const second = await halves();
  console.log({ baseline, first, second });
  assert.notEqual(first[0], baseline[0]);
  assert.equal(first[1], baseline[1]);
  assert.deepEqual(second, first);
  await compareHalves();
  await tap("ผม");
  await tap("ผม สี 6");
  const dyedRight = await halves();
  console.log({dyedRight});
  const diffRight=await compareHalves();
  console.log({diffRight});
  assert.ok(diffRight[0]<0.05 && diffRight[1]>0.1);
  assert.notEqual(dyedRight[1], first[1]);
  await tap("เสร็จสิ้น");
  await faces.first().tap();
  await tap("ผม");
  assert.equal(await p.getByRole("button",{name:"ไม่ใช้สี",exact:true}).getAttribute("aria-pressed"),"true");
  await tap("ผม สี 5");
  const dyedBoth = await halves();
  console.log({dyedBoth});
  assert.notEqual(dyedBoth[0], dyedRight[0]);
  const diffLeft=await compareHalves();
  console.log({diffLeft});
  assert.ok(diffLeft[1]<0.05 && diffLeft[0]>0.1);
  await tap("เสร็จสิ้น");
  await faces.nth(1).tap();
  assert.deepEqual(await halves(),dyedBoth);
  await tap("ส่งออก");
  const download=p.waitForEvent("download",{timeout:15000});
  await tap("บันทึกลงในอุปกรณ์");
  const output=await (await download).path();
  const delta=await p.evaluate(async url=>{
    const img=new Image();img.src=url;await img.decode();
    const c=document.createElement("canvas");
    c.width=img.width/2;c.height=img.height;
    const ctx=c.getContext("2d");
    ctx.drawImage(img,0,0);
    const left=ctx.getImageData(0,0,c.width,c.height).data;
    ctx.drawImage(img,-c.width,0);
    const right=ctx.getImageData(0,0,c.width,c.height).data;
    let sum=0;
    for(let i=0;i<left.length;i+=4)sum+=left[i+2]-left[i]-right[i+2]+right[i];
    return 4*sum/left.length;
  },"data:image/jpeg;base64,"+fs.readFileSync(output,"base64"));
  console.log("Export blue vs orange",delta);
  assert.ok(delta>0.5);
  await p.getByRole("button",{name:"เสร็จสิ้น",exact:true}).last().tap();
  await tap("ครอป");
  await tap("TikTok");
  await p.waitForTimeout(350);
  const rect = await p.locator(".cropFrame").boundingBox();
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+165,y,{steps:5});
  await p.mouse.up();
  await tap("ใช้การครอป");
  await p.evaluate(() => {
    window.rescanned = false;
    new MutationObserver(() => {
      if (document.querySelector(".beautyLoading")) window.rescanned = true;
    }).observe(document.body,{childList:true,subtree:true});
  });
  await tap("Beauty");
  await p.getByText("ตรวจจับอีกครั้ง").waitFor({timeout:5000});
  assert.equal(await faces.count(),1);
  await tap("ครอป");
  await tap("ต้นฉบับ");
  await tap("ใช้การครอป");
  await tap("Beauty");
  await faces.nth(1).waitFor({timeout:4000});
  assert.equal(await p.evaluate(()=>window.rescanned),false);
  console.log("Crop and restore without rescan OK");
  await p.waitForTimeout(450);
  const restored = await halves();
  await p.reload();
  await p.locator("[data-tile]").first().tap();
  await tap("Beauty");
  await faces.nth(1).waitFor({timeout:4000});
  assert.deepEqual(await halves(),restored);
  for(const [index,shade] of [[0,5],[1,6]]){
    await faces.nth(index).tap();
    await tap("ผม");
    assert.equal(await p.getByRole("button",{name:"ผม สี "+shade,exact:true}).getAttribute("aria-pressed"),"true");
    await tap("เสร็จสิ้น");
  }
  console.log("Both hair colours persisted");
} finally {
  await browser.close();
}
