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
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .evaluate(async (el) => {
        const c = document.createElement("canvas");
        c.width = 450;
        c.height = 800;
        const ctx = c.getContext("2d");
        const g = ctx.createLinearGradient(0, 0, 450, 800);
        g.addColorStop(0, "#d17735");
        g.addColorStop(1, "#53b5e2");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 450, 800);
        const blob = await new Promise((r) => c.toBlob(r));
        const dt = new DataTransfer();
        for (let i = 0; i < 16; i++)
          dt.items.add(
            new File([blob], i + ".png", {
              type: "image/png",
              lastModified: new Date(2026, 11, i < 14 ? 14 : 12, 12).getTime(),
            }),
          );
        el.files = dt.files;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    const tile = p.locator("[data-tile]");
    await p.locator(".expandDay").waitFor();
    assert.equal(await tile.count(), 16);
    const update = p.locator(".galleryUtilities [aria-label='Force Update']");
    assert.equal(await update.innerText(), "");
    const add = await p.locator(".addPhoto").boundingBox();
    assert.equal(add.width, add.height);
    await p.locator(".expandDay").tap();
    assert.equal(await tile.count(), 14);
    await p.locator(".expandDay").tap();
    await tap("เลือกภาพ");
    await p.locator(".photoDay button[aria-label^=เลือกทั้งวัน]").first().tap();
    assert.equal(await tile.count(), 16);
    assert.equal(await p.locator("[data-tile][aria-pressed=true]").count(), 14);
    await tap("ยกเลิกการเลือก");
    await tile.first().tap();
    await p.locator('nav .selected[title="ปรับแต่ง"]').waitFor();
    await tap("แสง");
    await p.waitForTimeout(450);
    const slider = p.locator("aside .rangeTrack:visible").nth(1);
    const r = await slider.boundingBox();
    await p.screenshot({ path: "/tmp/adj" + engine.name() + ".png" });
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.7, r.y + r.height / 2, { steps: 5 });
    await p.locator(".adjustPreview").waitFor();
    await p.waitForTimeout(250);
    assert.deepEqual(
      await p.locator(".rangeTrack[data-adjusting]").boundingBox(),
      r,
    );
    assert.equal(await p.locator("aside .rangeTrack:visible").count(), 1);
    await p.screenshot({ path: "/tmp/drag" + engine.name() + ".png" });
    console.log(engine.name(), await p.locator(".adjustPreview").innerText());
    await p.mouse.up();
    await p.locator(".adjustPreview").waitFor({ state: "hidden" });
  } finally {
    await b.close();
  }
}
