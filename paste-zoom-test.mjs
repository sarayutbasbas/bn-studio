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
    p.setDefaultTimeout(18000);
    const file = p.locator("input[type=file]").first();
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await file.setInputFiles("public/Dolomites.jpg");
    const c = p.locator(".viewport>canvas");
    await p.locator("main[data-editing]").waitFor();
    await p.waitForTimeout(400);
    await p.evaluate(() => {
      window.flashes = 0;
      new MutationObserver((r) => (window.flashes += r.length)).observe(
        document.querySelector("main"),
        { attributes: true, attributeFilter: ["data-clean"] },
      );
    });
    const initial = await c.boundingBox();
    for (const input of ["touch", "mouse"]) {
      for (const factor of [2, 4, 1]) {
        if (input === "mouse") await p.mouse.dblclick(190, 330);
        else {
          await p.touchscreen.tap(190, 330);
          await p.touchscreen.tap(190, 330);
        }
        await p.waitForTimeout(380);
        assert.equal(await p.evaluate(() => window.flashes), 0);
        assert.ok(
          Math.abs((await c.boundingBox()).width - initial.width * factor) < 1,
        );
      }
      assert.deepEqual(await c.boundingBox(), initial);
    }
    await c.tap();
    await p.locator("main[data-clean]").waitFor();
    await p.waitForTimeout(350);
    await c.tap();
    await p.locator("main:not([data-clean])").waitFor();
    console.log(engine.name(), "zoom OK");
    if (engine === webkit) continue;
    await tap("มาสก์");
    await tap("เลือกท้องฟ้า");
    await p.locator(".maskRail .marked").waitFor();
    await tap("เพิ่มมาสก์");
    await tap("สร้างมาสก์");
    await tap("ยืนยันมาสก์");
    await tap("เพิ่มเติม");
    await tap("คัดลอกพรีเซ็ต");
    await p.locator(".copySettings label").filter({ hasText: "มาสกิ้ง" }).tap();
    await tap("ยืนยันการคัดลอก");
    const data = await p.evaluate(() =>
      JSON.parse(sessionStorage.studioPreset),
    );
    assert.equal(data.values.masks.length, 1);
    assert.equal(data.values.masks[0].detector, "sky");
    assert.ok(!("ai" in data.values.masks[0]));
    await tap("คลังภาพ");
    await file.setInputFiles("public/Alps.jpg");
    await p.waitForFunction(
      () => document.querySelector(".filename").textContent === "Alps.jpg",
    );
    await tap("เพิ่มเติม");
    await tap("วางพรีเซ็ต");
    await p.locator(".busy").waitFor({ state: "hidden" });
    await p.waitForTimeout(500);
    const masks = await p.evaluate(
      () =>
        new Promise((resolve) => {
          const req = indexedDB.open("StudioBN");
          req.onsuccess = () => {
            const db = req.result;
            const q = db.transaction("edits").objectStore("edits").getAll();
            q.onsuccess = () => {
              resolve(
                q.result.map((row) =>
                  row.a.masks.map((m) =>
                    m.ai?.alpha?.reduce((x, y) => x + y, 0),
                  ),
                ),
              );
              db.close();
            };
          };
        }),
    );
    assert.equal(masks[1].length, 1);
    assert.ok(masks[1][0] > 0 && masks[1][0] !== masks[0][0]);
    console.log("redetected", masks);
  } finally {
    await b.close();
  }
}
