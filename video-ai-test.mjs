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
  const single = await frame();
  await tap("โหนดสี");
  let frames = 0;
  await p.route("**/api/edit**", async (route) => {
    const body = route.request().postDataBuffer();
    frames = body.toString("latin1").split("image/jpeg").length - 1;
    const keys =
      "olive faces exposure contrast high shadow white black temp tint mixer3 mixer4 mixer5 vib sat grade0 grade1 grade6 grade7 vignette";
    await route.fulfill({
      json: Object.fromEntries(
        keys.split(" ").map((k) => [k, k === "exposure" ? 0.41 : 5]),
      ),
    });
  });
  if (process.env.LOOK) {
    await tap(process.env.LOOK);
    await p.locator('input[aria-label="สมดุลแสง"]').waitFor();
    assert.equal(frames, 0);
    await tap("โหนดสี");
    assert.equal(await p.locator(".nodeList > div").count(), 4);
    assert.ok(
      (await p.locator(".nodeList").innerText()).includes(process.env.LOOK),
    );
    console.log("local OK", process.env.LOOK);
  } else {
    await p.locator(".autoGrade").tap();
    await tap("ปรับสีอัตโนมัติ");
    await p
      .waitForFunction(
        () =>
          document.querySelector('.veControls input[aria-label="การรับแสง"]')
            ?.value === "0.41",
        null,
        { timeout: 10000 },
      )
      .catch(async (e) => {
        console.log(await p.locator("body").innerText());
        throw e;
      });
    assert.equal(frames, 4);
    await tap("โหนดสี");
    assert.equal(await p.locator(".nodeList > div").count(), 4);
    await tap("ทำสำเนา");
    assert.equal(await p.locator(".nodeList > div").count(), 5);
    assert.ok(await p.locator(".autoGrade").isDisabled());
    assert.ok(await p.locator(".nodeActions button").first().isDisabled());
    console.log("video AI OK");
  }
} finally {
  await b.close();
}
