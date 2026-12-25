import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
const p = await b.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
p.setDefaultTimeout(12000);
p.on("pageerror", console.error);
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 180));
});
const el = (s) => p.locator(s).first();
try {
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  if (process.env.GALLERY) {
    await el("input[type=file]").setInputFiles([
      process.argv[2],
      "public/Dolomites.jpg",
    ]);
    await el("[data-kind=video]").waitFor();
  }
  await el(".coLaunch").tap();
  if (process.env.GALLERY) {
    await el(".coMovie").tap();
    await p
      .locator(".coGrid button")
      .filter({ hasNot: p.locator(".coMovie") })
      .first()
      .tap();
  } else
    await el(".collage input[type=file]").setInputFiles(
      process.env.EIGHT
        ? Array.from({ length: 8 }, (_, i) => ({
            name: i + ".mp4",
            mimeType: "video/mp4",
            buffer: readFileSync(process.argv[2]),
          }))
        : [...process.argv.slice(2, 4), "public/Dolomites.jpg"],
    );
  await el(".coMovie").waitFor();
  await el(".coTray .coPrimary").tap();
  await el(".coStage canvas").waitFor();
  const frame = () =>
    el(".coStage canvas").evaluate((c) => c.toDataURL().length);
  const tap = (name) =>
    p
      .locator(".collage")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  if (process.env.TIMING) {
    await tap("ของฉัน");
    await p.getByPlaceholder("ชื่อแม่แบบ").fill("ทดสอบ");
    await el(".coOptions form button").tap();
    await tap("ทดสอบ · 3 ช่อง");
    await tap("ช่วงคลิป");
    const rows = p.locator(".coOptions article");
    await rows.nth(1).locator("input[type=radio]").check();
    await rows.first().locator("input[type=checkbox]").check();
    const range = p.locator(".coOptions input[type=number]");
    for (const [i, t] of ["0.1", "0.6", "0.2", "1.7"].entries())
      await range.nth(i).fill(t);
    await el(".coOptions header button:last-child").tap();
  }
  await tap("จัดรูป");
  await tap("เลือกทุกรูป");
  await p.locator(".coPhoto input[aria-label=การรับแสง]").fill("0.4");
  await tap("เลือกทุกรูป");
  assert.equal(await p.locator(".coPhoto [aria-label=แก้ไขมาสก์]").count(), 0);
  await el(".coPlayback").tap();
  await p.waitForTimeout(500);
  const live = await frame();
  await p.waitForTimeout(300);
  assert.notEqual(await frame(), live);
  await el(".coPlayback").tap();
  await p.waitForTimeout(100);
  const edge = () =>
    el(".coStage canvas").evaluate((c) => Math.max(c.width, c.height));
  const low = await edge();
  await tap("พรีวิว HD");
  assert.ok((await edge()) > low);
  await tap("พรีวิว HD");
  assert.equal(await edge(), low);
  const paused = await frame();
  await p.waitForTimeout(250);
  assert.equal(await frame(), paused);
  await tap("ครอป");
  await tap("หมุนขวา");
  await tap("ใช้การครอป");
  await tap("เบลอ");
  await p.locator(".coPhoto input[aria-label=เบลอทั้งภาพ]").fill("15");
  await p.getByLabel("ดูตัวอย่าง", { exact: true }).first().tap();
  await p.waitForTimeout(500);
  const one = await frame();
  await p.waitForTimeout(500);
  assert.notEqual(await frame(), one);
  await el('.coTop button[aria-label="แก้ไข"]').tap();
  await el(".collage .coPrimary").tap();
  await p
    .getByText(process.env.KEEP ? "ใช้ข้อมูลเดิม" : "ใช้ข้อมูลใหม่", { exact: true })
    .tap();
  if (process.env.EDGE)
    await p.getByLabel("ความละเอียดวิดีโอ").selectOption(process.env.EDGE);
  await p.getByRole("button", { name: "บันทึกวิดีโอ", exact: true }).tap();
  await el(".videoEdit").waitFor({ timeout: 30000 });
  const bytes = await p.evaluate(async () => {
    const request = (req) =>
      new Promise((resolve) => (req.onsuccess = () => resolve(req.result)));
    const db = await request(indexedDB.open("StudioBN"));
    const files = await request(
      db.transaction("files").objectStore("files").getAll(),
    );
    const movie = files.find(
      (f) =>
        (f.file?.name ?? f.name)?.startsWith("StudioBN-") &&
        (f.file?.type ?? f.type) === "video/mp4",
    );
    if (!movie) throw Error("Missing MP4");
    const bytes = movie.file
      ? await movie.file.arrayBuffer()
      : (movie.bytes ??
        (await new Blob(
          Array.from(
            { length: movie.chunks },
            (_, i) =>
              files.find((f) => f.id[0] === movie.id && f.id[1] === i).bytes,
          ),
        ).arrayBuffer()));
    return Array.from(new Uint8Array(bytes));
  });
  if (process.argv[4]) writeFileSync(process.argv[4], Buffer.from(bytes));
  console.log("OK", bytes.length);
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-450));
  throw e;
} finally {
  await b.close();
}
