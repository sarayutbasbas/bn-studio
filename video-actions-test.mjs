import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(4500);
  p.on("pageerror", console.error);
  if (process.env.NATIVE)
    await p.addInitScript(() => {
      delete window.VideoDecoder;
    });
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  const tap = (name) =>
    p
      .locator(".videoEdit")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  const popup = (label) =>
    p
      .locator(".editorDialog")
      .getByRole("button", { name: label, exact: true })
      .tap();
  await p.waitForFunction(() => {
    const c = document.querySelector(".veFilm canvas");
    return (
      c &&
      c.width >= 480 &&
      c.getContext("2d").getImageData(c.width - 1, 30, 1, 1).data[3] === 255
    );
  });
  console.log("frames OK");
  await tap("สี");
  await tap("ขาวดำ");
  await p.waitForTimeout(300);
  const data = () =>
    p.locator(".veStage > canvas").evaluate((c) => c.toDataURL());
  const mono = await data();
  await p.mouse.move(190, 215);
  await p.mouse.down();
  await p.locator(".veBefore").waitFor();
  await p.waitForTimeout(120);
  assert((await data()) !== mono);
  await p.mouse.up();
  await p.waitForTimeout(150);
  assert((await data()) === mono);
  assert(await p.locator('.vePlay [aria-label="เล่น"]').isVisible());
  await tap("เปรียบเทียบแบบเลื่อน");
  await p.locator(".veCompare input").fill("73");
  await p.waitForFunction(
    () => document.querySelector(".veCompare canvas")?.width > 300,
  );
  await tap("เปรียบเทียบแบบเลื่อน");
  console.log("hold and compare OK");
  await tap("เพิ่มเติม");
  await tap("คัดลอกพรีเซ็ต");
  await tap("ยืนยันการคัดลอก");
  await tap("ขาวดำ");
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  assert.equal(
    await p.locator(".videoEdit .monoSwitch").getAttribute("aria-pressed"),
    "true",
  );
  await tap("เพิ่มเติม");
  await tap("บันทึกพรีเซ็ต");
  await p.locator(".editorDialog input").first().fill("test video");
  await popup("บันทึก");
  await p
    .getByText("บันทึกพรีเซ็ตแล้ว", { exact: true })
    .first()
    .waitFor({ state: "attached" });
  await tap("เพิ่มเติม");
  await tap("รายละเอียดวิดีโอ");
  await p
    .locator(".photoDetails")
    .getByText("ข้อมูลวิดีโอ", { exact: true })
    .waitFor();
  await p
    .locator(".photoDetails dd")
    .filter({ hasText: /fps/ })
    .first()
    .waitFor();
  await popup("ปิด");
  await tap("พรีเซ็ต");
  await tap("ของคุณ");
  await tap("การตั้งค่าล่วงหน้าของผู้ใช้");
  await tap("test video");
  await tap("ใช้พรีเซ็ต");
  await tap("พรีเซ็ต");
  await tap("คลาสสิก");
  await tap("Alpine Film");
  await tap("Alpine Film");
  await p.getByLabel("จำนวน", { exact: true }).fill("50");
  await tap("ใช้พรีเซ็ต");
  await tap("แสง");
  assert.equal(
    await p
      .locator(".videoEdit")
      .getByLabel("คอนทราสต์", { exact: true })
      .inputValue(),
    "9",
  );
  await tap("พรีเซ็ต");
  await tap("คลาสสิก");
  await tap("Alpine Film");
  await p.getByLabel("จำนวน", { exact: true }).fill("100");
  await tap("กลับไปยังพรีเซ็ต");
  await tap("ยกเลิกการเลือกพรีเซ็ต");
  assert.equal(
    await p
      .locator(".videoEdit")
      .getByLabel("คอนทราสต์", { exact: true })
      .inputValue(),
    "9",
  );
  console.log("presets and details OK");
  await tap("เพิ่มเติม");
  await tap("ลบ");
  await popup("ยกเลิก");
  await tap("เพิ่มเติม");
  await tap("ลบ");
  await popup("ลบ");
  await p.locator(".videoEdit").waitFor({ state: "detached" });
  assert.equal(await p.locator(".mediaBadge[data-kind=video]").count(), 0);
  if (!process.env.WK) {
    const session = await p.context().newCDPSession(p);
    for (const label of ["รูปภาพ", "วิดีโอ", "ต่อภาพ", "ทั้งหมด"]) {
      for (const [type, x] of [
        ["touchStart", 70],
        ["touchMove", 165],
        ["touchMove", 265],
        ["touchEnd", 0],
      ])
        await session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x, y: 350 }] : [],
        });
      await p
        .locator(".galleryTabs [aria-pressed=true]")
        .filter({ hasText: label })
        .waitFor();
    }
  }
  console.log("actions OK");
} finally {
  await b.close();
}
