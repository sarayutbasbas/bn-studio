import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { layouts } from "./collageLayouts.ts";
for (let n = 1; n <= 12; n++)
  for (const cells of layouts(n)) {
    assert.equal(cells.length, n);
    for (const [x, y, w, h] of cells)
      assert(
        x >= 0 &&
          y >= 0 &&
          w > 0 &&
          h > 0 &&
          x + w <= 1.00001 &&
          y + h <= 1.00001,
      );
  }
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
p.setDefaultTimeout(10000);
p.on("pageerror", console.error);
const el = (s) => p.locator(s).first();
try {
  await p.goto("http://localhost:9001");
  await el(".coLaunch").tap();
  const trayPosition = () => el(".coTray").boundingBox();
  const empty = await trayPosition();
  const buffer = fs.readFileSync("public/Dolomites.jpg");
  await el(".collage input[type=file]").setInputFiles(
    Array.from({ length: 13 }, (_, i) => ({
      buffer,
      name: i + ".jpg",
      mimeType: "image/jpeg",
    })),
  );
  assert.equal(await p.locator(".coGrid button").count(), 12);
  assert.deepEqual(await trayPosition(), empty);
  const cd = await p.context().newCDPSession(p);
  const pinch = (type, d) =>
    cd.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: d
        ? [
            { x: 190 - d, y: 82 },
            { x: 190 + d, y: 82 },
          ]
        : [],
    });
  const gallery = await el(".galleryPage").getAttribute("data-columns");
  let current = 4;
  for (const want of [3, 2, 3, 4, 6, 8, 10, 8, 6, 4]) {
    await pinch("touchStart", 80);
    await pinch("touchMove", want < current ? 130 : 40);
    await pinch("touchEnd");
    await p.waitForTimeout(100);
    assert.equal(
      await el(".coGrid").getAttribute("data-columns"),
      String(want),
    );
    assert.equal(
      await el(".galleryPage").getAttribute("data-columns"),
      gallery,
    );
    assert.equal(await p.locator(".coTray .coRow button").count(), 12);
    current = want;
  }
  await p.waitForTimeout(350);
  await el(".coGrid").evaluate((el) => (el.scrollTop = 0));
  const rects = await p
    .locator(".coGrid button")
    .evaluateAll((items) =>
      items.map((el) => el.getBoundingClientRect().toJSON()),
    );
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    assert(r.width > 40 && r.height > 30);
    if (i % 4)
      assert(r.left >= rects[i - 1].right + 1 && r.top === rects[i - 1].top);
    if (i >= 4) assert(r.top >= rects[i - 4].bottom + 1);
  }
  const tray = await el(".coTray .coRow button").boundingBox();
  assert.equal(tray.width / tray.height, 0.8);
  for (const count of [8, 12]) {
    const y = rects[0].top + 20;
    await p.mouse.move(30, y);
    await p.mouse.down();
    await p.mouse.move(350, y, { steps: 5 });
    await p.mouse.up();
    assert.equal(await p.locator(".coTray .coRow button").count(), count);
  }
  await p.screenshot({ path: "/tmp/studio-grid.png" });
  await el(".coTray .coPrimary").tap();
  await el(".coLayouts:not([inert]) button").tap();
  await p.getByRole("button", { name: "1:1", exact: true }).tap();
  await p.locator(".coLayouts:not([inert]) button").nth(3).tap();
  await p.getByRole("button", { name: "กรอบ", exact: true }).tap();
  await p.locator(".coBorders input[type=range]").first().fill("24");
  await p.getByRole("button", { name: "พื้นหลัง", exact: true }).tap();
  await p.getByRole("button", { name: "โปร่งใส", exact: true }).tap();
  await el(".collage .coPrimary").tap();
  await p.locator(".coShade").getByRole("button", { name: "บันทึกภาพ" }).tap();
  await el(".collage").waitFor({ state: "hidden", timeout: 30000 });
  console.log(
    "saved",
    await p
      .locator("body")
      .innerText()
      .then((s) => s.slice(0, 120)),
  );
  const png = await p.evaluate(async () => {
    const request = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await request(indexedDB.open("StudioBN"));
    const [file] = await request(
      db.transaction("files").objectStore("files").getAll(),
    );
    const bitmap = await createImageBitmap(
      new Blob([file.bytes], { type: file.type }),
    );
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
      "2d",
    );
    ctx.drawImage(bitmap, 0, 0);
    return [
      file.type,
      bitmap.width,
      ctx.getImageData(0, 0, 1, 1).data[3],
      ctx.getImageData(160, 160, 1, 1).data[3],
    ];
  });
  assert.deepEqual(png, ["image/png", 3072, 0, 255]);
  console.log("transparent PNG", png);
  await p.reload();
  await el(".coLaunch").tap();
  await el(".coGrid button").tap();
  await el(".coTray .coPrimary").tap();
  await el(".coStage canvas").tap();
  await p.getByRole("button", { name: "ครอป" }).tap();
  const width = await el(".coCrop canvas").evaluate((c) => c.width);
  assert(width >= 1440);
  console.log("gallery preview source width", width);
  await p
    .locator(".coCrop")
    .getByRole("button", { name: "ยกเลิกการครอป" })
    .tap();
  await el(".collage .coPrimary").tap();
  await p.locator(".coShade").getByRole("button", { name: "บันทึกภาพ" }).tap();
  await el(".collage").waitFor({ state: "hidden", timeout: 30000 });
  console.log("gallery OK");
} finally {
  await p.screenshot({ path: "/tmp/co.png" });
  await browser.close();
}
