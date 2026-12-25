import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(9000);
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (/ERROR|INVALID|WebGL:/.test(m.text()))
      console.log(m.text().slice(0, 200));
  });
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.waitForTimeout(1300);
  console.log((await p.locator("body").innerText()).slice(-550));
  await p.waitForFunction(
    () => document.querySelector(".viewport>canvas")?.width === 2048,
  );
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("แสง");
  const slider=p.getByRole("slider",{name:"การรับแสง"});
  await slider.press("End");

  await p.locator('header [aria-label="เพิ่มเติม"]').first().click();
  await tap("แสดง Perf Monitor");
  await p.waitForFunction(()=>document.querySelector('#photoMeter')?.textContent.includes('CPU'));
  await p.waitForTimeout(300);
  await slider.press("ArrowLeft");
  const value=await slider.inputValue();
  await p.waitForFunction(()=>document.querySelector('#photoMeter')?.textContent.includes("การรับแสง"));
  console.log(await p.locator('#photoMeter').textContent());
  await p.reload();
  await p.locator("header").waitFor();
  await tap("แสง");
  assert.equal(await slider.inputValue(),value);
  await p.locator('[title="กลับไปคลังภาพ"]').first().click();
  await p.reload();
  await p.locator("[data-tile]").first().waitFor();
  assert.equal(await p.evaluate(()=>localStorage.getItem('studio.photo.resume.v1')),null);
  console.log("Recovery passed");
}finally{await b.close()}
