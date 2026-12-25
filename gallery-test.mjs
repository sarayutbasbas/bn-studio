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
      isMobile: true,
      hasTouch: true,
    });
    p.setDefaultTimeout(8000);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await p.locator(".galleryPage").waitFor();
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles([
        "public/Dolomites.jpg",
        "public/Alps.jpg",
        "public/Forest.jpg",
      ]);
    const tile = p.locator("[data-tile]").first();
    await tile.waitFor();
    assert.equal(await p.locator("[data-tile]").count(), 3);
    const order = () =>
      p
        .locator("[data-tile]")
        .evaluateAll((nodes) => nodes.map((el) => el.ariaLabel));
    const initial = await order();
    const sortBy=async label=>{await tap("เรียงรูป");
      assert.equal(await p.locator(".gallerySort [aria-label=ปิด]").evaluate(b=>getComputedStyle(b).outlineStyle),"none");
      const anchor=await p.locator("button[aria-label=เรียงรูป]").boundingBox();
      const menu=await p.locator(".gallerySort").boundingBox();
      assert.ok(Math.abs(anchor.y+anchor.height+5-menu.y)<2);
      assert.ok(Math.abs(anchor.x+anchor.width-menu.x-menu.width)<2);
      assert.ok(await p.locator(".gallerySort h3").evaluate(el=>getComputedStyle(el).fontFamily===getComputedStyle(document.body).fontFamily));
      await tap(label)};
    await sortBy("ใช้พื้นที่มากไปน้อย");
    const sizes=await order();
    await sortBy("ใช้พื้นที่น้อยไปมาก");
    assert.deepEqual(await order(),sizes.slice().reverse());
    await sortBy("วันที่ถ่ายเก่าสุดก่อน");
    assert.deepEqual(await order(), initial.slice().reverse());
    await sortBy("วันที่ถ่ายล่าสุดก่อน");
    console.log(engine.name(), await tile.boundingBox());
    if (engine === chromium) {
      const cd = await p.context().newCDPSession(p);
      const touch = (type, d) =>
        cd.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: d
            ? [
                { x: 190 - d, y: 160 },
                { x: 190 + d, y: 160 },
              ]
            : [],
        });
      for (const [start, end, want] of [
        [50, 130, 4],
        [50, 130, 3],
        [50, 130, 2],
        [140, 50, 3],
        [140, 50, 4],
        [140, 50, 6],
        [140, 50, 8],
        [140, 50, 10],
      ]) {
        await touch("touchStart", start);
        await touch("touchMove", (start + end) / 2);
        const preview = await tile.evaluate(el => el.getBoundingClientRect().width / parseFloat(getComputedStyle(el).width));
        assert.ok(end > start ? preview > 1 : preview < 1);
        await touch("touchMove", end);
        await touch("touchEnd");
        await p.waitForTimeout(100);
        assert.equal(await p.locator(".galleryPage").getAttribute("data-columns"), String(want));
      }
      await p.waitForTimeout(350);
    }
    await tile.tap();
    await p.locator("header").waitFor();
    assert.deepEqual(
      await p.locator("nav button").evaluateAll((ns) => ns.map((n) => n.title)),
      ["พรีเซ็ต", "ครอป", "ปรับแต่ง", "Beauty", "มาสก์", "รีทัช"],
    );
    await tap("เบลอ");
    await p.waitForTimeout(400);
    assert.ok(await p.locator('header [aria-label="ส่งออก"]').isVisible());
    await p.locator(".viewport > canvas").dblclick();
    const photo = p.locator(".viewport > canvas");
    await p.waitForTimeout(350);
    const rect = await photo.boundingBox();
    await p.mouse.move(200, rect.y + rect.height / 2);
    await p.mouse.down();
    await p.mouse.move(120, rect.y + rect.height / 2, { steps: 5 });
    await p.mouse.up();
    assert.ok((await photo.boundingBox()).x < rect.x);
    await tap("คลังภาพ");
    await tile.waitFor();
    await p.reload();
    await tile.waitFor();
    assert.equal(await p.locator("[data-tile]").count(), 3);
    console.log("gallery OK");
  } finally {
    await b.close();
  }
}
