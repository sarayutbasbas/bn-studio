import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1360, height: 860 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.locator("input[type=file]").first().setInputFiles("/tmp/bnpose.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bnpose.jpg",
  );
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("Beauty");
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  console.log(await p.locator("aside").innerText());
  const hash = async () => {
    await p.waitForTimeout(450);
    return p
      .locator(".viewport > canvas")
      .evaluate((c) => c.toDataURL().length);
  };
  let before = await hash();
  for (let name of ["แขนเรียว", "ขาเรียว"]) {
    await p.getByRole("slider", { name }).press("End");
    let after = await hash();
    assert.notEqual(before, after);
    before = after;
  }
  await click("ครอป");
  await click("Instagram");
  await p.getByText("สตอรี่ / Reels").click();
  const frame = p.locator(".cropFrame");
  let box = await frame.boundingBox();
  let x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const image = p.locator(".viewport > canvas");
  const pos = await image.boundingBox();
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 80, y);
  await p.mouse.up();
  assert(Math.abs((await frame.boundingBox()).x - box.x) < 1);
  assert((await image.boundingBox()).x > pos.x + 20);
  await click("ใช้การครอป");
  await p.waitForFunction(
    () =>
      Math.abs(
        document.querySelector(".viewport > canvas").width /
          document.querySelector(".viewport > canvas").height -
          9 / 16,
      ) < 0.002,
  );
  console.log("pose + crop passed offline");
} finally {
  await b.close();
}
