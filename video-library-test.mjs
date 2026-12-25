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
  await p.locator(".nodeName img").first().waitFor();
  await tap("ล็อกโหนด 1");
  assert(await p.getByLabel("ลบโหนด 1").isDisabled());
  await tap("ปลดล็อกโหนด 1");
  for (const title of ["Snapshot", "พรีเซ็ตโหนด"]) {
    await tap(title);
    await tap("บันทึก " + title);
    await p.locator(".editorDialog").getByText("บันทึก", { exact: true }).tap();
    await p.locator(".nodeLibrary > div").first().waitFor();
    await tap(title);
    await tap("เพิ่มโหนด");
    assert.equal(await p.locator(".nodeName").count(), 2);
    await tap(title);
    await p.locator(".nodeLibrary > div button").first().tap();
    assert.equal(await p.locator(".nodeName").count(), 1);
  }
  await tap("ล็อกโหนด 1");
  await tap("กลับ");
  await p.locator(".photoRow button[data-tile]").first().tap();
  await p.locator(".veFilm canvas").waitFor();
  // Reopening a clip can restore its last tool automatically.
  if(!await p.locator(".nodeSheet").isVisible())await tap("โหนดสี");
  await tap("ปลดล็อกโหนด 1");
  await tap("Snapshot");
  await p.locator(".nodeLibrary > div button").first().tap();
  await tap("กลับ");
  await p.locator(".photoRow button[data-tile]").first().waitFor();
  if (process.argv[3]) {
    await p.locator("input[type=file]").first().setInputFiles(process.argv[3]);
    await p.locator(".veFilm canvas").waitFor();
    await tap("โหนดสี");
    await tap("Snapshot");
    assert.equal(await p.locator(".nodeLibrary > div").count(), 0);
    await tap("พรีเซ็ตโหนด");
    await p.locator(".nodeLibrary > div button").first().tap();
    await tap("แสง");
    assert.equal(await exposure.inputValue(), "-0.72");
  }
  console.log("library OK");
} finally {
  await b.close();
}
