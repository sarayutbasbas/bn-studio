import { chromium } from "playwright";
import { createHash } from "node:crypto";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await p.addInitScript(() => {
    window.counts = {};
    for (const [proto, names] of [
      [
        WebGL2RenderingContext.prototype,
        ["texImage2D", "texImage3D", "drawArrays", "uniform1f", "uniform3fv", "uniform2fv", "uniform3f", "uniform4fv", "getError"],
      ],
      [CanvasRenderingContext2D.prototype, ["getImageData"]],
      [Element.prototype, ["scrollIntoView"]],
    ]) {
      for (const name of names) {
        const original = proto[name];
        proto[name] = function (...args) {
          window.counts[name] = (window.counts[name] || 0) + 1;
          return original.apply(this, args);
        };
      }
    }
  });
  await p.goto("http://localhost:9001");
  const start = Date.now();
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas")?.width === 2048,
  );
  console.log("open ms", Date.now() - start);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("แสง");
  const slider = p.getByRole("slider", { name: "การรับแสง", exact: true });
  await slider.waitFor();
  await p.waitForTimeout(500);
  const result = await slider.evaluate(async (el) => {
    window.counts = {};
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set;
    const t = performance.now();
    for (let i = 1; i <= 16; i++) {
      set.call(el, String(i / 10));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await frame();
      await frame();
    }
    await frame();
    return {
      ms: Math.round(performance.now() - t),
      ...window.counts,
      value: el.value,
    };
  });
  const hash = async () =>
    createHash("sha256")
      .update(
        await p.locator(".viewport > canvas").evaluate((c) => c.toDataURL()),
      )
      .digest("hex");
  console.log(result, await hash());
  const grip = p
    .locator(".rangeTrack")
    .filter({ has: slider })
    .locator(".thumbGrip");
  const r = await grip.boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await p.mouse.down();
  await p.evaluate(() => (window.counts = {}));
  const t = Date.now();
  await p.mouse.move(r.x - 65, r.y + r.height / 2, { steps: 18 });
  await p.mouse.up();
  console.log(
    "drag ms",
    Date.now() - t,
    await p.evaluate(() => window.counts),
    await slider.inputValue(),
  );
  const switchStart = Date.now();
  await tap("ครอป");
  await tap("ยกเลิกการครอป");
  await tap("ปรับแต่ง");
  console.log("switch ms", Date.now() - switchStart);
} finally {
  await browser.close();
}
