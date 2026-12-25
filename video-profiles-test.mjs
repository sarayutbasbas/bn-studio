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
  await tap("ส่งออกวิดีโอ");
  await p
    .getByText(/ประมาณ/)
    .first()
    .waitFor();
  const down = p.waitForEvent("download");
  await tap("ส่งออกสี .cube");
  const lut = await down;
  assert(lut.suggestedFilename().endsWith(".cube"));
  const { readFileSync } = await import("node:fs");
  assert.equal(
    readFileSync(await lut.path(), "utf8")
      .trim()
      .split("\n").length,
    33 ** 3 + 4,
  );
  await tap("ตั้งค่าการส่งออก");
  const profile = p.getByLabel("พรีเซ็ตส่งออก");
  for (const [id, rate] of [
    ["youtube", 35],
    ["instagram", 8],
    ["tiktok", 10],
  ]) {
    await profile.selectOption(id);
    assert.equal(
      +(await p.getByLabel("บิตเรต", { exact: true }).inputValue()),
      rate,
    );
  }
  await p.waitForTimeout(500);
  const codecs = await p.getByLabel("ชนิดไฟล์", { exact: true }).innerText();
  console.log(codecs);
  if (process.env.HEVC && codecs.includes("HEVC"))
    await p.getByLabel("ชนิดไฟล์", { exact: true }).selectOption("2");
  await p.evaluate(() => {
    if (navigator.storage)
      Object.defineProperty(navigator.storage, "estimate", {
        configurable: true,
        value: async () => ({ quota: 10, usage: 9 }),
      });
  });
  if (await p.evaluate(() => !!navigator.storage)) {
    await tap("เริ่มส่งออก");
    await p.getByText(/พื้นที่เบราว์เซอร์ไม่พอ/).waitFor();
    await p.evaluate(() => delete navigator.storage.estimate);
    await tap("ตั้งค่าการส่งออก");
  }
  await tap("เริ่มส่งออก");
  await p
    .locator(".downloadLink")
    .waitFor({ timeout: 20000 })
    .catch(async (e) => {
      console.log((await p.locator("body").innerText()).slice(-500));
      throw e;
    });
  console.log(await p.getByText(/ตรวจแล้ว/).innerText());
  assert.equal(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem("StudioBN.videoExport.v1")).rate,
    ),
    10,
  );
  await p
    .locator(".exportResult")
    .getByRole("button", { name: "เสร็จสิ้น" })
    .tap();
  await tap("กลับ");
  await p.locator(".photoRow button[data-tile]").first().tap();
  await p.locator(".veFilm canvas").waitFor();
  await tap("ส่งออกวิดีโอ");
  await tap("ตั้งค่าการส่งออก");
  assert.equal(
    await p.getByLabel("เฟรมเรต", { exact: true }).inputValue(),
    "30",
  );
  assert.equal(await p.getByLabel("บิตเรต", { exact: true }).inputValue(), "10");
  console.log("profiles OK");
} finally {
  await b.close();
}
