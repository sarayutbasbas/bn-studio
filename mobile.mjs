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
  await p.locator("main[data-editing]").waitFor();
  await tap("สี");
  await tap("การเกลี่ย");
  await p.locator(".wheel").tap({ position: { x: 110, y: 80 } });
  await tap("เสร็จสิ้น");
  await tap("มิกซ์สี");
  await p.locator(".swatch").nth(3).tap();
  await tap("เสร็จสิ้น");
  await tap("แสง");
  await tap("เคิร์ฟ");
  await p.locator(".curve").tap({ position: { x: 75, y: 61 } });
  await tap("เสร็จสิ้น");
  await tap("ครอป");
  await tap("หมุนขวา");
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").height === 2048,
  );
  let box = await p.locator(".viewport > canvas").boundingBox();
  console.log(box);
  assert(box.height > box.width);
  await tap("ส่งออก");
  await tap("ตั้งค่าการส่งออก");
  await p.locator(".sheet select").first().selectOption("image/png");
  let download = p.waitForEvent("download");
  await tap("ดาวน์โหลดรูปภาพ");
  await (await download).saveAs("/tmp/bnmobile.png");
  console.log("mobile OK");
} finally {
  await b.close();
}
