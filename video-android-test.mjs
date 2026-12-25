// Use a static colour chart clip to compare the two canvas paths.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let reference;
  for (const android of [false, true]) {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      userAgent: android
        ? "Mozilla/5.0 (Linux; Android 11; ONEPLUS A6013) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"
        : undefined,
    });
    p.setDefaultTimeout(12000);
    p.on("pageerror", console.error);
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
    await p.locator(".veFilm canvas").waitFor();
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await tap("โหนดสี");
    await tap("Amber & Teal");
    await p.locator('input[aria-label="สมดุลแสง"]').waitFor();
    await p.waitForTimeout(1000);
    const pixels = await p.evaluate(() => {
      const strip = document.querySelector(".veFilm canvas");
      const ctx = strip.getContext("2d");
      const output = document.createElement("canvas");
      output.width = 96;
      output.height = 54;
      const read = output.getContext("2d", { willReadFrequently: true });
      const values = [document.querySelector(".veStage > canvas"), strip].map(
        (c) => {
          read.drawImage(c, 0, 0, 96, 54);
          return [...read.getImageData(0, 0, 96, 54).data].filter(
            (_, i) => i % 4 !== 3,
          );
        },
      );
      return { cpu: ctx.getContextAttributes().willReadFrequently, values };
    });
    assert.equal(pixels.cpu, android);
    for (const [i, row] of pixels.values.entries()) {
      assert.ok(Math.max(...row) - Math.min(...row) > 80);
      if (reference) {
        const diff =
          row.reduce((s, v, j) => s + Math.abs(v - reference[i][j]), 0) /
          row.length;
        console.log(["preview", "timeline"][i], diff);
        assert.ok(diff < 5);
      }
    }
    reference = pixels.values;
    await p.close();
  }
} finally {
  await b.close();
}
