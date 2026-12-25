import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const tap = (name) => btn(name).tap();
  await btn("เปรียบเทียบแบบเลื่อน").waitFor();
  await p.waitForTimeout(600);
  await p.mouse.dblclick(190,300);
  await p.locator(".resetZoom").waitFor();
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.locator(".split span").first().waitFor();
  await p.waitForTimeout(450);
  const fit=await p.locator(".resetZoom").boundingBox();
  for(const tag of await p.locator(".split span").all()){
    const box=await tag.boundingBox();
    console.log(await tag.textContent(),box.y,fit.y+fit.height);
    assert.ok(box.y>fit.y+fit.height && box.y+box.height<844);
  }
}finally{await browser.close()}
