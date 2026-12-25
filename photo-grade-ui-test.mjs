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
  const pixel = async () => {
    await p.waitForTimeout(400);
    return p.locator(".viewport>canvas").evaluate((c) => {
      const t = document.createElement("canvas");
      t.width = t.height = 8;
      t.getContext("2d").drawImage(c, 0, 0, 8, 8);
      return t.toDataURL();
    });
  };
  await tap("สี");
  const initial = await pixel();
  await tap("วงล้อสี");
  await p.locator(".pcWheel").tap({ position: { x: 80, y: 40 } });
  const edited = await pixel();
  assert.notEqual(edited, initial);
  await tap("โหนดสี");
  await tap("เปิดปิดโหนด");
  assert.equal(await pixel(), initial);
  await tap("เปิดปิดโหนด");
  await tap("HSL");
  await p.locator(".pcSampler").tap();
  await p.locator(".pcSampler").waitFor({ state: "detached" });
  await tap("เคิร์ฟสี");
  await p.locator("svg.proGraph").tap({ position: { x: 80, y: 30 } });
  await tap("แปลงสี");
  await p.locator(".proColor select").first().selectOption("1");
  assert.notEqual(await pixel(), edited);
  await tap("Color Match");
  await p
    .locator(".photoColor input[type=file]")
    .setInputFiles("public/Alps.jpg");
  await p
    .getByText("ความเข้ม Color Match", { exact: false })
    .first()
    .waitFor({ timeout: 35000 });
  console.log("wheels, bypass, HSL, curves, Sony, match OK");
  await tap("วัดผล");
  await p.locator(".photoColor small").waitFor();
  await tap("จับคู่จุด");
  for(let j=0;j<2;j++)await p.locator(".matchPicker canvas").first().tap();
  await p.locator(".pcPair").waitFor();
  const matched=await pixel();
  await tap("แยก 6 โหนด");
  await p.getByText(/Skin Protection/).first().waitFor({state:"attached"});
  assert.equal(await pixel(),matched);
  console.log("score, point, 6 nodes OK");
  await p.screenshot({ path: "/tmp/grade151.png" });
} finally {
  await b.close();
}
