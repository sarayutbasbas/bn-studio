import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,serviceWorkers:"block",
    hasTouch: true,
  });
  p.setDefaultTimeout(30000);
  const outbound=[];
  p.on("request",r=>{if(/^https?:/.test(r.url()) && new URL(r.url()).hostname!=="localhost")outbound.push(r.url())});
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/bnb-" + name + ".png" });
  };
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bn-person.jpg",
  );
  await p.locator("main[data-editing]").waitFor();
  const provider="OpenAI";
  const endpoint="**/api/edit?provider=openai";
  await p.route(endpoint,route=>route.fulfill({status:503}),{times:1});
  await tap("เพิ่มเติม");
  await tap("แต่งภาพด้วย "+provider);
  const dialog=p.locator(".onlineEdit");
  await dialog.getByRole("alert").waitFor();
  console.log(await dialog.innerText());
  let count=0;
  await p.route(endpoint,async route=>{
    const req=route.request();
    if(req.method()==="GET")return route.fulfill({body:"ready"});
    count++;
    assert.match(req.headers()["content-type"],/multipart\/form-data/);
    assert.equal(req.headers()["x-studio-app"],"settings");
    return route.fulfill({path:"/tmp/bn-person.jpg",contentType:"image/jpeg"});
  });
  await tap("ลองอีกครั้ง");
  await dialog.locator("textarea").waitFor();
  await tap("แก้ย้อนแสง");
  assert.equal(count,0);
  await tap("ส่งให้ "+provider+" แต่งภาพ");
  await tap("ดูก่อนแต่ง");
  await tap("ดูผล AI");
  await tap("บันทึกเป็นรูปใหม่");
  await p.waitForFunction(()=>document.querySelector(".filename").innerText.startsWith("StudioBN-AI-"));
  assert.equal(count,1);
  assert.deepEqual(outbound,[]);
  console.log("Mock online edit OK");
}finally{await b.close()}
