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
    const portrait = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 800;
      c.height = 1600;
      c.getContext("2d").fillRect(0, 0, 800, 1600);
      return c.toDataURL().split(",")[1];
    });
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "portrait.png",
        mimeType: "image/png",
        buffer: Buffer.from(portrait, "base64"),
      });
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    const c = p.locator(".viewport > canvas");
    await tap("ปรับแต่ง");
    await c.tap();
    assert.equal(await p.locator("[data-clean]").count(), 0);
    await tap("ส่งออก");
    assert.equal(
      (await p.locator(".sheetHead button").first().boundingBox()).width,
      44,
    );
    await tap("ตั้งค่าการส่งออก");
    assert.equal(
      await p
        .locator(".sheetHead + .exportInfo")
        .evaluate((el) => getComputedStyle(el).borderTopWidth),
      "0px",
    );
    await p.locator(".exportSheet .sheetHead button").first().tap();
    await tap("ปิด");
    await tap("ปรับแต่ง");
    await tap("แสง");
    await p.waitForTimeout(400);
    await c.tap();
    // The single-tap delay precedes a separate canvas transition.
    await p.locator("main[data-clean]").waitFor();
    await c.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      await Promise.allSettled(el.getAnimations().map(a=>a.finished));
    });
    const box = await c.boundingBox();
    console.log(engine.name(), box);
    assert.ok(box.height >= 779);
    assert.ok(Math.abs(box.y + box.height / 2 - 422) < 1);
    assert.ok(await p.locator("header").isHidden());
    await c.tap();
    await tap("มาสก์");
    await p.waitForTimeout(400);
    await c.tap();
    await p.waitForTimeout(300);
    assert.ok(await p.locator("header").isVisible());
    assert.equal(
      await p
        .locator(".maskMode aside")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(28, 29, 32)",
    );
  } finally {
    await b.close();
  }
}
