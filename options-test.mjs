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
    await p.locator(".preset button").first().tap();
    await p.locator(".preset button").nth(1).tap();
    assert.equal(await p.locator(".preset [aria-pressed=true]").count(), 1);
    await tap("ยกเลิกพรีเซ็ต");
    assert.equal(await p.locator(".preset [aria-pressed=true]").count(), 0);
    await tap("ปรับแต่ง");
    await tap("แสง");
    assert.equal(await contrast.inputValue(), "100");
    await tap("พรีเซ็ต");
    const album = p.getByLabel("อัลบั้มพรีเซ็ต");
    assert.equal(await p.locator(".preset").count(), 28);
    await album.selectOption("ฟิล์ม");
    await tap("Amber 400");
    await tap("บันทึกพรีเซ็ต");
    await p.getByLabel("ชื่อพรีเซ็ต").fill("Test");
    await p.locator("dialog select").selectOption("+");
    await p.getByLabel("ชื่ออัลบั้ม").fill("Trip");
    await tap("บันทึก");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await album.selectOption("user:Trip");
    await tap("Test");
    await tap("โปรไฟล์ LUT");
    assert.ok(await p.getByText("นำเข้า .cube").isVisible());
    await tap("ปรับแต่ง");
    assert.equal(await p.locator(".tabs").getByText("โปรไฟล์ LUT").count(), 0);
    await tap("มาสก์");
    await tap("สร้างมาสก์");
    const current = p.locator(".maskRail .marked");
    await current.tap();
    await tap("เปลี่ยนชื่อ");
    await p.getByLabel("ชื่อมาสก์", { exact: true }).fill("Sky");
    await tap("บันทึก");
    await current.tap();
    await tap("ทำซ้ำและกลับ “Sky”");
    assert.equal(await p.locator(".maskRail>button").count(), 3);
    await current.tap();
    await tap("ซ่อน");
    await current.tap();
    await tap("แสดง");
    await current.tap();
    await tap("ลบ");
    assert.equal(await p.locator(".maskRail>button").count(), 2);
    await current.tap();
    assert.equal(
      await p
        .locator(".maskOptions button")
        .filter({ hasText: /เพิ่มไปยัง|ลบออกจาก/ })
        .count(),
      0,
    );
    await p.locator(".moreBackdrop").tap({ position: { x: 5, y: 5 } });
    if (!(await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).isVisible()))
      await tap("แก้ไขมาสก์");
    await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
    assert.equal(
      await p
        .locator(".brushModesRow").getByRole("button", { name: "ลบ", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    console.log(engine.name(), "albums and mask menu OK");
  } finally {
    await browser.close();
  }
}
