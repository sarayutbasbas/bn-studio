import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(4000);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/Dolomites.jpg");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await p.locator("main[data-editing]").waitFor();
    await tap("ประวัติการแก้ไข");
    await tap("แสง");
    assert.equal(await p.locator(".historyPanel").count(),0);
    await tap("ประวัติการแก้ไข");
    await tap("เวอร์ชัน");
    await tap("สี");
    assert.equal(await p.locator(".historyPanel").count(),0);
    await tap("แสง");
    const contrast = p.getByRole("slider", { name: "คอนทราสต์", exact: true });
    await contrast.press("End");
    await tap("ประวัติการแก้ไข");
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/head" + engine.name() + ".png" });
    await tap("ย้อนกลับ");
    assert.equal(await contrast.inputValue(), "0");
    await tap("ทำซ้ำ");
    assert.equal(await contrast.inputValue(), "100");
    await tap("เวอร์ชัน");
    await tap("เริ่มต้น");
    assert.equal(await contrast.inputValue(), "0");
    await tap("ประวัติการแก้ไข");
    await tap("ทำซ้ำ");
    await tap("รีเซ็ต");
    await tap("ยืนยัน");
    assert.equal(await contrast.inputValue(), "0");
    await tap("คลังภาพ");
    console.log(engine.name(), "OK");
  } finally {
    await b.close();
  }
}
