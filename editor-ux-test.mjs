import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  for (const mode of (process.env.MODE || "video photo collage").split(" ")) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.log("ERROR", e.message));
    const el = (s) => p.locator(s).first();
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await p.addInitScript(() => {
      window.pulses = 0;
      Object.defineProperty(navigator, "vibrate", {
        value: () => {
          window.pulses++;
          return true;
        },
      });
    });
    await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
    try {
      if (mode === "collage") {
        await el(".coLaunch").tap();
        await el(".collage input[type=file]").setInputFiles(
          "public/Dolomites.jpg",
        );
        await el(".coGrid button").waitFor();
        await el(".coTray .coPrimary").tap();
        await el(".coTabs").waitFor();
        await tap("กรอบ");
      } else
        await el("input[type=file]").setInputFiles(
          mode === "photo" ? "public/Dolomites.jpg" : process.argv[2],
        );
      if (mode === "photo") {
        await tap("แสง");
      }
      const out = el("output[data-number]:visible");
      await out.tap();
      await el(".uxPopup input").fill("1");
      await el(".uxPopup footer button:last-child").tap();
      console.log(mode, "value", await out.innerText());
      const row = out.locator(
        "xpath=ancestor::*[contains(@class,'thumbOnly')][1]",
      );
      const slider = row.locator("input[type=range]").first();
      assert.equal(+(await slider.inputValue()), 1);
      const grip = row.locator(".thumbGrip").first();
      await grip.tap();
      await grip.tap();
      assert.equal(+(await slider.inputValue()), 0);
      if (mode !== "collage") {
        await slider.fill("1");
        await slider.fill("-1");
        assert((await p.evaluate(() => window.pulses)) > 0);
      }

      await tap("เพิ่มเติม");
      await tap("เครื่องมือโปรด");
      await el(".uxToolsHead h2").waitFor();
      if (mode === "video") {
        for (const [width,height] of [[390,844],[844,390],[390,844]]) {
          await p.setViewportSize({width,height});
          const label = p.locator(".uxList span").filter({hasText:"สโคป"});
          await label.scrollIntoViewIfNeeded();
          const row = await label.boundingBox();
          const footer = await el(".uxTools footer").boundingBox();
          assert(row.y + row.height <= footer.y && footer.y + footer.height <= height);
          console.log("Scope clearance", width, footer.y - row.y - row.height);
        }
      }
      await el(".uxToolsHead button").tap();
      await tap("เพิ่มเติม");
      await tap("เครื่องมือโปรด");
      const labels = p.locator(".uxList span");
      const initial = await labels.allTextContents();
      const handle = await el(".uxGrip").boundingBox();
      await p.mouse.move(handle.x + 22, handle.y + 22);
      await p.mouse.down();
      await p.mouse.move(handle.x + 22, handle.y + 110, { steps: 8 });
      await p.mouse.up();
      assert.equal(await labels.nth(2).innerText(), initial[0]);
      const stored = await p.evaluate(m => JSON.parse(localStorage.getItem("StudioBN.tools." + m)), mode);
      assert.equal(stored.order.length, initial.length);
      await tap("คืนค่าเดิม");
      assert.deepEqual(await labels.allTextContents(), initial);
      await el(".uxPopup .uxList div:nth-child(2) button").tap();
      await el(".uxPopup footer button:last-child").tap();
      await el("button[data-favorite]").waitFor();
      {
        await tap("เพิ่มเติม");
        await tap("เปรียบเทียบบน–ล่าง");
        const area = el(".split[data-horizontal]");
        await area.waitFor();
        await p.waitForTimeout(350);
        const rect = await area.boundingBox();
        await p.mouse.move(
          rect.x + rect.width * 0.5,
          rect.y + rect.height * 0.5,
        );
        await p.mouse.down();
        await p.mouse.move(
          rect.x + rect.width * 0.5,
          rect.y + rect.height * 0.7,
          { steps: 6 },
        );
        await p.mouse.up();
        const divider = await el(
          ".split[data-horizontal] .divider",
        ).boundingBox();
        assert(Math.abs((divider.y - rect.y) / rect.height - 0.7) < 0.03);
        if (mode === "collage") await tap("แก้ไข");
      }
      if (mode === "video") {
        await el(".veClock > span").tap();
        assert.equal(await p.locator(".uxPopup").count(), 0);
      }
      await tap("เพิ่มเติม");
      await tap("พรีวิวเต็มจอ");
      if (mode === "video") {
        await p.setViewportSize({ width: 844, height: 390 });
        await el(".uxExit").tap();
        const stage = el(".veStage");
        const dock = el(".veDock");
        await dock.waitFor();
        const rect = await stage.boundingBox();
        assert(rect.width >= 840 && rect.height > 0);
        assert((await dock.boundingBox()).y >= rect.y + rect.height - 1);
        await p.setViewportSize({ width: 390, height: 844 });
        await p.waitForFunction(() => innerHeight > innerWidth);
        // Simulate a late page offset while Safari settles after rotation.
        await p.evaluate(() => {
          window.dispatchEvent(new Event("orientationchange"));
          document.documentElement.style.overflow = "auto";
          const spacer = document.createElement("div");
          spacer.id = "rotation-spacer";
          spacer.style.height = "120vh";
          document.body.after(spacer);
        });
        await p.waitForTimeout(180);
        await p.evaluate(() => window.scrollTo(0, 58));
        await p.waitForFunction(() => window.scrollY === 0);
        await p.evaluate(() => {
          document.getElementById("rotation-spacer").remove();
          document.documentElement.style.overflow = "";
        });
        for (const selector of [".editorHead", ".veTabs"]) {
          const hits = await el(".videoEdit " + selector).evaluate((bar) =>
            Array.from(bar.querySelectorAll("button")).filter(button => {
              const r = button.getBoundingClientRect();
              return r.width && r.left >= 0 && r.right <= innerWidth;
            }).map(button => {
              const r = button.getBoundingClientRect();
              return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            })
          );
          assert(hits.length && hits.every(Boolean), selector + " " + hits);
        }
        const hd = el(".veHD");
        const pressed = await hd.getAttribute("aria-pressed");
        const hit = await hd.boundingBox();
        await p.touchscreen.tap(hit.x + hit.width/2, hit.y + hit.height/2);
        assert.notEqual(await hd.getAttribute("aria-pressed"), pressed);
        await tap("เพิ่มเติม");
        await el(".morePanel").waitFor();
        await p.touchscreen.tap(12, 600);
      } else await el(".uxExit").tap();
      await p.setViewportSize({ width: 844, height: 390 });
      await p.waitForTimeout(500);
      if (mode === "collage") await tap("กรอบ");
      await p.waitForTimeout(300);
      console.log(
        mode,
        await p.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              ".veStage,.veDock,.coStage,.coPanel,main > nav,.viewport,.editorHead",
            ),
          ).map((n) => [
            n.className,
            ...["x", "y", "width", "height"].map((k) =>
              Math.round(n.getBoundingClientRect()[k]),
            ),
          ]),
        ),
      );
      if (mode === "video") {
        await tap("สี");
        await tap("กลับ");
        await el(".photoRow button[data-tile]").tap();
        await el(".veTabs button[aria-pressed=true]").waitFor();
        assert.equal(
          await el(".veTabs button[aria-pressed=true]").innerText(),
          "สี",
        );
      }
    } catch (e) {
      console.log(
        mode,
        e.message.slice(0, 500),
        (await el("body").innerText()).slice(-250),
      );
      process.exitCode = 1;
    }
    await p.close();
  }
} finally {
  await browser.close();
}
