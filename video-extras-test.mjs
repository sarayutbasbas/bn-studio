import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(8000);
  p.on("pageerror", console.error);
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.waitForFunction(
    () => document.querySelector(".veStage video")?.readyState >= 2,
  );
  const tap = (name) =>
    p
      .locator(".videoEdit")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  const video = p.locator(".veStage video");
  await tap("เสียง");
  await p.locator(".veWave").waitFor();
  await p.getByLabel("เฟดเข้า (วินาที)").fill("0.8");
  await p.getByLabel("เฟดออก (วินาที)").fill("0.6");
  await tap("พรีวิว HD");
  await p.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".veHD")).backgroundColor ===
      "rgb(56, 56, 56)",
  );
  assert.equal(
    await p
      .locator(".veHD")
      .evaluate((b) => getComputedStyle(b).backgroundColor),
    "rgb(56, 56, 56)",
  );
  await tap("พรีวิว HD");
  await tap("พรีเซ็ต");
  await tap("โปรไฟล์ LUT");
  await p.locator(".pbList input[type=file]").setInputFiles({
    name: "red.cube",
    mimeType: "text/plain",
    buffer: Buffer.from("LUT_3D_SIZE 2\n" + "1 0 0\n".repeat(8)),
  });
  await p.getByLabel("ความเข้ม LUT").waitFor();
  await tap("ใช้พรีเซ็ต");
  await tap("เพิ่มเติม");
  await tap("จับเฟรม");
  const sheet = p.locator(".exportSheet");
  await sheet.getByText("แชร์ภาพถ่าย").waitFor();
  assert.equal(await p.locator(".veDock").isVisible(), false);
  assert.equal(await sheet.locator(".exportInfo small").count(), 0);
  const dims = await sheet.locator(".roll img").evaluate(async (img) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  assert.deepEqual(dims, [480, 820]);
  await sheet.getByText("เพิ่มเส้นขอบและแชร์…").tap();
  await sheet.getByText("ใช้ข้อมูลใหม่").tap();
  const download = p.waitForEvent("download");
  await sheet.getByText("บันทึกพร้อมเส้นขอบ").tap();
  const file = await download;
  const { readFile } = await import("node:fs/promises");
  const data = await readFile(await file.path());
  const size = await p.evaluate(async (data) => {
    const img = await createImageBitmap(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
    );
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(img, 0, 0, 100, 100);
    const [r, g, b] = ctx.getImageData(50, 50, 1, 1).data;
    if (r < 240 || g > 15 || b > 15)
      throw Error("frame grade missing " + [r, g, b]);
    return [img.width, img.height];
  }, data.toString("base64"));
  assert.deepEqual(size, [500, 840]);
  await sheet.getByText("เสร็จสิ้น").tap();
  assert(await p.locator(".veDock").isVisible());
  console.log("audio, frame capture, photo border export OK");
} finally {
  await browser.close();
}
