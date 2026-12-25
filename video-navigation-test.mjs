import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  p.setDefaultTimeout(6000);
  p.on("pageerror", console.error);
  await p.addInitScript(() => {
    window.motionCalls = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data, ...args) {
      if (data?.file && data.duration && "native" in data) window.motionCalls++;
      if (data?.file && data.native === false && data.duration) {
        this.dispatchEvent(
          new MessageEvent("message", {
            data: { error: "decoder unavailable" },
          }),
        );
        return;
      }
      if (data?.native) window.nativeUsed = true;
      return post.call(this, data, ...args);
    };
  });
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const video = await readFile(process.argv[2]);
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles([
      { name: "a.mp4", mimeType: "video/mp4", buffer: video },
      { name: "b.mp4", mimeType: "video/mp4", buffer: video },
      {
        name: "c.jpg",
        mimeType: "image/jpeg",
        buffer: await readFile("public/Alps.jpg"),
      },
    ]);
  const tap = (name) =>
    p
      .locator(".videoEdit")
      .getByRole("button", { name, exact: true })
      .first()
      .tap();
  const tab = (name) =>
    p.locator(".galleryTabs").getByText(name, { exact: true }).tap();
  const stage = p.locator(".veStage > canvas");
  const swipe = async (selector, reverse = false) => {
    const box = await selector.boundingBox();
    const y = box.y + box.height * 0.45;
    await p.mouse.move(reverse ? 110 : 280, y);
    await p.mouse.down();
    await p.mouse.move(reverse ? 280 : 110, y, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(750);
  };
  await p.locator(".photoRow [data-tile]").nth(2).waitFor();
  await tab("วิดีโอ");
  await p.locator(".photoRow button").first().tap();
  await stage.waitFor();
  await tap("เสร็จสิ้น");
  await p.waitForTimeout(350);
  const rect = await stage.boundingBox();
  const startY = rect.y + rect.height * 0.35;
  await p.mouse.move(195, startY);
  await p.mouse.down();
  const dock = await p.locator(".veDock").boundingBox();
  await p.mouse.move(195, dock.y + 20, { steps: 10 });
  assert(
    await p.evaluate(
      (y) => !!document.elementFromPoint(195, y)?.closest(".veDock"),
      dock.y + 12,
    ),
  );
  await p.mouse.up();
  await stage.waitFor({ state: "detached" });
  assert.equal(await p.locator(".photoRow button").count(), 2);
  await p.locator(".photoRow button").first().tap();
  await stage.waitFor();
  await tap("เปรียบเทียบแบบเลื่อน");
  const box = await p.locator(".veCompare").boundingBox();
  await p.mouse.move(195, box.y + 120);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.8, box.y + 120, { steps: 8 });
  await p.mouse.up();
  assert(+(await p.locator(".veCompare input").inputValue()) > 78);
  await tap("เปรียบเทียบแบบเลื่อน");
  await tap("สี");
  await tap("ขาวดำ");
  const src = () => p.locator(".veStage video").evaluate((v) => v.src);
  const original = await src();
  await p.evaluate(() => {
    const old = document.querySelector(".veStage video");
    window.swapFrames = [];
    function sample() {
      const current = document.querySelector(".veStage video");
      const cover = document.querySelector(".veStage .swipeNeighbor");
      if (current && current !== old) {
        window.swapFrames.push({
          cover: !!cover,
          ready: current.readyState >= 2,
        });
        if (!cover && current.readyState >= 2) return;
      }
      window.swapFrame = requestAnimationFrame(sample);
    }
    sample();
  });
  await swipe(stage);
  assert.notEqual(await src(), original);
  const frames = await p.evaluate(() => {
    cancelAnimationFrame(window.swapFrame);
    return window.swapFrames;
  });
  assert(
    frames.some((f) => f.cover) && frames.every((f) => f.cover || f.ready),
  );
  await swipe(stage, true);
  assert.equal(await p.locator(".veTabs .selected").innerText(), "สี");
  assert.equal(
    await p.locator(".videoEdit .monoSwitch").getAttribute("aria-pressed"),
    "true",
  );
  console.log("compare, video tab and edits OK");
  await tap("กันสั่น");
  await tap("วิเคราะห์การเคลื่อนไหว");
  await p.getByLabel("ระดับกันสั่น").waitFor({ timeout: 18000 });
  assert(await p.evaluate(() => window.nativeUsed));
  console.log("native fallback OK");
  const calls = await p.evaluate(() => window.motionCalls);
  const strength = await p.getByLabel("ระดับกันสั่น").inputValue();
  await tap("เสร็จสิ้น");
  await p.waitForTimeout(350);
  const handle = await p.getByRole("slider", { name: "จุดเริ่มต้น" }).boundingBox();
  await p.mouse.move(handle.x + 10, handle.y + 10);
  await p.mouse.down();
  await p.mouse.move(handle.x + 60, handle.y + 10, { steps: 6 });
  await p.mouse.up();
  const oldDuration = Number(
    await p.locator(".veFilm input").getAttribute("max"),
  );
  await tap("ตัดต่อ");
  assert(
    Number(await p.locator(".veFilm input").getAttribute("max")) < oldDuration,
  );
  await tap("กันสั่น");
  assert.equal(await p.getByLabel("ระดับกันสั่น").inputValue(), strength);
  assert.equal(await p.evaluate(() => window.motionCalls), calls);
  console.log("trim retains stabilization without analysis");
  await tap("กลับ");
  await tab("ทั้งหมด");
  const types = await p
    .locator(".photoRow button .mediaBadge")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.kind));
  const i = types.findIndex(
    (kind, i) => kind === "video" && types[(i + 1) % types.length] === "photo",
  );
  assert(i >= 0);
  await p.locator(".photoRow button").nth(i).tap();
  await stage.waitFor();
  const button = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const saveLook = async (name) => {
    await button("เพิ่มเติม");
    await button("บันทึกพรีเซ็ต");
    await p.locator(".editorDialog input").first().fill(name);
    await p
      .locator(".editorDialog")
      .getByRole("button", { name: "บันทึก", exact: true })
      .tap();
    await p.locator(".editorDialog").waitFor({ state: "hidden" });
  };
  const chooseLook = async (name) => {
    await button("พรีเซ็ต");
    await button("ของคุณ");
    await button("การตั้งค่าล่วงหน้าของผู้ใช้");
    await button(name);
    await button("ใช้พรีเซ็ต");
  };
  await p.locator('.veControls input[aria-label="การรับแสง"]').fill("0.65");
  await saveLook("From video");
  await swipe(stage);
  await p.locator(".viewport > canvas").first().waitFor();
  assert.equal(await stage.count(), 0);
  await chooseLook("From video");
  await button("ปรับแต่ง");
  await button("แสง");
  const light = p.locator('main input[aria-label="การรับแสง"]').first();
  assert.equal(await light.inputValue(), "0.65");
  await light.fill("0.35");
  await saveLook("From photo");
  await swipe(p.locator(".viewport > canvas").first(), true);
  await stage.waitFor();
  await chooseLook("From photo");
  assert.equal(
    await p.locator('.veControls input[aria-label="การรับแสง"]').inputValue(),
    "0.35",
  );
  await tap("กลับ");
  await tab("รูปภาพ");
  assert.equal(await p.locator(".photoRow button").count(), 1);
  console.log("mixed navigation OK");
} finally {
  await b.close();
}
