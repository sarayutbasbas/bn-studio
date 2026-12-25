import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(4500);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/Dolomites.jpg");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    assert.equal(await p.locator('[aria-label="เต็มจอ"]').count(), 0);
    await p.locator("main[data-editing]").waitFor();
    await tap("แสง");
    const contrast = p.getByRole("slider", { name: "คอนทราสต์" });
    await contrast.press("End");
    await tap("พรีเซ็ต");
    const hash = async () => {
      await p.waitForTimeout(450);
      return p
        .locator(".viewport > canvas")
        .evaluate((c) => c.toDataURL().length);
    };
    const base = await hash();
    await tap("คลาสสิก");
    await tap("Alpine Film");
    const amount = p.getByRole("slider", { name: "จำนวน" });
    assert.equal(await amount.count(),0);
    await tap("Alpine Film");
    assert.equal(await amount.inputValue(), "100");
    const full = await hash();
    await p.screenshot({ path: "/tmp/bn-strength.png" });
    await amount.press("Home");
    assert.equal(await hash(), base);
    await amount.press("End");
    assert.equal(await amount.inputValue(),"200");
    assert.notEqual(await hash(),full);
    const range = p.locator(".activePreset .rangeTrack");
    const r = await range.boundingBox();
    await p.mouse.move(r.x + r.width - 9, r.y + r.height / 2);
    await p.mouse.down();
    await p.mouse.move(r.x + 9 + (r.width-18) / 4, r.y + r.height / 2, { steps: 6 });
    await p.mouse.up();
    assert.equal(await amount.inputValue(), "50");
    const half = await hash();
    assert.ok(half !== full && half !== base);
    await tap("กลับไปยังพรีเซ็ต");
    assert.equal(await amount.count(),0);
    await tap("Alpine Film");
    assert.equal(await amount.inputValue(),"50");
    await tap("ใช้พรีเซ็ต");
    await tap("คลังภาพ");
    await p.waitForTimeout(500);
    await p.reload();
    await p.locator("[data-tile]").first().tap();
    await tap("พรีเซ็ต");
    await tap("คลาสสิก");
    await tap("Alpine Film");
    assert.equal(await amount.inputValue(), "50");
    assert.equal(await hash(), half);
    await amount.press("Home");
    await tap("ใช้พรีเซ็ต");
    assert.equal(await hash(), base);
    await tap("พรีเซ็ต");
    await tap("คลาสสิก");
    await tap("Alpine Film");
    await tap("กลับไปยังรายการพรีเซ็ต");
    await tap("ของคุณ");
    await tap("บันทึกพรีเซ็ต");
    await p.getByLabel("ชื่อพรีเซ็ต").fill("My Film");
    await tap("บันทึก");
    await tap("My Film");
    await tap("My Film");
    assert.equal(await hash(), full);
    await amount.press("Home");
    assert.equal(await hash(), base);
    await amount.press("End");
    assert.equal(await amount.inputValue(),"200");
    assert.notEqual(await hash(),full);
    console.log(engine.name(), "built-in and saved strength OK");
  } finally {
    await browser.close();
  }
}
