import { webkit } from "playwright";
import assert from "node:assert/strict";
// With TARGETS=1 use a ten-second 4K landscape fixture.
const targets = { 480: 4000, 720: 5000, 1080: 7000, 2160: 12000 };
const misses = [];
const b = await webkit.launch();
try {
  for (const h of (
    process.env.H || (process.env.TARGETS ? "480,720,1080,2160" : "2160,1080")
  ).split(",")) {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    });
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "share", {
        value: async ({ files }) => {
          window.finished = performance.now();
          window.result = files[0];
        },
      }),
    );
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
    const tap = async (s) =>
      p.getByRole("button", { name: s, exact: true }).first().tap();
    await p.locator("output[data-number]:visible").first().tap();
    await p.locator(".uxPopup input").fill("1");
    await p.locator(".uxPopup footer button:last-child").tap();
    await tap("เพิ่มเติม");
    await tap("แสดง Perf Monitor");
    await tap("ส่งออกวิดีโอ");
    await tap("ตั้งค่าการส่งออก");
    await p.locator('[aria-label="ความละเอียดวิดีโอ"]').selectOption(h);
    await p
      .getByRole("button", { name: "เริ่มส่งออก", exact: true })
      .first()
      .evaluate((el) =>
        el.addEventListener(
          "click",
          () => (window.started = performance.now()),
          { capture: true, once: true },
        ),
      );
    await tap("เริ่มส่งออก");
    await p.locator(".exportPerf").waitFor({ timeout: 90000 });
    const elapsed = await p.evaluate(() =>
      Math.round(window.finished - window.started),
    );
    assert(elapsed > 0);
    console.log(h, elapsed, await p.locator(".exportPerf").textContent());
    const dims = await p.evaluate(async () => {
      const v = document.createElement("video");
      await new Promise((ok, err) => {
        v.onloadedmetadata = ok;
        v.onerror = err;
        v.src = URL.createObjectURL(window.result);
      });
      return [v.videoWidth, v.videoHeight, window.result.size, v.duration];
    });
    console.log(dims);
    assert.equal(dims[1], +h);
    if (process.env.TARGETS) {
      assert.equal(dims[0], Math.round((+h * 8) / 9) * 2);
      assert(Math.abs(dims[3] - 10) < 0.12);
      if (elapsed > targets[h]) misses.push({ h, elapsed });
    }
    await p.close();
  }
  assert.deepEqual(misses, []);
} finally {
  await b.close();
}
