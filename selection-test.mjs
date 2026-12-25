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
    const positions = () =>
      p
        .locator("[data-tile]")
        .evaluateAll((tiles) =>
          tiles.map((t) => t.getBoundingClientRect().toJSON()),
        );
    const initial = await positions();
    const refresh = await p.locator(".forceUpdate").boundingBox();
    const about = await p.getByRole("button", { name: "About" }).boundingBox();
    assert.equal(refresh.y, about.y);
    assert.ok(about.x + about.width <= refresh.x);
    await p.evaluate(() => {
      Object.defineProperty(navigator, "canShare", {
        value: () => true,
        configurable: true,
      });
      Object.defineProperty(navigator, "share", {
        value: async ({ files }) => {
          window.shared = files.map((f) => [f.name, f.size]);
        },
        configurable: true,
      });
    });
    if (engine === chromium) {
      const cd = await p.context().newCDPSession(p);
      const box = await tile.boundingBox();
      const touch = (type, x) =>
        cd.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x, y: box.y + box.height / 2 }] : [],
        });
      await touch("touchStart", 10);
      await p.waitForTimeout(450);
      assert.equal(
        await p.locator("[data-tile][aria-pressed=true]").count(),
        1,
      );
      const second = await p.locator("[data-tile]").nth(1).boundingBox();
      await touch("touchMove", second.x + 10);
      await touch("touchEnd");
    } else {
      await tap("เลือกภาพ");
      await tile.tap();
      await p.locator("[data-tile]").nth(1).tap();
    }
    assert.deepEqual(await positions(), initial);
    assert.deepEqual(
      await p.locator(".cancelSelection").boundingBox(),
      refresh,
    );
    const font = (el) => {
      const css = getComputedStyle(el);
      return [css.fontFamily, css.fontSize, css.fontWeight, css.lineHeight];
    };
    assert.deepEqual(
      await p.locator(".selectionTitle").evaluate(font),
      await p.locator(".selectAllPhotos").evaluate(font),
    );
    const selectAll = await p.locator(".selectAllPhotos").boundingBox();
    const count = await p.locator(".selectionTitle").boundingBox();
    assert.ok(
      count.x >= selectAll.x + selectAll.width &&
        count.y >= selectAll.y &&
        count.y + count.height <= selectAll.y + selectAll.height,
    );
    await tap("แชร์รูปที่เลือก");
    assert.equal(await p.locator(".roll .chosen").count(), 2);
    const tileExport = p.locator(".roll button").first();
    const layout = () =>
      tileExport.locator("img").evaluate((el) => {
        const css = getComputedStyle(el);
        return [
          css.objectFit,
          css.backgroundColor,
          el.clientWidth,
          el.clientHeight,
        ];
      });
    const selectedLayout = await layout();
    await tileExport.tap();
    assert.equal(await tileExport.getAttribute("aria-pressed"), "false");
    assert.deepEqual((await layout()).slice(0, 2), ["contain", "rgb(0, 0, 0)"]);
    assert.deepEqual(await layout(), selectedLayout);
    await tileExport.tap();
    await tap("แชร์");
    await p.waitForFunction(() => window.shared?.length === 2);
    console.log(engine.name(), await p.evaluate(() => window.shared));
    await tap("ยกเลิกการเลือก");
    assert.deepEqual(await positions(), initial);
    await tile.tap();
    await p.locator("main[data-editing]").waitFor();
    await tap("แสง");
    await tap("ปรับแต่ง");
    await p.locator("main[data-idle]").waitFor();
    await tap("ปรับแต่ง");
    await p.locator(".title .curveOpen").waitFor();
    await p.getByRole("slider", { name: "คอนทราสต์", exact: true }).waitFor();
    await tap("ดาวน์โหลด");
    await p.waitForFunction(() => window.shared?.length === 1);
    console.log("resume + download OK");
  } finally {
    await b.close();
  }
}
