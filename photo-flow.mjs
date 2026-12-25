import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import piexif from "piexifjs";
const web = process.argv.includes("--webkit");
const b = await (web
  ? webkit.launch()
  : chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    }));
const p = await b.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
p.setDefaultTimeout(8000);
p.on("pageerror", console.error);
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
try {
  await p.goto("http://localhost:9001");
  const name = "StudioBN-test.jpg";
  const data = piexif.insert(
    piexif.dump({
      "0th": { 271: "Camera Test" },
      Exif: { 36867: "2025:04:01 12:23:00" },
    }),
    fs.readFileSync("public/Dolomites.jpg", "binary"),
  );
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name,
      mimeType: "image/jpeg",
      buffer: Buffer.from(data, "binary"),
    });
  await p.waitForSelector("main[data-editing] header");
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas")?.width === 2048,
  );
  await tap("เพิ่มเติม");
  await tap("รายละเอียดรูป");
  const details = p.locator(".photoDetails");
  await details.waitFor({ state: "visible" });
  await details.focus();
  assert.deepEqual(await details.evaluate(el => {
    const css = getComputedStyle(el);
    return [css.outlineStyle, css.scrollbarWidth];
  }), ["none", "none"]);
  await details.getByText(name, { exact: true }).waitFor();
  await details.getByText("Camera Test", { exact: true }).waitFor();
  await details.getByText("01/04/2025 12:23:00", { exact: true }).waitFor();
  assert.ok(await details.evaluate(el => el.clientHeight > 0 && el.scrollHeight > el.clientHeight));
  assert.deepEqual(await details.locator("dl").first().locator("dd").allTextContents(), [
    name,
    "image/jpeg",
    data.length.toLocaleString("en-US") + " ไบต์",
    "2400 × 1600 px",
    "2048 × 1365 px",
  ]);
  await tap("ปิด");
  await tap("ส่งออก");
  await tap("Instagram");
  await p.waitForSelector('.borderPreview img[src^="blob:"]');
  await p.waitForTimeout(500);
  const frameColor = () =>
    p.locator(".borderPreview>div").evaluate((el) => el.style.backgroundColor);
  await tap("เลือกสีกรอบเอง");
  await tap("#85b4e6");
  assert.equal(await frameColor(), "rgb(133, 180, 230)");
  await tap("เลือกสีกรอบเอง");
  assert.equal(await frameColor(), "rgb(133, 180, 230)");
  await tap("#ffffff");
  assert.equal(await frameColor(), "rgb(255, 255, 255)");
  await tap("เลือกสีกรอบเอง");
  await p.getByRole("slider", { name: "แดง", exact: true }).press("Home");
  await p.screenshot({ path: "/tmp/bn-frame-picker.png" });
  await tap("เลือกสีกรอบเอง");
  assert.equal(await frameColor(), "rgb(0, 255, 255)");
  const d = p.waitForEvent("download", { timeout: 20000 });
  await tap("บันทึกพร้อมเส้นขอบ");
  const file = await (await d).path();
  await tap("เสร็จสิ้น");
  const pixels = await p.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = 1350;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return [0, 675].map((y) =>
        Array.from(ctx.getImageData(540, y, 1, 1).data),
      );
    },
    "data:image/jpeg;base64," + fs.readFileSync(file, "base64"),
  );
  console.log("Pixels", pixels);
  assert.ok(
    pixels[0][0] < 5 &&
      pixels[0].slice(1, 3).every((v) => v > 248) &&
      pixels[1].some((v) => v > 0 && v < 248),
  );
  const exif = piexif.load(fs.readFileSync(file, "binary"));
  console.log("Export", exif["0th"], exif.Exif);
  assert.equal(exif["0th"][271], "Camera Test");
  assert.equal(exif.Exif[40962], 1080);
  assert.equal(exif.Exif[40963], 1350);
  await tap("ส่งออก");
  await tap("เพิ่มเส้นขอบและแชร์…");
  const full = p.waitForEvent("download", { timeout: 30000 });
  await tap("บันทึกพร้อมเส้นขอบ");
  const fullTags = piexif.load(
    fs.readFileSync(await (await full).path(), "binary"),
  );
  await tap("เสร็จสิ้น");
  console.log("Full frame", fullTags.Exif[40962], fullTags.Exif[40963]);
  assert.ok(Math.max(fullTags.Exif[40962], fullTags.Exif[40963]) > 2048);
  await p.locator("main[data-editing]").waitFor();
  await tap("แสง");
  let track = p.locator("aside .rangeTrack:visible").first();
  await track.tap({ position: { x: 10, y: 12 } });
  assert.equal(await track.locator("input").inputValue(), "-0.03");
  const canvas = p.locator(".viewport > canvas");
  await canvas.tap();
  await p.waitForSelector("main[data-clean]");
  await canvas.tap();
  await p.waitForSelector("header");
  await tap("ปรับแต่ง");
  await p.waitForSelector("main[data-idle]");
  await tap("มาสก์");
  await tap("เลือกท้องฟ้า");
  await p.locator(".busy").waitFor({ state: "hidden", timeout: 40000 });
  console.log("AI", await p.locator(".toast,.maskFooter").allTextContents());
  assert.match(await p.locator(".maskFooter").innerText(), /ท้องฟ้า/);
  await tap("แสง");
  await tap("ยืนยันมาสก์");
  await tap("เพิ่มเติม");
  await tap("คัดลอกพรีเซ็ต");
  await p.getByRole("checkbox", { name: /มาสกิ้ง/ }).tap();
  await tap("ยืนยันการคัดลอก");
  await tap("คลังภาพ");
  await p.waitForSelector(".photoBytes");
  await p.locator("input[type=file]").first().setInputFiles("public/Alps.jpg");
  await p.waitForSelector("header");
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  await p.locator(".busy").waitFor({state:"hidden",timeout:40000});
  await tap("มาสก์");
  await p.locator(".maskRail").getByRole("button",{name:/ท้องฟ้า/}).waitFor({timeout:15000});
  await tap("คลังภาพ");
  await tap("เลือกภาพ");
  await p
    .getByText(/เลือกทั้งหมด/)
    .first()
    .tap();
  await tap("ลบรูปที่เลือก");
  await p
    .locator("dialog")
    .getByRole("button", { name: "ลบ", exact: true })
    .tap();
  await p.waitForSelector(".emptyGallery");
  console.log("ok");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-550));
  throw e;
} finally {
  await b.close();
}
