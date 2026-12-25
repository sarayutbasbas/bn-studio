import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
// Run against Vite with a 2s two-colour MP4 cut at 1s and two other clips.
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const input = p.locator("input[type=file]").first();
  await input.setInputFiles(process.argv.slice(2));
  await p.locator("[data-tile]").nth(2).waitFor();
  for(const i of [0,2]){
    await p.locator("[data-tile]").nth(i).tap();
    await p.locator(".veFilm canvas").waitFor();
    await p.locator('.veControls input[aria-label="การรับแสง"]').fill("0.10");
    await p.waitForTimeout(500);
    await tap("กลับ");
    await p.locator("[data-tile]").first().waitFor();
  }
  await p.locator("[data-tile]").nth(1).tap();
  await p.locator(".veFilm canvas").waitFor();
  await tap("Color Match");
  await tap("จับคู่กับคลิป");
  const options=p.locator(".matchSources input");
  assert.equal(await options.count(),2);
  await options.last().check();
  assert.equal(await p.locator(".matchSources input:checked").count(),1);
  await tap("เริ่มจับคู่สี");
  const popup=p.locator(".busy .peopleProgress");
  await popup.waitFor();
  const box=await popup.boundingBox();
  assert.ok(Math.abs(box.y+box.height/2-422)<10);
  await p.locator(".matchSections").waitFor();
  await p.locator(".matchTools input").setInputFiles(process.argv[2]);
  await tap("เลือกหลายคลิป");
  const items = p.locator(".matchClipRow button");
  assert.ok((await items.count()) >= 2);
  await items.first().tap();
  await items.nth(1).tap();
  await tap("จับคู่และบันทึก 2 คลิป");
  await p.getByRole("button", { name: "จับคู่สี", exact: true }).last().tap();
  await p.locator(".matchClipRow").waitFor({ state: "detached" });
  await p.getByRole("button", { name: "เลือกหลายคลิป", exact: true }).waitFor();
  assert.equal(await items.count(), 0);
  await tap("กลับ");
  await p.locator("[data-tile]").first().waitFor();
  const records = await p.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) =>
      d.name.toLowerCase().includes("studio"),
    ).name;
    const db = await new Promise((r) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => r(req.result);
    });
    return new Promise((r) => {
      const req = db.transaction("photos").objectStore("photos").getAll();
      req.onsuccess = () =>
        r(
          req.result.map((p) => [
            p.videoGrade?.global.cm12,
            p.videoGrade?.global.cm200,
            p.videoGrade?.global.cm201,
            p.videoGrade,
          ]),
        );
    });
  });
  console.log(records.map((r) => r.slice(0, 3)));
  assert.ok(records.every((r) => r[0] === 2));
  assert.ok(records.some((r) => r[1] === 1 && Math.abs(r[2] - 1) < 0.05));
  if (process.env.STUDIO_URL) {
    const hashes = await p.evaluate(
      async (g) => {
        const { pipeline } = await import("/videoGrade.ts");
        const src = document.createElement("canvas"),
          out = document.createElement("canvas");
        src.width = 128;
        src.height = 64;
        const ctx = src.getContext("2d"),
          gradient = ctx.createLinearGradient(0, 0, 128, 0);
        gradient.addColorStop(0, "#283d60");
        gradient.addColorStop(1, "#ffc895");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 64);
        const pipe = pipeline(out, 128, 64);
        try {
          return [0.1, 0.9, 1.5, 0.2].map((t) => {
            pipe.render(g, t, true, src);
            return out.toDataURL();
          });
        } finally {
          pipe.dispose();
        }
      },
      records.find((r) => r[1] === 1)[3],
    );
    assert.ok(
      hashes[0] === hashes[1] &&
        hashes[0] === hashes[3] &&
        hashes[0] !== hashes[2],
      "stable by scene in both seek directions",
    );
  }
} finally {
  await browser.close();
}
