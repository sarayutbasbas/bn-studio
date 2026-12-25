import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(12000);
  p.on("console", (m) => console.log(m.text().slice(0, 150)));
  p.on("pageerror", console.error);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  const canvas = p.locator(".viewport > canvas");

  await tap("แสง");
  await p.waitForTimeout(400);
  await send("touchStart", [130, 290], [250, 290]);
  await send("touchMove", [40, 240], [340, 240]);
  await send("touchEnd");
  await send("touchStart", [200, 240]);
  await send("touchMove", [262, 270]);
  await send("touchEnd");
  await p.waitForTimeout(320);
  const original = await canvas.boundingBox();
  assert.ok(
    original.width > 780 &&
      Math.abs(original.x + original.width / 2 - 195) > 30,
  );
  async function check() {
    await p.waitForTimeout(380);
    const box = await canvas.boundingBox();
    for (const key of ["width", "height", "x", "y"])
      assert.ok(
        Math.abs(original[key] - box[key]) < 1,
        JSON.stringify({ original, box }),
      );
  }
  await tap("มาสก์");
  await check();
  await tap("สร้างมาสก์");
  await check();
  await tap("ยืนยันมาสก์");
  await check();
  await tap("Beauty");
  await p.locator(".beautyLoading").waitFor({ state: "hidden" });
  await check();
  console.log("zoom and pan preserved");
} finally {
  await b.close();
}
