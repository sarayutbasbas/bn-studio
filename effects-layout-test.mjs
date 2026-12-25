import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(6000);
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
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: "/tmp/bnfx-" + name + ".png" });
  };
  const pixel = async () => {
    await p.waitForTimeout(350);
    return p.locator(".viewport>canvas").evaluate((c) => c.toDataURL().length);
  };
  await tap("เอฟเฟค");
  const row=p.locator('.effectTabs:visible').first();
  for(const width of [320,375,390,430]){
    await p.setViewportSize({width,height:844});
    await p.waitForTimeout(250);
    const metrics=await row.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const buttons=[...el.querySelectorAll("button")];
      return {left:r.left,right:innerWidth-r.right,background:getComputedStyle(el).backgroundColor,
        widths:buttons.map(b=>b.offsetWidth),overflow:buttons.some(b=>b.scrollWidth>b.clientWidth+1)};
    });
    console.log(width,metrics);
    assert.ok(Math.abs(metrics.left-metrics.right)<1);
    assert.equal(metrics.background,"rgba(0, 0, 0, 0)");
    assert.equal(metrics.overflow,false);
    assert.equal(metrics.widths.length,4);
    assert.ok(Math.max(...metrics.widths)-Math.min(...metrics.widths)<=1);
  }
  await tap("พื้นผิว");
  await p.locator(".surfaceRow button").first().waitFor();
} finally {await b.close()}
