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
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", { value: () => false }),
  );
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.locator(".veFilm canvas").waitFor();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const frame = async () => {
    await p.waitForTimeout(250);
    return p
      .locator(".veStage > canvas")
      .first()
      .evaluate((c) => c.toDataURL());
  };
  const exposure = p.locator('.veControls input[aria-label="การรับแสง"]');
  await exposure.fill("-0.72");
  const panelHeight = (await p.locator(".vePanel").boundingBox()).height;
  const single = await frame();
  await tap("โหนดสี");
  await p.getByLabel("ชื่อโหนด").fill("แสงหลัก");
  await p.getByLabel("ชื่อโหนด").press("Enter");
  await tap("ทำสำเนา");
  assert.equal((await p.locator(".vePanel").boundingBox()).height, panelHeight);
  await tap("ล้างโหนดสีทั้งหมด");
  await p.locator(".editorDialog").getByText("รีเซ็ต", { exact: true }).tap();
  assert.equal(await p.locator(".nodeList > div").count(), 1);
  await p.locator(".nodeHead .finishSecondary").tap();
  await p.locator(".nodeSheet").waitFor({ state: "hidden" });
  await tap("แสง");
  assert.equal(await exposure.inputValue(), "0");
  await tap("ประวัติการแก้ไข");
  await tap("ย้อนกลับ");
  await tap("ย้อนกลับ");
  await tap("ทำซ้ำ");
  await tap("โหนดสี");
  assert.equal(await p.locator(".historyPanel").count(), 0);
  const firstStrength = p.getByLabel("ความเข้มโหนด 1", { exact: true });
  await firstStrength.fill("35");
  assert.equal(
    await p.getByLabel("ความเข้มโหนด 2", { exact: true }).inputValue(),
    "100",
  );
  assert.equal(
    await p
      .locator(".nodeList [data-current=true] .nodeName")
      .getAttribute("aria-label"),
    "เลือกโหนด 2",
  );
  await firstStrength.fill("100");
  assert.equal(await p.locator(".nodeList > div").count(), 2);
  await tap("แสง");
  assert.equal(await exposure.inputValue(), "-0.72");
  assert.ok((await frame()) !== single);
  await tap("โหนดสี");
  await tap("ปิดโหนด 2");
  assert.ok((await frame()) === single);
  await tap("ลบโหนด 2");
  await p.locator(".editorDialog").getByText("ยกเลิก", { exact: true }).tap();
  assert.equal(await p.locator(".nodeList > div").count(), 2);
  await tap("ลบโหนด 2");
  await p.locator(".editorDialog").getByText("ลบ", { exact: true }).tap();
  assert.equal(await p.locator(".nodeList > div").count(), 1);
  await tap("เพิ่มโหนด");
  await tap("แสง");
  assert.equal(await exposure.inputValue(), "0");
  assert.ok((await frame()) === single);
  await tap("พรีเซ็ต");
  await tap("Cinematic");
  assert.equal(await p.locator(".pb .preset").count(), 8);
  await tap("Desert 35");
  await tap("ใช้พรีเซ็ต");
  const film = await frame();
  assert.ok(film !== single);
  await tap("โหนดสี");
  const grip = p.locator(".nodeGrip").nth(1);
  const pos = await grip.boundingBox();
  const x = pos.x + pos.width / 2,
    y = pos.y + pos.height / 2;
  if (process.env.WK) {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x, y - 56, { steps: 6 });
    await p.mouse.up();
  } else {
    const session = await p.context().newCDPSession(p);
    for (const [type, dy] of [
      ["touchStart", 0],
      ["touchMove", -28],
      ["touchMove", -56],
      ["touchEnd", 0],
    ])
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: y + dy }],
      });
  }
  assert.equal(await p.getByLabel("ชื่อโหนด").inputValue(), "");
  await tap("แสง");
  assert.ok((await frame()) !== film);
  await tap("โหนดสี");
  await tap("เลือกโหนด 2");
  assert(await p.locator(".nodeSheet").isVisible());
  assert.equal(await p.locator(".veTabs .selected").innerText(), "โหนดสี");
  await tap("แสง");
  assert.equal(await exposure.inputValue(), "-0.72");
  assert.ok(
    await p
      .locator(".vePanel .veTitle b")
      .innerText()
      .then((s) => s.includes("แสงหลัก")),
  );
  await tap("ส่งออกวิดีโอ");
  await tap("บันทึกลงในอุปกรณ์");
  const link = p.locator(".downloadLink");
  await link.waitFor({ timeout: 20000 }).catch(async (e) => {
    console.log((await p.locator("body").innerText()).slice(-480));
    throw e;
  });
  const done = p.waitForEvent("download");
  await link.tap();
  const file = await done;
  if (process.argv[3]) await file.saveAs(process.argv[3]);
  await p
    .locator(".exportResult")
    .getByRole("button", { name: "เสร็จสิ้น" })
    .tap();
  await tap("กลับ");
  await p.locator(".photoRow button[data-tile]").first().tap();
  await p.locator(".veFilm canvas").waitFor();
  assert.equal(await exposure.inputValue(), "-0.72");
  await tap("โหนดสี");
  assert.equal(await p.locator(".nodeList > div").count(), 2);
  assert.equal(await p.getByLabel("ชื่อโหนด").inputValue(), "แสงหลัก");
  console.log("nodes OK");
} finally {
  await b.close();
}
