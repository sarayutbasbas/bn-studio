import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.argv.includes("--webkit")
  ? webkit.launch()
  : chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    }));
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 400));
  });
  p.setDefaultTimeout(9000);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("main[data-editing]").waitFor();
  await tap("สี");
  assert.equal(await p.getByText("สมดุลแสงสีขาว").count(), 0);
  await tap("เบลอ");
  assert.equal(await p.locator(".lensPanel .lensToolbar").count(),0);
  const tabs=p.locator(".secondaryTabs");
  assert.deepEqual(await tabs.locator("button").allTextContents(),["แสง","สี","รายละเอียด","แฟลช","เอฟเฟค","พื้นผิว","เบลอ","เอฟเฟคเบลอ"]);
  for (const width of [320,390,440]) {
    await p.setViewportSize({width,height:844});
    const dims=await tabs.evaluate(el=>[el.scrollWidth,el.clientWidth,el.firstElementChild.getBoundingClientRect().left,innerWidth-el.lastElementChild.getBoundingClientRect().right]);
    console.log(width,dims);
    if(width===320)assert.ok(dims[0]>dims[1]);
    if(dims[0]===dims[1])assert.ok(Math.abs(dims[2]-dims[3])<1);
  }
  await p.setViewportSize({width:390,height:844});
  await p.waitForTimeout(320);
  await p.screenshot({path:"/tmp/adjust105.png"});
  await tap("เอฟเฟคเบลอ");
  const off=p.locator('.blurFilters > button');
  await off.locator('svg.lucide-ban').waitFor();
  const tile=p.locator('.blurFilters .surfaceStrip button').first();
  await p.waitForTimeout(320);
  await p.screenshot({path:"/tmp/effects105.png"});
  const box=await tile.boundingBox(),none=await off.boundingBox();
  assert.equal(box.width,none.width);
  assert.equal(box.height,none.height);
  assert.ok(Math.abs(box.width/box.height-0.8)<0.01);
  const slider = p.getByRole("slider", { name: "ปริมาณความเบลอ" });
  const hash = async () => {
    await p.waitForTimeout(550);
    return p.locator(".viewport>canvas").evaluate((c) => c.toDataURL().length);
  };
  const start = await hash();
  const results = new Set([start]);
  for (const name of ["Cinematic", "ภาพไหว", "ซูม", "หมุน", "ฟุ้งนุ่ม"]) {
    await tap(name);
    results.add(await hash());
    const current=await tile.boundingBox();
    assert.ok(Math.abs(current.y-box.y)<2, JSON.stringify({name,current,box}));
    assert.ok((await p.locator(".lensPanel .slider").first().boundingBox()).y < current.y);
    if (name === "Cinematic") {
      await p.screenshot({ path: "/tmp/blurfilm.png" });
      await p.getByRole("slider", { name: "ทิศทาง" }).press("End");
      results.add(await hash());
    }
    assert.equal(await p.locator(".busy").count(), 0);
  }
  console.log(results);
  assert.equal(results.size, 7);
  await tap("ไม่เบลอ");
  assert.equal(await hash(), start);
  await tap("ฟุ้งนุ่ม");
  await slider.press("Home");
  assert.equal(await hash(), start);
  await slider.press("End");
  const final = await hash();
  assert.equal(await p.locator(".lensPanel .lensToolbar").count(),0);
  await tap("เสร็จสิ้น");
  assert.equal(await hash(), final);
  const record = async store => p.evaluate(async store => {
    const db = await new Promise(resolve => {
      const req = indexedDB.open("StudioBN");
      req.onsuccess = () => resolve(req.result);
    });
    const req = db.transaction(store).objectStore(store).getAll();
    db.close();
    return new Promise(resolve => {req.onsuccess = () => resolve(req.result[0]);});
  },store);
  const blur = a => [a.blurPower, a.blurFilter, a.blurAngle, a.blur];
  const expected = blur((await record("edits")).a);
  assert.ok(expected[0] > 0 && expected[1] > 0 && !expected[3]);
  await tap("พรีเซ็ต");
  await tap("คลาสสิก");
  for (const name of ["Alpine Film", "Golden Hour"]) {
    await tap(name);
    await p.waitForTimeout(300);
    const {a} = await record("edits");
    assert.equal(a.appliedPreset,name);
    assert.deepEqual(blur(a),expected);
  }
  await tap("Golden Hour");
  const amount = p.getByRole("slider",{name:"จำนวน"});
  await amount.press("Home");
  assert.equal(await hash(), final);
  await amount.press("End");
  await tap("กลับไปยังพรีเซ็ต");
  await tap("กลับไปยังรายการพรีเซ็ต");
  await tap("ของคุณ");
  await tap("บันทึกพรีเซ็ต");
  await p.getByLabel("ชื่อพรีเซ็ต").fill("Warm");
  await tap("บันทึก");
  await tap("Warm");
  await tap("ใช้พรีเซ็ต");
  await p.waitForTimeout(400);
  const {settings} = await record("presets");
  assert.ok(settings.temp);
  assert.ok(!Object.keys(settings).some(k=>/^(blur|lens|surface|crop|portrait|masks|spots)/.test(k)));
  assert.deepEqual(blur((await record("edits")).a),expected);
  console.log("Blur preserved across preset changes, amount and saved presets",expected);
} finally {
  await browser.close();
}
