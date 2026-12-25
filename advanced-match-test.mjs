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
    await p.waitForTimeout(1100);
    return p
      .locator(".veStage > canvas")
      .first()
      .evaluate((c) => c.toDataURL());
  };
  await tap("กันสั่น");
  const analysis = await p.locator(".veAnalyze").boundingBox();
  assert.ok(
    analysis.width < 260 && Math.abs(analysis.x + analysis.width / 2 - 195) < 1,
  );
  const clock = await p.locator(".veClock").boundingBox();
  const play = await p.locator(".vePlay > button").boundingBox();
  const film = await p.locator(".veFilm").boundingBox();
  assert.ok(
    clock.y + clock.height <= play.y + 1 &&
      film.x > clock.x + clock.width &&
      Math.abs(film.x + film.width + 16 - 380) < 2,
  );
  await tap("Color Match");
  assert.equal(await p.locator(".matchTools button").count(), 1);
  const mode = (name) => p.getByRole("tab", { name, exact: true });
  assert.equal(await mode("Natural").getAttribute("aria-selected"), "true");
  await mode("Portrait").tap();
  await p.locator(".matchTools input").setInputFiles("public/Dolomites.jpg");
  for (const name of ["จับคู่จุด", "จับคู่พื้นที่"]) {
    await tap(name);
    for (const label of ["REF", "ต้นฉบับ"]) {
      const c = p.locator('.matchPicker canvas[aria-label="' + label + '"]');
      const box = await c.boundingBox();
      await p.mouse.move(box.x + box.width * 0.38, box.y + box.height * 0.35);
      await p.mouse.down();
      await p.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.58);
      await p.mouse.up();
    }
  }
  await p.getByLabel("น้ำหนักคู่ 1").fill("45");
  await p.getByLabel("สร้าง 6 โหนดอัตโนมัติ").uncheck();
  await tap("จับคู่สี");
  await p.locator(".matchSections").waitFor({ timeout: 35000 });
  console.log(await p.locator(".videoMatchActions details").textContent());
  const first = await frame();
  await tap("แยกเป็น 6 โหนด");
  await p
    .getByRole("button", { name: "แยกเป็น 6 โหนด" })
    .waitFor({ state: "hidden" });
  assert.ok(first === (await frame()), "fused match should preserve pixels");
  const file = p.waitForEvent("download");
  await tap("ส่งออก Match .cube");
  console.log((await file).suggestedFilename());
  await tap("บันทึกพรีเซ็ต Match");
  await p
    .locator("input[type=text]:visible,input:not([type]):visible")
    .last()
    .fill("test match");
  await p.getByRole("button", { name: "บันทึก", exact: true }).last().tap();
  await tap("พรีเซ็ต");
  await tap("ของคุณ");
  async function useMatch() {
    await tap("การตั้งค่าล่วงหน้าของผู้ใช้");
    await p.locator(".preset button").filter({ hasText: "test match" }).tap();
    await p.locator(".preset button[aria-pressed=true]").waitFor();
  }
  await useMatch();
  await p.reload();
  await p.locator("[data-tile]").first().waitFor();
  await p.locator("input[type=file]").first().setInputFiles("public/Alps.jpg");
  await tap("พรีเซ็ต");
  await tap("ของคุณ");
  await useMatch();
  if (process.env.STUDIO_URL) {
    const scores = await p.evaluate(async () => {
      const { captureMatch } = await import("/matchScene.ts");
      const { matchScore } = await import("/colorMatch.ts");
      const imgs = await Promise.all(
        ["Alps", "Dolomites", "Desert"].map(async (n) => {
          const i = new Image();
          i.src = "/" + n + ".jpg";
          await i.decode();
          return captureMatch(i);
        }),
      );
      const { matchFit, matchCube, matchGrade, regionMean } =
        await import("/colorMatch.ts");
      const m = matchGrade(imgs[0], imgs[1], []);
      const original = matchCube(matchFit(m));
      m.cm119 = 1;
      [...regionMean(imgs[0]), ...regionMean(imgs[2]), 0].forEach(
        (x, i) => (m["cm" + (120 + i)] = x),
      );
      const diff = (w) => {
        m.cm126 = w;
        return matchCube(matchFit(m)).reduce(
          (s, v, i) => s + Math.abs(v - original[i]),
          0,
        );
      };
      if (diff(0) !== 0 || diff(0.5) <= 0 || diff(0.5) >= diff(1))
        throw Error("weight");
      return imgs.map((i) => matchScore(imgs[0], i, []));
    });
    console.log(scores);
    assert.equal(scores[0].overall, 100);
    assert.ok(scores[2].overall < 100);
  }
} finally {
  await b.close();
}
