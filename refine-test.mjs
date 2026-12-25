import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => console.log(m.text().slice(0, 180)));
  p.setDefaultTimeout(12000);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("มาสก์");
  async function mask(name) {
    await tap(name);
    await p.waitForSelector(".busy", { state: "hidden" });
    await p.locator(".maskFooter").getByText(name, { exact: false }).waitFor();
    console.log(name, await p.locator(".toast,.maskFooter").allTextContents());
  }
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);

  await mask("เลือกท้องฟ้า");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bn-person.jpg",
  );
  if (!(await p.getByRole("button",{name:"เลือกคน", exact:true}).isVisible())) await tap("มาสก์");
  await mask("เลือกคน");
  await p.waitForTimeout(400);
  await p.screenshot({ path: "/tmp/bnmask.png" });
  const thumb = () =>
    p.locator(".maskRail .marked canvas").evaluate((c) => c.toDataURL());
  const original = await thumb();
  const canvas = p.locator(".viewport > canvas");

  await tap("แก้ไขมาสก์");
  await p.waitForTimeout(320);
  const box = await canvas.boundingBox();
  await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
  const xy = await p.locator(".marked canvas").evaluate((c) => {
    const ctx = c.getContext("2d");
    for (let y = Math.floor(c.height / 3); y < c.height; y++)
      for (let x = Math.floor(c.width / 3); x < c.width * 0.7; x++)
        if (ctx.getImageData(x, y, 1, 1).data[0] > 150)
          return [x / c.width, y / c.height];
  });
  await p.touchscreen.tap(
    box.x + xy[0] * box.width,
    box.y + xy[1] * box.height,
  );
  await p.waitForTimeout(250);
  assert.notEqual(await thumb(), original);
  await tap("ย้อนรอยล่าสุด");
  await p.waitForTimeout(200);
  assert.equal(await thumb(), original);
  await p.locator(".brushModesRow").getByRole("button",{name:"เพิ่ม",exact:true}).tap();
  await p.touchscreen.tap(box.x + box.width * 0.28, box.y + box.height * 0.1);
  await p.waitForTimeout(250);
  assert.notEqual(await thumb(), original);
  await tap("เสร็จสิ้น");
  await p.locator(".panelSlot.shut").waitFor({ state: "attached" });
  await tap("เพิ่มมาสก์");
  await mask("เลือกพื้นหลัง");
  console.log("AI refinement OK");
} finally {
  await browser.close();
}
