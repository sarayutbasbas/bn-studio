import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
const p = await b.newPage({
  viewport: { width: 350, height: 810 },
  hasTouch: true,
  isMobile: true,
});
p.setDefaultTimeout(12000);
p.on("pageerror", console.error);
try {
  if (process.env.NO_NATIVE)
    await p.addInitScript(() => {
      const load = HTMLMediaElement.prototype.load;
      HTMLMediaElement.prototype.load = function () {
        if (!this.isConnected) {
          this.onloadeddata = null;
          this.onloadedmetadata = null;
        }
        return load.call(this);
      };
    });
  if (process.env.SLOW_STORE)
    await p.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const result = put.call(this, value, ...args);
        if (this.name === "files" && value.file && !window.startedWrite) {
          window.startedWrite = performance.now();
          this.transaction.addEventListener(
            "complete",
            () => (window.finishedWrite = true),
          );
          const keep = () => {
            if (performance.now() - window.startedWrite < 2500)
              this.count().onsuccess = keep;
          };
          keep();
        }
        return result;
      };
    });
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const started = Date.now();
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.waitForFunction(() => {
    // Unedited clips use native playback and never populate the grading canvas.
    const v = document.querySelector(".veStage video");
    return v?.readyState >= 2 && v.videoHeight > 200 && v.style.opacity === "1";
  });
  console.log("first frame (ms)", Date.now() - started);
  if (process.env.SLOW_STORE) {
    await p.waitForFunction(() => window.startedWrite);
    assert.equal(await p.evaluate(() => !!window.finishedWrite), false);
  }
  await tap("กลับ");
  await p.locator(".veStage").waitFor({ state: "hidden" });
  if (process.env.SLOW_STORE)
    assert.equal(await p.evaluate(() => !!window.finishedWrite), true);
  await p.reload();
  await p.locator(".mediaBadge[data-kind=video]").waitFor();
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(["public/Alps.jpg", "public/Dolomites.jpg"]);
  await p.locator(".mediaBadge[data-kind=photo]").nth(1).waitFor();
  for (const [mode, n] of [
    ["วิดีโอ", 1],
    ["รูปภาพ", 2],
    ["ต่อภาพ", 0],
    ["ทั้งหมด", 3],
  ]) {
    await p
      .locator(".galleryTabs")
      .getByRole("button", { name: mode, exact: true })
      .tap();
    assert.equal(await p.locator(".photoRow button").count(), n);
  }
  await p.locator(".photoRow button:has([data-kind=video])").tap();
  await p.waitForFunction(() => {
    // Unedited clips use native playback and never populate the grading canvas.
    const v = document.querySelector(".veStage video");
    return v?.readyState >= 2 && v.videoHeight > 200 && v.style.opacity === "1";
  });
  console.log("reload and filters OK");
} finally {
  await b.close();
}
