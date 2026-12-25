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
  assert.equal(await p.locator(".matchTools button").count(), 2);
  const mode = (name) => p.getByRole("tab", { name, exact: true });
  assert.equal(await mode("Natural").getAttribute("aria-selected"), "true");
  await mode("Portrait").tap();
  await p.locator(".matchTools input").setInputFiles("public/Dolomites.jpg");
  const row=await p.locator(".matchRun button").evaluateAll(els=>els.map(el=>[el.innerText,el.offsetTop,el.getBoundingClientRect().right]));
  assert.deepEqual(row.map(r=>r[0].trim()),["จับคู่จุด","จับคู่พื้นที่","จับคู่สี"]);
  assert.ok(row.every(r=>r[1]===row[0][1]&&r[2]<=390));
  await tap("จับคู่สี");
  await p.locator(".matchSections").waitFor({ timeout: 35000 });
  const section = (label) =>
    p
      .locator(".matchSections")
      .getByRole("button", { name: label, exact: true })
      .tap();
  for (const [name, defaults] of [
    ["พื้นฐาน", [100, 85, 100]],
    ["แสง", [85, 100, 100, 100]],
    ["สี", [90, 80]],
    ["ปกป้อง", [75, 50, 75, 65]],
  ]) {
    await section(name);
    assert.deepEqual(
      await p
        .locator(".studioTools input[type=range]")
        .evaluateAll((els) => els.map((e) => +e.value)),
      defaults,
    );
  }
  await section("แสง");
  await p.getByLabel("จับคู่คอนทราสต์", { exact: true }).fill("63");
  await section("พื้นฐาน");
  assert.equal(await mode("Portrait").getAttribute("aria-selected"), "true");
  const first = await frame();
  for (const name of [
    "Cinematic",
    "Exact Match",
    "Color Only",
    "Light Only",
    "Natural",
  ]) {
    await mode(name).tap();
    assert.equal(await mode(name).getAttribute("aria-selected"), "true");
    assert.equal(
      await p.getByLabel("จับคู่แสง", { exact: true }).count(),
      Number(name !== "Color Only"),
    );
    assert.equal(
      await p.getByLabel("จับคู่สี", { exact: true }).count(),
      Number(name !== "Light Only"),
    );
  }
  await p.locator(".matchTools input").setInputFiles(process.argv[2]);
  await p.getByLabel("เฟรมอ้างอิง", { exact: true }).fill("0.5");
  await p.waitForFunction(
    () =>
      document.querySelector(".gradeReference video")?.readyState >= 2 &&
      !document.querySelector(".gradeReference video").seeking,
  );
  const ref = p.locator(".gradeReference");
  const box = await ref.boundingBox();
  const close = await ref.locator("button").last().boundingBox();
  assert.equal(close.width, close.height);
  await p.mouse.move(box.x + box.width / 2, box.y + 48);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 120, box.y + 150, { steps: 5 });
  await p.mouse.up();
  assert.ok((await ref.boundingBox()).x > box.x + 80);
  await tap("ซ่อนมินิเรฟ");
  assert.ok(await ref.isHidden());
  await tap("แสดงภาพอ้างอิง");
  await tap("โหนดสี");
  const strength = p
    .locator(".nodeList [data-current=true] input[type=range]")
    .first();
  await strength.fill("50");
  assert.ok((await frame()) !== first);
  const tune = (label, value) =>
    p.getByLabel(label, { exact: true }).fill(String(value));
  await tap("Color Match");
  await tune("จับคู่แสง", 45);
  await tune("จับคู่สี", 70);
  await mode("Cinematic").tap();
  await tap("เอฟเฟค");
  await tap("เกรน");
  await tune("เกรน", 45);
  await tune("เกรนเคลื่อนไหว", 80);
  await tap("ฟิล์ม");
  await p.getByLabel("Halation", { exact: true }).fill("35");
  await tune("รักษาสีผิว", 70);
  await tune("ช่วงโทนผิว", 62);
  await tune("ไฮไลต์นุ่ม", 65);
  await tune("จุดเริ่มไฮไลต์", 55);
  await tune("รัศมี Halation", 75);
  await tune("จุดเริ่ม Halation", 45);
  const graded = await frame();
  assert.equal(
    graded === (await frame()),
    true,
    "paused grain must stay fixed",
  );
  await p.waitForTimeout(950);
  await p.reload();
  await p.locator("[data-tile]").first().tap();
  await tap("โหนดสี");
  assert.equal(await strength.inputValue(), "50");
  await tap("Color Match");
  await ref.locator("img").waitFor();
  assert.equal(await mode("Cinematic").getAttribute("aria-selected"), "true");
  assert.ok((await ref.boundingBox()).x > box.x + 80);
  await tap("ปิดภาพอ้างอิง");
  assert.equal(
    await p.getByLabel("จับคู่แสง", { exact: true }).inputValue(),
    "45",
  );
  await section("แสง");
  assert.equal(
    await p.getByLabel("จับคู่คอนทราสต์", { exact: true }).inputValue(),
    "63",
  );
  await tap("กลับ");
  await p.locator("[data-tile]").first().waitFor();
  if (process.argv[3]) {
    await p.locator("input[type=file]").first().setInputFiles(process.argv[3]);
    await p.locator(".veFilm canvas").waitFor();
    await tap("กลับ");
    await p.locator("[data-tile]").nth(1).waitFor();
  }
  await tap("เลือกภาพ");
  await p.locator(".selectAllPhotos").tap();
  await tap("ส่งออกวิดีโอที่เลือก");
  await tap("เริ่มส่งออก");
  await p
    .locator(".batchVideo a")
    .nth(process.argv[3] ? 1 : 0)
    .waitFor({ timeout: 25000 });
  console.log("match recovery and batch ok");
} finally {
  await b.close();
}
