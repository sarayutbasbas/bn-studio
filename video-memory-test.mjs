import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    window.liveTextures = 0;
    const create = proto.createTexture, remove = proto.deleteTexture;
    const owned = new WeakSet();
    proto.createTexture = function() {
      const texture = create.call(this);
      if (texture) { owned.add(texture); window.liveTextures++; }
      return texture;
    };
    proto.deleteTexture = function(texture) {
      if (owned.delete(texture)) window.liveTextures--;
      return remove.call(this, texture);
    };
    // Exercise the Blob fallback on browsers that normally accept File.
    window.fallbacks = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, ...args) {
      if (value?.file instanceof File) throw new DOMException("fixture", "DataCloneError");
      if (value?.blob instanceof Blob && value.type === "video/mp4") window.fallbacks++;
      return put.call(this, value, ...args);
    };
  });
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const video = await readFile(process.argv[2]);
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles([
      { name: "a.mp4", mimeType: "video/mp4", buffer: video },
      { name: "b.mp4", mimeType: "video/mp4", buffer: video },
      {
        name: "c.jpg",
        mimeType: "image/jpeg",
        buffer: await readFile("public/Alps.jpg"),
      },
    ]);
  const tab = (name) =>
    p.locator(".galleryTabs").getByText(name, { exact: true }).tap();
  const stage = p.locator(".veStage > canvas");
  const swipe = async (selector, reverse = false) => {
    const box = await selector.boundingBox();
    const y = box.y + box.height * 0.45;
    await p.mouse.move(reverse ? 110 : 280, y);
    await p.mouse.down();
    await p.mouse.move(reverse ? 280 : 110, y, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(750);
  };
  await p.locator(".photoRow [data-tile]").nth(2).waitFor();
  await tab("วิดีโอ");
  await p.locator(".photoRow button").first().tap();
  await stage.waitFor();
  const counts = [];
  for (let i = 0; i < 6; i++) {
    await p.waitForFunction(() => document.querySelector(".veStage video")?.readyState >= 2);
    await p.locator('.veControls input[aria-label="การรับแสง"]').fill(i%2 ? "0.5" : "0.4");
    await p.waitForTimeout(200);
    counts.push(await p.evaluate(() => window.liveTextures));
    if (i === 5) break;
    const old = await p.locator(".veStage video").evaluate(v=>v.src);
    await swipe(stage, !!(i%2));
    await p.waitForFunction(url => {
      const v = document.querySelector(".veStage video");
      return v?.src && v.src !== url;
    }, old);
  }
  console.log("Active textures", counts, errors);
  assert(counts[0] > 0 && counts.at(-1) <= counts[0] + 2);
  assert.equal(await p.evaluate(() => window.fallbacks), 2);
  assert.deepEqual(errors, []);
} finally { await b.close(); }
