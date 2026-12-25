import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  for (const video of [false, true]) {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(5500);
    p.on("pageerror", console.error);
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles(video ? process.argv[2] : "public/Dolomites.jpg");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    if (video)
      await p.waitForFunction(
        () => document.querySelector(".veStage video")?.readyState >= 2,
      );
    if (!video) {
      await p.waitForFunction(
        () => document.querySelector(".viewport>canvas")?.width === 2048,
      );
      if (!(await p.locator(".curveOpen").isVisible())) await tap("แสง");
      await tap("เคิร์ฟ");
      await p.waitForTimeout(350);
      const graph = p.locator(".curve");
      const box = await graph.boundingBox(),
        img = await p.locator(".viewport > canvas").boundingBox();
      console.log("curve", box, img);
      assert(Math.abs(box.y + box.height / 2 - img.y - img.height / 2) < 2);
      await graph.tap({ position: { x: 96, y: 82 } });
      assert.equal(await graph.locator("circle").count(), 3);
      await tap("ยกเลิก");
      await tap("เคิร์ฟ");
      assert.equal(await graph.locator("circle").count(), 2);
      await tap("เสร็จสิ้น");
    }
    await tap("ครอป");
    await tap("พลิกแนวตั้ง");
    await tap("พลิกแนวตั้ง");
    if (!video) await tap("สลับแนวตั้งและแนวนอน");
    await tap("อัตราส่วน");
    await tap("4 × 5");
    await tap("ใช้การครอป");
    await p.waitForTimeout(400);
    await tap(video ? "ส่งออกวิดีโอ" : "ส่งออก");
    const sheet = p.locator(".exportSheet");
    const check = async () => {
      for (const btn of await sheet
        .locator(".sheetHead .backToLibrary")
        .all()) {
        const r = await btn.boundingBox();
        assert(Math.abs(r.width - 44) < 0.01);
        assert(Math.abs(r.height - 44) < 0.01);
      }
    };
    await check();
    if (video)
      await p.waitForFunction(
        () => document.querySelector(".veStage video")?.readyState >= 2,
      );
    if (!video) {
      assert.equal(await sheet.getByText("ส่งออกเป็น").count(), 0);
      assert(!(await p.locator("main > nav").isVisible()));
    }
    await tap("เพิ่มเส้นขอบและแชร์…");
    await check();
    await tap("ใช้ข้อมูลใหม่");
    await tap("ใช้ข้อมูลเดิม");
    await tap("ด้านเท่า");
    const preview = sheet.locator(".borderPreview img");
    await p.waitForFunction(
      () => document.querySelector(".borderPreview img")?.naturalWidth > 1,
    );
    await p.waitForTimeout(650);
    const first = await preview.boundingBox();
    await tap("4:5");
    await p.waitForTimeout(250);
    console.log(video ? "video" : "photo", first, await preview.boundingBox());
    assert.deepEqual(await preview.boundingBox(), first);
    if (process.env.EXPORT_PAIR) {
      await p.evaluate(() =>
        Object.defineProperty(navigator, "canShare", { value: () => false }),
      );
      for (const [index, choice] of ["4:5", "ด้านเท่า"].entries()) {
        if (index) {
          await sheet.getByRole("button", { name: "เสร็จสิ้น" }).tap();
          await tap(video ? "ส่งออกวิดีโอ" : "ส่งออก");
          await tap("เพิ่มเส้นขอบและแชร์…");
          await tap(choice);
        }
        const pending = p.waitForEvent("download", { timeout: 30000 });
        await tap("บันทึกพร้อมเส้นขอบ");
        if (video) await sheet.locator("a[download]").tap({ timeout: 30000 });
        await (
          await pending
        ).saveAs("/tmp/StudioBN-check-" + index + (video ? ".mp4" : ".jpg"));
      }
    }
    await p.close();
  }
} finally {
  await b.close();
}
