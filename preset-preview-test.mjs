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
      c.getContext("2d").fillStyle = "#ab8766";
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
    await tap("พรีเซ็ต");
    const japan = p.getByRole("button",{name:"Japan Film Look"});
    await p.waitForFunction(c=>c.width>1,await japan.locator("canvas").elementHandle());
    assert.equal(await japan.locator("small").innerText(),"8");
    assert.ok((await japan.locator("small").boundingBox()).y > 500);
    await p.screenshot({path:"/tmp/pb-"+engine.name()+".png"});
    await tap("Japan Film Look");
    const cards = p.locator(".preset canvas");
    assert.equal(await cards.count(), 8);
    const colors = new Set();
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      await p.waitForFunction((c) => c.width > 1, await card.elementHandle());
      colors.add(
        await card.evaluate((c) =>
          c
            .getContext("2d")
            .getImageData(c.width / 2, c.height / 2, 1, 1)
            .data.join(),
        ),
      );
    }
    console.log(engine.name(), colors);
    assert.equal(colors.size, 8);
    await p.evaluate(() => {
      window.resizes = [];
      const monitor = new MutationObserver(records => {
        for (const r of records) window.resizes.push(r.target.width);
      });
      document.querySelectorAll(".preset canvas, .viewport > canvas").forEach(c =>
        monitor.observe(c, {attributes:true, attributeFilter:["width","height"]}));
    });
    await tap("Shinjuku Mono");
    await p.waitForFunction(() => {
      const c = document.querySelector(".viewport>canvas");
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(c, 0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return r > 0 && Math.abs(r - b) < 3 && Math.abs(g - b) < 3;
    });
    await tap("Tokyo 400");
    await p.waitForFunction(() => {
      const c = document.querySelector(".viewport>canvas");
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(c, 0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return r - b > 10;
    });
    // The library replaces its JPEG fallback about 800 ms after an edit.
    await p.waitForTimeout(1500);
    assert.deepEqual(await p.evaluate(() => window.resizes), []);
    assert.equal(await p.locator(".pbFoot .resetSection").evaluate(el=>getComputedStyle(el).borderTopWidth),"0px");
    await tap("รีเซ็ตพรีเซ็ต");
    await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
    await p.locator(".pbFoot .resetSection").waitFor({state:"detached"});
  } finally {
    await b.close();
  }
}
