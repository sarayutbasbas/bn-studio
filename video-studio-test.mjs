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
  await tap("พรีเซ็ต");
  await tap("โปรไฟล์ LUT");
  await p.locator(".pbList input[type=file]").setInputFiles({
    name: "red.cube",
    mimeType: "text/plain",
    buffer: Buffer.from("LUT_3D_SIZE 2\n" + "1 0 0\n".repeat(8)),
  });
  const rgb = () => {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(document.querySelector(".veStage canvas"), 0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  };
  await p.getByLabel("ความเข้ม LUT").waitFor();
  await p.waitForTimeout(500);
  const [r, g, b] = await p.evaluate(rgb);
  console.log("lut", r, g, b);
  assert(r > 245 && g < 10 && b < 10);
  await p.getByLabel("ความเข้ม LUT").fill("30");
  const download = p.waitForEvent("download");
  await tap("ส่งออก .cube");
  assert((await download).suggestedFilename().endsWith(".cube"));
  await tap("ใช้พรีเซ็ต");
  const film = p.locator(".veFilm");
  await film.tap({
    position: { x: (await film.boundingBox()).width / 4, y: 20 },
  });
  await p.locator(".keyBubble").waitFor();
  const strip = await film.boundingBox();
  const bubble = await p.locator(".keyBubble").boundingBox();
  const bar = await p.locator(".veFilm > span").boundingBox();
  assert(Math.abs(bubble.x + bubble.width / 2 - bar.x - bar.width / 2) < 1);
  assert(Math.abs(bar.x - strip.x - strip.width / 4) < 4);
  const ratio = await film
    .locator("canvas")
    .first()
    .evaluate((c) => c.width / c.height);
  assert(Math.abs(ratio - strip.width / strip.height) < 0.1);
  await tap("เพิ่มคีย์เฟรม");
  await tap("ลบคีย์เฟรม");
  await tap("เพิ่มคีย์เฟรม");
  await p.getByLabel("ซูม %", { exact: true }).fill("150");
  await video.evaluate((v) => (v.currentTime = 1));
  await p.waitForFunction(
    () => document.querySelector(".veFilm input").valueAsNumber === 1,
  );
  await p.getByLabel("ซูม %", { exact: true }).fill("200");
  await video.evaluate((v) => (v.currentTime = 0.75));
  await p.waitForFunction(
    () =>
      document.querySelector(".studioTools input[type=range]").value === "175",
  );
  await tap("สโคป");
  for (const mode of ["Histogram", "Waveform", "Vectorscope"]) {
    await tap(mode);
    await p.waitForTimeout(300);
    assert(
      await p.locator(".studioScope").evaluate((c) =>
        c
          .getContext("2d")
          .getImageData(0, 0, 256, 144)
          .data.some((x) => x > 100),
      ),
    );
  }
  await tap("ปักหมุด");
  await tap("สี");
  await p.locator(".studioScope").waitFor();
  await tap("กลับ");
  await p.locator(".photoRow button").first().tap();
  await p.locator(".veStage canvas").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".veStage video")?.readyState >= 2,
  );
  await tap("พรีเซ็ต");
  await tap("โปรไฟล์ LUT");
  assert.equal(await p.getByLabel("ความเข้ม LUT").inputValue(), "30");
  await tap("ใช้พรีเซ็ต");
  assert.equal(await p.locator(".veMarker").count(), 2);
  await p.locator(".veMarker").first().tap();
  await tap("ลบคีย์เฟรม");
  assert.equal(await p.locator(".veMarker").count(), 1);
  await tap("แสง");
  assert.equal(await p.locator(".keyBubble").count(), 0);
  console.log("studio tools and persistence ok");
} finally {
  await browser.close();
}
