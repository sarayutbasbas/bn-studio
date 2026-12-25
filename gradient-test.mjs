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
    const center = p.locator(".gradientHandles circle[fill='#4088ee']");
    async function aligned() {
      await p.waitForTimeout(350);
      const err = await p.evaluate(() => {
        const c = document.querySelector(".viewport>canvas"),
          b = c.getBoundingClientRect(),
          h = document
            .querySelector(".gradientHandles circle[fill='#4088ee']")
            .getBoundingClientRect();
        const tmp = document.createElement("canvas");
        tmp.width = c.width;
        tmp.height = c.height;
        const ctx = tmp.getContext("2d");
        ctx.drawImage(c, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        let sum = 0,
          x = 0,
          y = 0;
        for (let i = 0; i < data.length; i += 4) {
          const w = data[i];
          sum += w;
          x += w * (((i / 4) % c.width) + 0.5);
          y += w * (Math.floor(i / 4 / c.width) + 0.5);
        }
        return Math.hypot(
          b.left + ((x / sum) * b.width) / c.width - h.left - h.width / 2,
          b.top + ((y / sum) * b.height) / c.height - h.top - h.height / 2,
        );
      });
      console.log(engine.name(), "offset", err);
      assert.ok(err < 1);
    }
    async function drag(dx, dy, inside = 0) {
      const controls = [".maskActions", ".maskRail", ".panelSlot"];
      const visible = () =>
        Promise.all(controls.map((s) => p.locator(s).isVisible()));
      const initial = await visible();
      const box = await center.boundingBox(),
        x = box.x + box.width / 2 + inside,
        y = box.y + box.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + dx, y + dy, { steps: 5 });
      await p.waitForSelector("main[data-moving-mask]");
      assert.deepEqual(await visible(), [false, false, false]);
      for (const selector of [
        "header",
        ".maskTabs",
        ".maskFooter",
        ".gradientHandles",
      ])
        assert.ok(
          await p
            .locator("main " + selector)
            .first()
            .isVisible(),
          selector,
        );
      await p.mouse.up();
      await p.waitForTimeout(200);
      assert.deepEqual(await visible(), initial);
      const after = await center.boundingBox();
      assert.ok(
        Math.abs(after.x - box.x - dx) < 1 &&
          Math.abs(after.y - box.y - dy) < 1,
      );
    }
    async function resizeShape() {
      const top = p.locator(".gradientHandles circle[fill='white']").nth(-2);
      const before = await top.boundingBox();
      const x = before.x + before.width / 2,
        y = before.y + before.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x, y + 20, { steps: 4 });
      await p.mouse.up();
      await p.waitForTimeout(200);
      assert.ok(Math.abs((await top.boundingBox()).y - before.y - 20) < 1);
    }
    await tap("มาสก์");
    await tap("เกรเดียนท์แบบวงกลม");
    await aligned();
    await drag(24, -50, 32);
    await aligned();
    await tap("เสร็จสิ้น");
    await aligned();
    await resizeShape();
    await drag(-20, 12);
    await aligned();
    await tap("ยืนยันมาสก์");
    await tap("มาสก์");
    await aligned();
    await tap("เพิ่มมาสก์");
    await tap("เกรเดียนท์แบบตรง");
    await tap("เสร็จสิ้น");
    await p.waitForTimeout(400);
    await drag(20, -32, 58);
    await resizeShape();
    assert.equal(await p.locator(".maskRail canvas").count(), 2);
  } finally {
    await b.close();
  }
}
