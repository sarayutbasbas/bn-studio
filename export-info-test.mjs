import { chromium } from "playwright";
import piexif from "piexifjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const date = "2019:04:05 11:22:33";
const input = {
  name: "camera.jpg",
  mimeType: "image/jpeg",
  buffer: Buffer.from(
    piexif.insert(
      piexif.dump({ "0th": { 271: "StudioTest" }, Exif: { 36867: date } }),
      fs.readFileSync("public/Dolomites.jpg", "binary"),
    ),
    "binary",
  ),
};
try {
  for (const collage of [false, true])
    for (const keep of [true, false]) {
      const p = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      p.setDefaultTimeout(15000);
      p.on("pageerror", console.error);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().tap();
      await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
      if (collage) await p.locator(".coLaunch").first().tap();
      await p
        .locator((collage ? ".collage " : "") + "input[type=file]")
        .first()
        .setInputFiles(input);
      if (collage) {
        await p.locator(".coTray .coPrimary").tap();
        await p.locator(".collage .coPrimary").tap();
      } else await click("ส่งออก");
      await click(keep ? "ใช้ข้อมูลเดิม" : "ใช้ข้อมูลใหม่");
      let data;
      if (collage) {
        await click("บันทึกภาพ");
        await p.locator(".collage").waitFor({ state: "hidden" });
        data = Buffer.from(
          await p.evaluate(async () => {
            const get = (q) =>
              new Promise((resolve) => (q.onsuccess = () => resolve(q.result)));
            const db = await get(indexedDB.open("StudioBN"));
            const [f] = await get(
              db.transaction("files").objectStore("files").getAll(),
            );
            return Array.from(new Uint8Array(f.bytes).slice(0, 4096));
          }),
        );
      } else {
        await click("ตั้งค่าการส่งออก");
        const dl = p.waitForEvent("download");
        await click("ดาวน์โหลดรูปภาพ");
        data = fs.readFileSync(await (await dl).path());
      }
      assert.equal(data.includes(date), keep);
      assert.equal(data.includes("StudioTest"), keep);
      console.log({ collage, keep, ok: true });
      await p.close();
    }
} finally {
  await browser.close();
}
