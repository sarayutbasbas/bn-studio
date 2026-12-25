import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(5000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  const ready = () =>
    p.waitForFunction(
      () =>
        document.querySelector(".viewport > canvas")?.width > 300 &&
        !document.querySelector(".busy"),
    );
  await ready();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const s = p.getByRole("slider", { name: "การรับแสง", exact: true }).first();
  await s.press("End");
  await tap("เพิ่มเติม");
  await p.screenshot({ path: "/tmp/bnm.png" });
  await tap("คัดลอกพรีเซ็ต");
  await tap("คลังภาพ");
  await p.locator("input[type=file]").first().setInputFiles("public/Alps.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").textContent === "Alps.jpg",
  );
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  assert.equal(await s.inputValue(), "5");
  await tap("ประวัติการแก้ไข");
  await tap("ย้อนกลับ");
  await p.keyboard.press("Escape");
  assert.equal(await s.inputValue(), "0");
  await tap("เพิ่มเติม");
  await Promise.all([p.waitForEvent("load"), tap("รีเฟรช")]);
  await p.locator("[data-tile]").first().tap();
  await ready();
  await p.evaluate(() => {
    window.ext = document
      .querySelector(".viewport > canvas")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context");
    ext.loseContext();
  });
  await p.waitForSelector(".recoverApp");
  await p.evaluate(() => ext.restoreContext());
  await p.waitForSelector(".recoverApp", { state: "detached" });
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  assert.equal(await s.inputValue(), "5");
  console.log("more OK");
} finally {
  await b.close();
}
