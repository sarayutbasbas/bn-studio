import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(18000);
  await p.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => {
      window.shared = files[0].size;
    };
  });
  let failed = false;
  await p.route("**/assets/index-*.js", (r) => {
    if (failed) return r.continue();
    failed = true;
    return r.abort();
  });
  await p.goto("http://localhost:9001").catch(() => {});
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas")?.width === 2048,
  );
  assert.ok(failed && p.url().includes("restart"));
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  for (const name of ["ขยาย", "เต็มจอ", "ย่อ", "เต็มจอ"]) {
    await tap(name);
    console.log(
      name,
      await p
        .locator(".viewport > canvas")
        .evaluate((el) => el.style.transform),
    );
  }
  await tap("ส่งออก");
  await tap("เพิ่มเส้นขอบและแชร์…");
  await tap("แชร์ภาพพร้อมเส้นขอบ");
  await p.waitForFunction(() => window.shared > 0);
  console.log("auto share OK");
} finally {
  await b.close();
}
