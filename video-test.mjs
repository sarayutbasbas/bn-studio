// Supply a short, portrait-oriented clip with some warm colors and a short edge >= 360px.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
assert(process.argv[2], "Pass the test video path");
(async () => {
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
  p.setDefaultTimeout(9500);
  try {
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 150));
    });
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
    const tap = (name) =>
      p
        .locator(".videoEdit")
        .getByRole("button", { name, exact: true })
        .first()
        .tap();
    async function checkWheel() {
      const visibleWheel = await p.locator(".veGrade .wheel").evaluate(el => {
        const wheel = el.getBoundingClientRect();
        const pane = el.closest(".veControls").getBoundingClientRect();
        return wheel.top >= pane.top && wheel.bottom <= pane.bottom;
      });
      assert(visibleWheel, "The entire grading wheel should be visible on entry");
    }
    const started = Date.now();
    await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
    await p.locator(".veStage canvas").waitFor();
    const size = async () => {
      await p.waitForTimeout(400);
      return p.locator(".veStage canvas").evaluate((c) => c.toDataURL().length);
    };
    await p.locator(".veFilm canvas").waitFor();
    const originalDuration = +(await p
      .locator(".veFilm input")
      .getAttribute("max"));
    console.log("Import to editor (ms)", Date.now() - started);
    assert.equal(await p.locator(".veTabs").getByText("ตัดวิดีโอ").count(), 0);
    assert.deepEqual(await p.locator(".veTabs button").allTextContents(), [
      "พรีเซ็ต",
      "แสง",
      "สี","โหนดสี",
      "เอฟเฟค",
      "ครอป",
      "กันสั่น",
      "เสียง","สโคป",
    ]);
    await p.locator(".veStage canvas").tap();
    await p.locator('.vePlay [aria-label="หยุด"]').waitFor();
    await p.waitForFunction(
      () => document.querySelector(".veStage video").style.opacity === "1",
    );
    await p.locator(".veStage canvas").tap();
    await p.locator('.vePlay [aria-label="เล่น"]').waitFor();
    assert.equal(await p.locator(".veControls").count(), 1);
    const light = await p
      .locator(".veTabs")
      .getByRole("button", { name: "แสง", exact: true })
      .boundingBox();
    assert(light.x >= 0 && light.x + light.width <= 390);
    assert.equal(
      await p
        .locator(".veTabs")
        .getByRole("button", { name: "แสง", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    const swipe = async (dy) => {
      const box = await p.locator(".veStage").boundingBox();
      const y = box.y + box.height / 2;
      await p.mouse.move(195, y);
      await p.mouse.down();
      await p.mouse.move(195, y + dy, { steps: 8 });
      await p.mouse.up();
    };
    await p.waitForTimeout(300);
    await swipe(90);
    await p.locator(".veControls").waitFor({ state: "hidden" });
    await swipe(-90);
    await p.locator(".veControls").waitFor();
    if (!process.env.WK) {
      const session = await p.context().newCDPSession(p);
      const pinch = (type, r) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: r
            ? [
                { x: 195 - r, y: 220, id: 1 },
                { x: 195 + r, y: 220, id: 2 },
              ]
            : [],
        });
      await pinch("touchStart", 24);
      await pinch("touchMove", 55);
      const percent = p.locator(".veZoomPercent");
      await percent.waitFor();
      assert.equal(await percent.innerText(), "229%");
      await pinch("touchEnd", 0);
      const stage = p.locator(".veStage > canvas");
      const view = await stage.boundingBox();
      await tap("เปรียบเทียบแบบเลื่อน");
      const compare = p.locator(".veCompare");
      const area = await compare.boundingBox();
      await p.mouse.move(area.x + area.width / 2, area.y + 80);
      await p.mouse.down();
      await p.mouse.move(area.x + area.width * 0.8, area.y + 80);
      await p.mouse.up();
      assert(+(await compare.locator("input").inputValue()) > 78);
      assert.equal(await percent.innerText(), "229%");
      assert.deepEqual(await compare.locator("canvas").boundingBox(), view);
      assert.deepEqual(await stage.boundingBox(), view);
      await tap("เปรียบเทียบแบบเลื่อน");
      assert.deepEqual(await stage.boundingBox(), view);
      await tap("พอดีจอ");
      await percent.waitFor({ state: "hidden" });
    }
    assert(await p.locator('.vePlay [aria-label="เล่น"]').isVisible());
    await tap("เคิร์ฟ");
    assert.equal(await p.locator(".veTabs").count(), 0);
    const graph = p.locator(".veStage .curve");
    const beforeCurve = await size();
    const box = await graph.boundingBox();
    await graph.tap({ position: { x: box.width * 0.5, y: box.height * 0.25 } });
    assert.equal(await graph.locator("circle").count(), 3);
    assert.notEqual(await size(), beforeCurve);
    await tap("รีเซ็ตเคิร์ฟ");
    await p.locator(".editorDialog").getByText("ยืนยัน", { exact: true }).tap();
    assert.equal(await graph.locator("circle").count(), 2);
    await tap("R");
    await graph.tap({ position: { x: box.width * 0.5, y: box.height * 0.4 } });
    await tap("เสร็จสิ้น");
    assert(await p.locator(".veTabs").isVisible());
    const grip = p.locator(".veControls .thumbGrip").first();
    const gripBox = await grip.boundingBox();
    await p.mouse.move(gripBox.x + 13, gripBox.y + 13);
    await p.mouse.down();
    await p.mouse.move(gripBox.x + 66, gripBox.y + 13, { steps: 4 });
    assert(await p.locator(".videoEdit .adjustPreview").isVisible());
    assert(!(await p.locator(".veTabs").isVisible()));
    assert(await grip.isVisible());
    await p.mouse.up();
    assert(await p.locator(".veTabs").isVisible());
    assert.notEqual(
      +(await p.locator(".veControls input").first().inputValue()),
      0,
    );
    await grip.tap();
    await grip.tap();
    assert.equal(
      +(await p.locator(".veControls input").first().inputValue()),
      0,
    );
    let first = await size();
    await p.locator(".veControls input").first().fill("0.4");
    await tap("เคิร์ฟ");
    await tap("R");
    await tap("รีเซ็ตเคิร์ฟทุกช่อง");
    await p.locator(".editorDialog").getByText("รีเซ็ต", { exact: true }).tap();
    assert.equal(await graph.locator("circle").count(), 2);
    await tap("ยกเลิก");
    assert.equal(
      await p.locator(".veControls input").first().inputValue(),
      "0.4",
    );
    await tap("เอฟเฟค");
    const effects = p.locator(".veControls");
    for (const [section, control, value] of [
      ["เอฟเฟกต์", "ความละเอียดพื้นผิว", "10"],
      ["ขอบมืด", "ขอบมืด", "35"],
      ["หยาบ", "หยาบ", "20"],
      ["เรืองรอง", "เรืองรอง", "30"],
    ]) {
      await tap(section);
      await effects.getByLabel(control, { exact: true }).fill(value);
      assert.equal(
        await p
          .locator(".veTabs")
          .getByRole("button", { name: "เอฟเฟค", exact: true })
          .getAttribute("data-edited"),
        "true",
      );
    }
    await effects.locator("select").selectOption("2");
    await tap("รีเซ็ตเอฟเฟค");
    await p.locator(".editorDialog").getByText("รีเซ็ต", { exact: true }).tap();
    assert.equal(
      await p
        .locator(".veTabs")
        .getByRole("button", { name: "เอฟเฟค", exact: true })
        .getAttribute("data-edited"),
      "false",
    );
    await tap("แสง");
    assert.equal(
      await p.locator(".veControls input").first().inputValue(),
      "0.4",
    );
    const bright = await size();
    console.log(first, bright);
    assert.notEqual(first, bright);
    assert.equal(await p.locator(".veTabs").getByText("มาสก์").count(), 0);
    await tap("สี");
    await tap("ขาวดำ");
    assert.equal(
      await p
        .locator(".veTabs")
        .getByRole("button", { name: "สี", exact: true })
        .getAttribute("data-edited"),
      "true",
    );
    assert.notEqual(await size(), bright);
    await tap("ขาวดำ");
    assert.equal(
      await p
        .locator(".veTabs")
        .getByRole("button", { name: "สี", exact: true })
        .getAttribute("data-edited"),
      "false",
    );
    await tap("มิกซ์สี");
    assert.equal(await p.locator(".veTabs").count(), 0);
    assert.equal(await p.locator(".veMixer button").count(), 8);
    await tap("ส้ม");
    const field = (name) =>
      p.locator('.veControls input[aria-label="' + name + '"]');
    await field("เฉดสี").fill("70");
    const mixed = await size();
    assert.notEqual(mixed, bright);
    await tap("เสร็จสิ้น");
    await tap("มิกซ์สี");
    assert.equal(await p.locator(".veTabs").count(), 0);
    await tap("ส้ม");
    await field("เฉดสี").fill("30");
    await tap("ยกเลิก");
    await tap("มิกซ์สี");
    assert.equal(await p.locator(".veTabs").count(), 0);
    await tap("ส้ม");
    assert.equal(await field("เฉดสี").inputValue(), "70");
    await tap("เสร็จสิ้น");
    await tap("การเกลี่ย");
    await checkWheel();
    await tap("ทั้งหมด");
    const wheel = await p.locator(".veControls .wheel").boundingBox();
    await p.touchscreen.tap(
      wheel.x + wheel.width * 0.6,
      wheel.y + wheel.height * 0.83,
    );
    const sat = await field("ความอิ่มตัว").inputValue();
    assert(+sat > 40);
    assert.equal(await field("การผสม").inputValue(), "50");
    assert.notEqual(mixed, await size());
    await tap("รีเซ็ตการเกลี่ยสี");
    await p.locator(".editorDialog").getByText("รีเซ็ต", { exact: true }).tap();
    assert.equal(await field("ความอิ่มตัว").inputValue(), "0");
    await field("เฉดสี").fill("240");
    await field("ความอิ่มตัว").fill("85");
    await tap("เล่น");
    await p.waitForTimeout(570);
    await tap("หยุด");
    await tap("เสร็จสิ้น");
    await tap("การเกลี่ย");
    assert.equal(await p.locator(".veTabs").count(), 0);
    await tap("ทั้งหมด");
    await field("ความอิ่มตัว").fill("30");
    await tap("ยกเลิก");
    await tap("การเกลี่ย");
    await checkWheel();
    await tap("ทั้งหมด");
    assert.equal(await field("ความอิ่มตัว").inputValue(), "85");
    await tap("เสร็จสิ้น");
    if (process.env.MOTION) {
      await tap("ครอป");
      await tap("หมุนขวา");
      await tap("ใช้การครอป");
      const portrait = () =>
        p.locator(".veStage > canvas").evaluate((c) => c.height > c.width);
      await p.waitForTimeout(300);
      assert(!(await portrait()));
      await tap("ครอป");
      await tap("ต้นฉบับ");
      await tap("ใช้การครอป");
      await p.waitForTimeout(300);
      assert(await portrait());
      await tap("ครอป");
      await tap("หมุนขวา");
      await tap("ใช้การครอป");
      await tap("ประวัติการแก้ไข");
      await tap("ย้อนกลับ");
      await tap("ทำซ้ำ");
      await tap("ประวัติการแก้ไข");
      await tap("เสร็จสิ้น");
      assert.equal(await p.locator(".veCuts").count(), 0);
      const handle = p.getByRole("slider", { name: "จุดเริ่มต้น" });
      let rect = await handle.boundingBox();
      await p.mouse.move(rect.x + 12, rect.y + 12);
      await p.mouse.down();
      await p.mouse.move(rect.x + 75, rect.y + 12, { steps: 8 });
      await p.mouse.up();
      assert(+(await handle.getAttribute("aria-valuenow")) > 0);
      await tap("ยกเลิก");
      assert.equal(+(await handle.getAttribute("aria-valuenow")), 0);
      const film=p.locator(".veFilm");
      rect=await handle.boundingBox();
      await p.mouse.move(rect.x+12,rect.y+12);
      await p.mouse.down();
      await p.mouse.move(rect.x+12+(await film.boundingBox()).width*0.2,rect.y+12,{steps:6});
      await p.mouse.up();
      const cut=+(await handle.getAttribute("aria-valuenow"));
      assert(cut>0);
      await tap("เสร็จสิ้น");
      const total=+(await film.locator("input").getAttribute("max"));
      assert(Math.abs(total-originalDuration+cut)<0.01);
      await handle.tap();
      assert.equal(+(await handle.getAttribute("aria-valuenow")),cut);
      assert.equal(+(await film.locator("input").getAttribute("max")),originalDuration);
      await tap("ยกเลิก");
      assert.equal(await film.locator("i").count(), 0);
      assert.equal(+(await handle.getAttribute("aria-valuenow")), 0);
      const bounds = await film.locator(".veBounds").boundingBox();
      assert(Math.abs(bounds.width - (await film.boundingBox()).width) < 3);
      await p.mouse.move(bounds.x + 30, bounds.y + 15);
      await p.mouse.down();
      await p.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + 15, {
        steps: 10,
      });
      await p.mouse.up();
      await p.waitForFunction(
        (min) => document.querySelector(".veStage video").currentTime >= min,
        1.1,
      );
      await tap("เล่น");
      await p.waitForFunction(() => {
        const v = document.querySelector(".veStage video");
        return !v.paused && !v.seeking;
      });
      await tap("หยุด");
      await tap("กันสั่น");
      // Hold the first job so cancellation can be checked even on short clips.
      await p.evaluate(() => {
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (data, ...args) {
          if (data?.file && data.native === false && data.duration) {
            Worker.prototype.postMessage = post;
            this.dispatchEvent(
              new MessageEvent("message", {
                data: { batch: [], t: data.duration / 2 },
              }),
            );
            return;
          }
          return post.call(this, data, ...args);
        };
      });
      await tap("วิเคราะห์การเคลื่อนไหว");
      const popup = p.getByRole("dialog", { name: "กำลังวิเคราะห์การเคลื่อนไหว" });
      await popup.locator(".peopleProgress").waitFor();
      await popup.getByRole("button", { name: "ยกเลิก" }).tap();
      await popup.waitFor({ state: "hidden" });
      await tap("วิเคราะห์การเคลื่อนไหว");
      await p
        .getByLabel("ระดับกันสั่น")
        .waitFor({ timeout: 15000 })
        .catch(async (e) => {
          console.log(await p.locator(".videoEdit").innerText());
          throw e;
        });
      const strength = p.getByLabel("ระดับกันสั่น");
      assert.equal(await strength.inputValue(), "18");
      const profiles = p.locator(".motionProfiles");
      assert.equal(
        await profiles.locator('[aria-pressed="true"]').innerText(),
        "Smooth",
      );
      await strength.fill("18");
      for (const name of ["Cinematic", "Vibration", "มาตรฐาน", "Smooth"]) {
        await profiles.getByRole("button", { name, exact: true }).tap();
        await profiles
          .locator('[aria-pressed="true"]')
          .filter({ hasText: name })
          .waitFor({ timeout: 15000 });
        assert.equal(await strength.inputValue(), "18");
      }
      for (const level of ["0", "23", "40", "100", "65"]) {
        await strength.fill(level);
        assert.equal(await strength.inputValue(), level);
        assert.equal(
          await p.locator(".veVideoTools output").innerText(),
          level + "%",
        );
      }
    }
    await tap("กลับ");
    await p.locator(".videoEdit").waitFor({ state: "hidden" });
    await p.locator("[data-kind=video]").first().waitFor();
    await p.reload();
    await p.locator(".mediaBadge .photoEdited").waitFor();
    await p.locator(".photoRow button").first().tap();
    assert.equal(
      await p
        .locator(".veTabs")
        .getByRole("button", { name: "แสง", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await tap("เคิร์ฟ");
    await tap("R");
    assert.equal(await p.locator(".veStage .curve circle").count(), 3);
    await tap("เสร็จสิ้น");
    await tap("สี");
    await tap("มิกซ์สี");
    assert.equal(await p.locator(".veTabs").count(), 0);
    await tap("ส้ม");
    assert.equal(await field("เฉดสี").inputValue(), "70");
    await tap("เสร็จสิ้น");
    await tap("การเกลี่ย");
    await checkWheel();
    await tap("ทั้งหมด");
    assert.equal(await field("ความอิ่มตัว").inputValue(), "85");
    await tap("ส่งออกวิดีโอ");
    if (process.env.FRAME) {
      await tap("เพิ่มเส้นขอบและแชร์…");
      await tap("1:1");
      await p.locator(".veShade .sheetHead button:first-child").tap();
      await tap("เส้นขอบ");
      assert.equal(
        await p.locator(".veShade .ratios .selected").innerText(),
        "1:1",
      );
      await p.locator(".veShade .sheetHead button:first-child").tap();
    }
    await tap("ส่งออกเป็น");
    assert.equal(
      await p
        .locator(".veShade .exportInfo button")
        .first()
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await p.getByLabel("เฟรมเรต", { exact: true }).inputValue(),
      "0",
    );
    if (process.env.FPS)
      await p
        .getByLabel("เฟรมเรต", { exact: true })
        .selectOption(process.env.FPS);
    await tap(process.env.KEEP ? "ใช้ข้อมูลเดิม" : "ใช้ข้อมูลใหม่");
    if (process.env.WEBM)
      await p.locator(".veShade select[aria-label=ชนิดไฟล์]").selectOption("1");
    await p.locator(".veShade select").last().selectOption("360");
    const sizeInput = p.locator(".veShade input[type=number]");
    await sizeInput.fill("0.001");
    assert(await p.locator(".vePrimary").isDisabled());
    await sizeInput.fill("1");
    await p.locator(".vePrimary").scrollIntoViewIfNeeded();
    const popup = p
      .locator(".videoEdit .busy .peopleProgress")
      .waitFor({ timeout: 20000 });
    await p.evaluate(() => {
      Object.defineProperties(navigator, {
        canShare: { value: () => true },
        share: {
          value: async ({ files }) => {
            window.sharedSize = files[0].size;
            throw new DOMException("Cancelled", "AbortError");
          },
        },
      });
    });
    await tap("เริ่มส่งออก");

    await popup;
    await p.getByText("ดาวน์โหลด", { exact: true }).waitFor({ timeout: 20000 });
    assert(await p.evaluate(() => window.sharedSize > 0));
    const download = p.waitForEvent("download");
    await p.locator(".veShade .downloadLink").tap();
    const out = await download;
    assert((await stat(await out.path())).size > 0);
    if (process.argv[3]) await out.saveAs(process.argv[3]);
    console.log("Video editor OK");
  } finally {
    await b.close();
  }
})();
