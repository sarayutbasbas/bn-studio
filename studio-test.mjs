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
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(process.argv[3] || "/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText !== "Dolomites.jpg",
  );
  let snap = async (name) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: "/tmp/bn-" + name + ".png" });
    console.log(name, await p.locator(".toast").allTextContents());
  };
  await tap("Beauty");
  await p.waitForTimeout(2400);
  await snap("beauty");
  console.log(await p.locator("aside").innerText());
  let set = async (name) =>
    p.getByRole("slider", { name, exact: true }).press("End");
  await set("ขนาดดวงตา");
  await set("ความสว่างผิว");
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.mouse.move(190, 260);
  await p.mouse.down();
  await p.mouse.move(125, 260);
  await p.mouse.up();
  await snap("split");
  await tap("รีทัช");
  for (let name of ["แก้ไข", "นำออก", "ทำสำเนา"]) {
    if(name!=="แก้ไข") await tap(name);
    if (name !== "นำออก") await p.touchscreen.tap(180, 220);
    await p.mouse.move(230, 320);
    await p.mouse.down();
    await p.mouse.move(230, 360, { steps: 6 });
    await p.mouse.up();
  }
  await snap("retouch");
  await tap("เสร็จสิ้น");
  await tap("ครอป");
  await tap("Instagram");
  await p.getByText("ภาพเหมือน").tap();
  await snap("crop");
  await tap("ใช้การครอป");
  await p.waitForFunction(
    () =>
      Math.abs(
        document.querySelector(".viewport > canvas").width /
          document.querySelector(".viewport > canvas").height -
          0.8,
      ) < 0.002,
  );
  await tap("ส่งออก");
  let download = p.waitForEvent("download");
  await tap("บันทึกลงในอุปกรณ์");
  await (await download).saveAs("/tmp/studio-crop.jpg");
} finally {
  await b.close();
}
