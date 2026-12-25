import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathFor } from "./stabilization/motion.js";
import { defaults } from "./stabilization/settings.js";
const rows = Array.from({ length: 120 }, (_, i) => [
  i / 30,
  0.02 * Math.sin(i * 0.1),
  0.04 * Math.cos(i * 0.06),
  0.003 * Math.sin(i),
  0.06,
  1,
  0,
  0,
]);
for (const profile of [0, 1, 2, 3, 4]) {
  const run = (opts) =>
    pathFor(rows, { ...defaults, profile, ...opts }, 16 / 9);
  const path = run({});
  assert(path.some((p) => p[4] !== 0));
  assert(run({ rolling: false }).every((p) => p[4] === 0));
  assert(
    run({ move: false, rotate: false, rolling: false }).every(
      (p) => p.slice(1, 5).every((v) => v === 0) && p[5] === 1,
    ),
  );
  assert(run({ zoom: 300 }).every((p) => p[5] >= 3));
  assert.notDeepEqual(path, run({ subjectLock: true }));
  assert.notDeepEqual(path, run({ readout: 32 }));
  if (profile === 3)
    assert.notDeepEqual(run({ radius: 0.05 }), run({ radius: 4 }));
}
console.log("Motion controls OK");
if (!process.argv[2]) process.exit(0);
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  const tap = (name) =>
    p
      .locator(".videoEdit")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  await p.locator(".veFilm canvas").waitFor();
  await tap("กันสั่น");
  await tap("ขั้นสูง");
  const panel = p.locator(".motionSettings");
  await panel.locator("select").first().selectOption("3");
  await panel.locator("input[type=range]").fill("1.25");
  await panel.getByRole("switch", { name: "ล็อกจุดกลางภาพสำหรับช็อตนิ่ง" }).tap();
  await panel.locator("select").nth(1).selectOption("24");
  await panel.locator("select").nth(2).selectOption("125");
  await panel.locator("select").nth(3).selectOption("2");
  await panel.getByRole("switch", { name: "เติมขอบภาพอัตโนมัติ" }).tap();
  await tap("ใช้ค่า");
  await p
    .locator(".motionProfiles [aria-pressed=true]", { hasText: "กำหนดเอง" })
    .waitFor({ timeout: 60000 });
  await tap("ขั้นสูง");
  assert.deepEqual(
    await panel.locator("select").evaluateAll((s) => s.map((e) => e.value)),
    ["3", "24", "125", "2"],
  );
  assert.equal(await panel.locator("input[type=range]").inputValue(), "1.25");
  assert.equal(await panel.getByRole("switch").last().isChecked(), false);
  await tap("ยกเลิก");
  console.log("Advanced settings UI OK");
} finally {
  await b.close();
}
