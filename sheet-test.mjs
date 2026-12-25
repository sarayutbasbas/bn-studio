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
      viewport: { width: 390, height: 760 },
      isMobile: engine === chromium,
      hasTouch: true,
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
      () => document.querySelector(".viewport > canvas")?.width === 2048,
    );
    const box = () => p.locator(".viewport > canvas").boundingBox();
    const original = await box();
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    const aside = p.locator("aside");
    await tap("เบลอ");
    await p.waitForTimeout(350);
    const short = (await aside.boundingBox()).height;
    assert.ok((await p.locator("header button:visible").count()) > 1);
    await tap("แสง");
    await p.waitForTimeout(350);
    assert.ok((await aside.boundingBox()).height > short);
    assert.ok((await box()).y < original.y);
    await tap("เสร็จสิ้น");
    await p.waitForTimeout(520);
    assert.ok(await aside.isHidden());
    assert.ok(await p.locator('header [aria-label="ส่งออก"]').isVisible());
    await tap("ปรับแต่ง");
    await aside.evaluate((el) => (el.scrollTop = 58));
    const scroll = () => aside.evaluate((el) => el.scrollTop);
    const before = await scroll();
    assert.ok(before > 0);
    for (const opener of ['header [aria-label="ส่งออก"]']) {
      await p.locator(opener).tap();
      await p.waitForTimeout(330);
      assert.ok(await aside.evaluate((el) => el.inert));
      await p.mouse.move(190, 510);
      await p.mouse.wheel(0, 1000);
      await p.waitForTimeout(260);
      assert.equal(await scroll(), before);
      await p.mouse.click(3, 3);
      await p.waitForSelector(".back", { state: "detached" });
      assert.equal(await scroll(), before);
      assert.ok(await aside.evaluate((el) => !el.inert));
    }
    console.log(engine.name(), "geometry and popup scroll OK");
  } finally {
    await browser.close();
  }
}
