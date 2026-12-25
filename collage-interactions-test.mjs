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
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:9001");
  await p.locator(".coLaunch").tap();
  await p
    .locator(".collage input[type=file]")
    .setInputFiles(["public/Lake.jpg", "public/Forest.jpg"]);
  await p.locator(".coTray .coPrimary").tap();
  await p.locator(".collage .coPrimary:enabled").waitFor();
  await p.locator(".collage .backToLibrary").tap();
  await p.locator(".coTray").waitFor();
  await p.evaluate(() => {
    window.decodeCount = 0;
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      window.decodeCount++;
      return decode.call(this);
    };
  });
  await p.locator(".coTray .coPrimary").tap();
  await p.locator(".coStage canvas").waitFor();
  assert.equal(await p.evaluate(() => window.decodeCount), 0);
  const canvas = p.locator(".coStage canvas");
  await p.waitForFunction(
    () => document.querySelector(".coStage canvas")?.width > 300,
  );
  const { x, y, width: w, height: h } = await canvas.boundingBox();
  const touch = await p.context().newCDPSession(p);
  async function drag(a, d) {
    for (const [type, v] of [
      ["touchStart", a],
      ["touchMove", d],
      ["touchEnd", d],
    ]) {
      await touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd" ? [] : [{ x: x + w * 0.24, y: y + h * v, id: 1 }],
      });
      await p.waitForTimeout(100);
    }
  }
  const snapshot = () => canvas.evaluate((c) => c.toDataURL("image/jpeg", 0.4));
  const changed = async (fn) => {
    const before = await snapshot();
    await fn();
    await p.waitForTimeout(230);
    assert.ok(before !== (await snapshot()), "no change " + fn);
  };
  async function send(type, ...xs) {
    await touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xs.map(([x, y], id) => ({ x, y, id })),
    });
    await p.waitForTimeout(120);
  }
  const title = await p.locator(".coTitle").boundingBox();
  await send("touchStart", [65, title.y + 15]);
  await send("touchMove", [65, title.y + 95]);
  await send("touchEnd");
  assert.equal(await p.locator(".coTitle").count(), 0);
  await send("touchStart", [65, 800]);
  await send("touchMove", [65, 700]);
  await send("touchEnd");
  await tap("3:4");
  const row = await p.locator(".coLayouts:not([inert])").boundingBox();
  await send("touchStart", [270, row.y - 24]);
  await send("touchMove", [80, row.y - 24]);
  await send("touchEnd");
  assert.equal(
    await p.locator(".coPanel>.coRow [aria-pressed=true]").innerText(),
    "3:4",
  );
  await send("touchStart", [210, row.y + 30]);
  await send("touchMove", [180, row.y + 30]);
  assert.ok((await p.locator(".coTrack").boundingBox()).x < -20);
  await send("touchEnd");
  await p.waitForTimeout(250);
  assert.ok(Math.abs((await p.locator(".coTrack").boundingBox()).x) < 1);
  for (const [from, to, ratio] of [
    [280, 110, "1:1"],
    [110, 280, "3:4"],
  ]) {
    await send("touchStart", [from, row.y + 32]);
    await send("touchMove", [to, row.y + 32]);
    await send("touchEnd");
    assert.equal(
      await p.locator(".coPanel>.coRow [aria-pressed=true]").innerText(),
      ratio,
    );
  }
  const before = await snapshot();
  const first = () => p.touchscreen.tap(x + w * 0.3, y + h * 0.22);
  await changed(first);
  assert.equal(await p.locator(".coPhoto img").count(), 0);
  await changed(first);
  assert.equal(before, await snapshot());
  await p.locator(".coPanel").evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)));
  const blank = () => p.touchscreen.tap(4, 90);
  await blank();
  await p.waitForTimeout(350);
  assert.ok(await p.locator(".coTabs").isVisible());
  assert.equal(await p.locator(".collage").getAttribute("data-preview"), null);
  assert.ok(await p.locator(".coPhoto").isHidden());
  await tap("จัดรูป");
  await p.locator(".coPhoto").waitFor();
  await tap("ดูตัวอย่าง");
  const editBox = await canvas.boundingBox();
  assert.equal((await p.locator(".coStage").boundingBox()).height, 844);
  assert.equal(await p.locator(".coPhoto").count(), 0);
  assert.ok(await p.locator('.coPreview[aria-label="แก้ไข"]').isVisible());
  assert.ok(await p.locator(".collage .historyToggle").isDisabled());
  assert.ok(await p.locator(".coPanel").isHidden());
  assert.deepEqual(await canvas.boundingBox(), editBox);
  await canvas.tap();
  assert.ok(await p.locator(".coPanel").isHidden());
  assert.deepEqual(await canvas.boundingBox(), editBox);
  await tap("แก้ไข");
  assert.ok(await p.locator(".coCollapsed .coTabs").isVisible());
  assert.deepEqual(await canvas.boundingBox(), editBox);
  assert.ok(await p.locator('.coPreview[aria-label="ดูตัวอย่าง"]').isVisible());
  assert.ok(await p.locator(".coPanel").isVisible());
  await tap("ดูตัวอย่าง");
  const back = p.locator(".collage .backToLibrary");
  assert.ok(await back.isVisible());
  await back.tap();
  assert.ok(await p.locator(".coPanel").isVisible());
  assert.equal(await p.locator(".collage").getAttribute("data-preview"), null);
  await tap("ดูตัวอย่าง");
  assert.ok(await p.locator(".coPanel").isHidden());
  assert.deepEqual(await canvas.boundingBox(), editBox);
  await send("touchStart", [145, 370], [245, 370]);
  await send("touchMove", [85, 370], [305, 370]);
  await send("touchEnd");
  assert.ok(
    await canvas.evaluate(
      (c) => new DOMMatrix(getComputedStyle(c).transform).a > 2,
    ),
  );
  await tap("แก้ไข");
  assert.deepEqual(await canvas.boundingBox(), editBox);
  assert.ok(await p.locator(".coTabs").isVisible());
  await tap("แม่แบบ");
  await p.waitForTimeout(250);
  assert.equal(before, await snapshot());
  await changed(() => drag(0.5, 0.6));
  const sample = (y) =>
    canvas.evaluate(
      (c, y) =>
        Array.from(
          c
            .getContext("2d")
            .getImageData(
              Math.floor(c.width / 2),
              Math.floor(c.height * y),
              1,
              1,
            ).data,
        ),
      y,
    );
  const original = await sample(0.3);
  await drag(0.25, 0.8);
  const moved = await sample(0.8);
  assert.ok(original.every((v, i) => Math.abs(v - moved[i]) < 20));
  const height = () =>
    p.locator(".coPanel").evaluate(async (panel) => {
      await Promise.allSettled(
        panel.getAnimations().map((animation) => animation.finished),
      );
      return panel.getBoundingClientRect().height;
    });
  await tap("จัดรูป");
  async function checkToolbars(name) {
    const drift = await p
      .getByRole("button", { name, exact: true })
      .first()
      .evaluate(async (button) => {
        const panel = button.closest(".coPanel");
        const bars = [...panel.querySelectorAll(".coActions,.coTabs")];
        const top = bars.map((el) => el.getBoundingClientRect().top);
        button.click();
        let max = 0;
        do {
          await new Promise(requestAnimationFrame);
          bars.forEach((el, i) => {
            max = Math.max(
              max,
              Math.abs(el.getBoundingClientRect().top - top[i]),
            );
          });
        } while (panel.getAnimations().some((a) => a.playState === "running"));
        return max;
      });
    assert.ok(drift < 1, name + " toolbar drift " + drift);
  }
  const lightHeight = await height();
  await tap("สี");
  await checkToolbars("ซูม");
  assert.ok((await height()) < lightHeight);
  await tap("เสร็จสิ้น");
  await height();
  const unfocused = await snapshot();
  await tap("จัดรูป");
  await height();
  assert.ok(unfocused !== (await snapshot()));
  await tap("แสง");
  assert.equal(await p.locator(".coTitle [aria-label=รีเซ็ต]").count(), 0);
  await p.screenshot({ path: "/tmp/co-mobile.png" });
  for (const name of ["หมุน 90°", "พลิกแนวนอน", "พลิกแนวตั้ง"])
    assert.equal(await p.locator(".coPhoto").getByText(name).count(), 0);
  assert.equal(await p.locator(".coPhoto").getByText("ฟิลเตอร์").count(), 0);
  const originalEdit = await snapshot();
  await p
    .locator(".coPhoto input[type=file]")
    .dispatchEvent("cancel", { bubbles: true });
  assert.ok(await p.locator(".coPhoto").isVisible());
  assert.equal(originalEdit, await snapshot());
  await tap("เลือกทุกรูป");
  const exposure = p.locator(".coPhoto input[aria-label=การรับแสง]");
  await exposure.fill("0.5");
  await tap("สี");
  assert.equal(await p.locator(".coActions [data-edited=true]").count(), 1);
  assert.equal(
    await p.locator(".coTabs [data-edited=true]").getAttribute("aria-label"),
    "จัดรูป",
  );
  await tap("เลือกทุกรูป");
  await first();
  await tap("แสง");
  assert.equal(await exposure.inputValue(), "0.5");
  await exposure.fill("0.2");
  await p.touchscreen.tap(x + w * 0.3, y + h * 0.8);
  assert.equal(await exposure.inputValue(), "0.5");
  await tap("สี");
  assert.equal(await p.locator(".coPhoto input[aria-label=อุณหภูมิ]").count(), 1);
  await tap("แสง");
  await changed(() =>
    p.locator(".coPhoto input[type=range]").first().fill("1"),
  );
  assert.equal(await p.locator(".coTitle [aria-label=รีเซ็ต]").count(), 1);
  assert.equal((await p.locator(".coTabs").innerText()).trim(), "");
  assert.deepEqual(
    await p.locator(".coPhoto .coActions button").allInnerTexts(),
    ["แสง", "สี", "เบลอ", "ซูม", "ครอป", "แทนที่"],
  );
  await tap("ครอป");
  await p.waitForTimeout(350);
  await p.screenshot({ path: "/tmp/cropmobile135.png" });
  await tap("อิสระ");
  await tap("หมุนขวา");
  await tap("พลิกแนวนอน");
  await tap("พลิกแนวตั้ง");
  assert.equal(await p.locator(".coCrop [role=switch]").count(), 0);
  await tap("รูปร่าง");
  await p.screenshot({ path: "/tmp/cropshape135.png" });
  await p.locator(".coCrop input[type=range]").first().fill("12");
  await tap("ลักษณะ");
  await tap("อัตราส่วน");
  await p.locator(".coCrop .cropMenu button").first().tap();
  await p.locator(".coCrop .cropMenu").waitFor({ state: "hidden" });
  await changed(() => tap("ใช้การครอป"));
  await changed(() =>
    p.locator(".coPhoto input[type=file]").setInputFiles("public/Alps.jpg"),
  );
  await tap("กรอบ");
  await height();
  const outer = p.locator(".coBorders input[aria-label=กรอบนอก]");
  const bottom = p.locator(".coBorders input[aria-label=ขอบล่าง]");
  await outer.fill("24");
  await changed(() => bottom.fill("125"));
  assert.equal(await outer.inputValue(), "24");
  await first();
  assert.equal(await bottom.inputValue(), "0");
  assert.equal(await outer.inputValue(), "0");
  await p.touchscreen.tap(x + w * 0.3, y + h * 0.8);
  assert.equal(await outer.inputValue(), "24");
  assert.equal(await bottom.inputValue(), "125");
  await bottom.fill("0");
  await outer.fill("0");
  await tap("ทั้งภาพ");
  assert.equal(await outer.inputValue(), "0");
  const panelTop = (await p.locator(".coPanel").boundingBox()).y;
  const imageBox = await canvas.boundingBox();
  assert.ok(imageBox.y + imageBox.height <= panelTop);
  const track = await p.locator(".coBorders .rangeTrack").first().boundingBox();
  const trackY = track.y + track.height / 2;
  await send("touchStart", [track.x + 10, trackY]);
  await send("touchMove", [track.x + 100, trackY]);
  assert.ok(await p.locator(".coTabs").isVisible());
  assert.ok(await p.locator(".coActions").isVisible());
  assert.deepEqual(await canvas.boundingBox(), imageBox);
  await send("touchEnd");
  assert.equal(await p.locator(".coTabs").isVisible(), true);
  await p.locator(".coBorders input[type=range]").first().fill("0");
  await p.screenshot({ path: "/tmp/coBorders.png" });
  const full = await height();
  assert.deepEqual(await p.locator(".coActions button").allInnerTexts(), [
    "ระยะห่าง",
    "รูปร่าง",
    "พื้นหลัง",
  ]);
  const blend = p.locator(".coBorders input[aria-label=ไร้รอยต่อ]");
  assert.equal(await blend.inputValue(), "0");
  assert.deepEqual(
    await p
      .locator(".coBorders input[type=range]")
      .evaluateAll((els) => els.map((el) => el.ariaLabel)),
    ["กรอบนอก", "ขอบล่าง", "กรอบใน", "ไร้รอยต่อ", "มุมมน"],
  );
  const marks = () =>
    p.locator(".coActions [data-edited=true]").allInnerTexts();
  assert.deepEqual(await marks(), []);
  await tap("พื้นหลัง");
  assert.ok((await height()) < full);
  await tap("โปร่งใส");
  assert.deepEqual(await marks(), ["พื้นหลัง"]);
  await tap("ไม่ใช้สี");
  assert.deepEqual(await marks(), []);
  await tap("เลือกสีพื้นหลังเอง");
  await p.screenshot({ path: "/tmp/coPicker.png" });
  await p.locator(".lipColors button").first().tap();
  await tap("เลือกสีพื้นหลังเอง");
  await tap("ระยะห่าง");
  await height();
  await checkToolbars("รูปร่าง");
  assert.ok((await height()) < full);
  await p.screenshot({ path: "/tmp/coShape139.png" });
  await changed(() => tap("วงรี"));
  await tap("ระยะห่าง");
  await tap("ทั้งภาพ");
  for (const range of await p.locator(".coBorders input[type=range]:not([aria-label=ไร้รอยต่อ])").all())
    await changed(() => range.fill("18"));
  assert.deepEqual(await marks(), ["ระยะห่าง", "รูปร่าง", "พื้นหลัง"]);
  const dot = (selector) =>
    p
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el, "::after").height);
  assert.equal(await dot(".coActions [data-edited=true]"), "2px");
  assert.equal(await dot(".coTabs [aria-label=กรอบ]"), "5px");
  await p.screenshot({ path: "/tmp/dots144.png" });
  // Whole-canvas mode has no selection outline.
  await p.waitForTimeout(200);
  const framed = await snapshot();
  await changed(() => blend.fill("25"));
  await changed(() => blend.fill("80"));
  assert.ok((await marks()).includes("ระยะห่าง"));
  await p.screenshot({ path: "/tmp/coBlend139.png" });
  assert.ok((await sample(0.6))[3] >= 253);
  await blend.fill("0");
  await p.waitForTimeout(200);
  assert.ok((await snapshot()) === framed);
  await blend.fill("60");
  await p.locator(".collage .coPrimary").tap();
  await p.locator(".coShade").getByRole("button", { name: "บันทึกภาพ" }).tap();
  await p.locator(".collage").waitFor({ state: "hidden", timeout: 30000 });
  assert.deepEqual(errors, []);
  console.log("collage touch and edits OK");
} finally {
  await b.close();
}
