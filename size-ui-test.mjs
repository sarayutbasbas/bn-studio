import { webkit } from "playwright";
import assert from "node:assert/strict";
const b = await webkit.launch();
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  p.on("pageerror", console.error);
  p.setDefaultTimeout(8500);
  const waiters = [];
  await p.route("**/api/edit*", async (r) => {
    await new Promise((resolve) => waiters.push(resolve));
    await r.fulfill({
      json: {
        quota: {
          daily: 30,
          monthly: 300,
          today: 3,
          thisMonth: 42,
          tokenLimit: 50000,
          tokens: 9740,
          unknown: 0,
          flash: 28,
          edit: 14,
        },
      },
    });
  });
  await p.goto(process.env.TEST_URL || "http://localhost:9001");
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const closeStyle=()=>p.locator(".popupClose:visible").evaluate(b=>{
    const c=getComputedStyle(b);
    return [c.width,c.height,c.borderRadius,c.backgroundColor,c.border,c.outlineStyle,getComputedStyle(b.querySelector("svg")).width];
  });
  await tap("ตั้งค่า AI");
  const ref=await closeStyle();
  assert.deepEqual(ref.slice(0,3),["36px","36px","50%"]);
  await p.locator(".aiSkeleton").waitFor();
  assert.equal(await p.locator(".aiField").count(), 0);
  while (!waiters.length) await p.waitForTimeout(10);
  waiters.shift()();
  await p.locator(".aiBalance").waitFor();
  await p.screenshot({ path: "/tmp/ai66.png" });
  await tap("อัปเดตยอด");
  while (!waiters.length) await p.waitForTimeout(10);
  assert.ok(await p.locator(".aiBalance").isVisible());
  waiters.shift()();
  await tap("ปิดการตั้งค่า");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(["public/Dolomites.jpg", "public/Forest.jpg"]);
  await p.locator(".photoBytes").first().waitFor();
  const summary = await p.locator(".photoBytes").allTextContents();
  assert.equal(summary.length, 2);
  for (const size of summary) assert.match(size, /KB|MB/);
  await p.screenshot({ path: "/tmp/library66.png" });
  await p.reload();
  await p.locator(".photoBytes").first().waitFor();
  assert.deepEqual(await p.locator(".photoBytes").allTextContents(), summary);
  assert.equal(await p.locator(".photoEdited").count(),0);
  await p.locator(".photoRow button").first().tap();
  await tap("แสง");
  await p.getByRole("slider",{name:"การรับแสง",exact:true}).fill("0.5");
  await tap("สี");
  await p.getByRole("slider",{name:"อุณหภูมิ",exact:true}).fill("25");
  await tap("แสง");
  const resetLight=p.getByRole("button",{name:"รีเซ็ตแสง",exact:true});
  await resetLight.tap();
  await p.locator(".editorDialog").getByText("ยกเลิก").tap();
  assert.equal(await p.getByRole("slider",{name:"การรับแสง",exact:true}).inputValue(),"0.5");
  await resetLight.tap();
  await p.locator(".editorDialog").getByText("รีเซ็ต",{exact:true}).tap();
  await resetLight.waitFor({state:"detached"});
  assert.equal(await p.getByRole("slider",{name:"การรับแสง",exact:true}).inputValue(),"0");
  await tap("สี");
  assert.equal(await p.getByRole("slider",{name:"อุณหภูมิ",exact:true}).inputValue(),"25");
  await tap("คลังภาพ");
  await p.locator(".photoEdited").waitFor();
  await p.reload();
  await p.locator(".photoEdited").waitFor();
  assert.equal(await p.locator(".photoEdited").count(),1);
  const editedSizes=await p.locator(".photoBytes").allTextContents();
  await tap("เลือกภาพ");
  assert.equal(await p.getByRole("button",{name:"About"}).count(),0);
  const tile = p.locator(".photoRow button:has(.photoEdited)");
  await tile.tap();
  assert.deepEqual(await p.locator(".photoBytes").allTextContents(), editedSizes);
  const check = await tile.locator(".photoCheck").boundingBox();
  const pencil = await tile.locator(".photoEdited").boundingBox();
  assert.equal(pencil.width,18);
  assert.equal(pencil.height,18);
  assert.ok(pencil.x+pencil.width<check.x && pencil.y===check.y);
  const size = await tile.locator(".photoBytes").boundingBox();
  assert.ok(check.y + check.height < size.y);
  await tile.tap();
  assert.deepEqual(await p.locator(".photoBytes").allTextContents(), editedSizes);
  await tap("ยกเลิกการเลือก");
  await tap("เรียงรูป");
  assert.deepEqual(await closeStyle(),ref);
  await tap("ปิด");
  await tap("About");
  assert.deepEqual(await closeStyle(),ref);
  await p.locator(".largestPhotos").waitFor();
  console.log(await p.locator(".usageBox").first().innerText(), summary);
} finally {
  await b.close();
}
