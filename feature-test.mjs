import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  const data = await p.evaluate(
    async (s) => {
      const img = new Image();
      img.src = s;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width * 2;
      c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      ctx.drawImage(img, img.width, 0);
      return c.toDataURL("image/jpeg", 0.96).split(",")[1];
    },
    "data:image/jpeg;base64," +
      fs.readFileSync(process.argv[2] || "/tmp/bn-person.jpg", "base64"),
  );
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "pair.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(data, "base64"),
    });
  p.setDefaultTimeout(8000);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("มาสก์");
  for (const [label, i] of [
    ["เลือกริมฝีปาก", 2],
    ["เลือกใบหน้า", 1],
  ]) {
    await tap(label);
    await tap("คนที่ " + i);
    await tap("แก้ไขมาสก์");
    const feather = p.getByRole("slider", { name: "ขอบฟุ้งมาสก์อัตโนมัติ" });
    const preview = () =>
      p.locator(".maskRail .marked canvas").evaluate((c) => c.toDataURL());
    const original = await preview();
    await feather.press("End");
    await p.waitForTimeout(250);
    assert.notEqual(await preview(), original);
    await tap("เสร็จสิ้น");
    await tap("แก้ไขมาสก์");
    assert.equal(await feather.inputValue(), "100");
    await feather.press("Home");
    await p.waitForTimeout(250);
    assert.equal(await preview(), original);
    await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
    await p.waitForTimeout(350);
    const box = await p.locator(".viewport > canvas").boundingBox();
    await p.touchscreen.tap(
      box.x + box.width * (i === 2 ? 0.75 : 0.25),
      box.y + box.height * 0.26,
    );
    await tap("ย้อนรอยล่าสุด");
    assert.ok(await p.getByRole("button", { name: "ย้อนรอยล่าสุด" }).isDisabled());
    await tap("เสร็จสิ้น");
    if (i === 2) await tap("เพิ่มมาสก์");
  }
  assert.equal(await p.locator(".maskRail>button").count(), 3);
  console.log("face, lips and brush OK");
} finally {
  await browser.close();
}
