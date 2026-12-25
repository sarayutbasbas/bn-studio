import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  });
  p.on("pageerror", console.error);
  p.setDefaultTimeout(8000);
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", {
      value: async ({ files }) => {
        window.shared = files;
        throw new DOMException("Expired", "NotAllowedError");
      },
    });
  });
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles([
      "public/Dolomites.jpg",
      "public/Alps.jpg",
      "public/Aurora.jpg",
    ]);
  const tiles = p.locator("[data-tile]");
  await tiles.nth(2).waitFor();
  const order = await tiles.evaluateAll((els) =>
    els.map((el) => el.getAttribute("aria-label")),
  );
  await tiles.first().tap();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const canvas = p.locator(".viewport>canvas");
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  async function check(i) {
    await p.waitForFunction(
      (name) => document.querySelector(".filename")?.textContent === name,
      order[i],
    );
    await p.waitForSelector(".busy", { state: "hidden" });
    await p.waitForTimeout(320);
  }
  async function swipe(a, b, edge = "") {
    const r = await canvas.boundingBox(),
      y =
        edge === "top"
          ? r.y - 36
          : edge === "bottom"
            ? r.y + r.height + 36
            : r.y + r.height / 2;
    if (edge)
      assert.ok(
        await p.evaluate(
          (y) => document.elementFromPoint(292, y)?.matches(".viewport"),
          y,
        ),
      );
    await send("touchStart", [a, y]);
    await send("touchMove", [b, y]);
    if (r.width <= 390) {
      await p.waitForTimeout(40);
      assert.ok(Math.abs((await canvas.boundingBox()).x - r.x - (b - a)) < 2);
      assert.ok(await p.locator(".swipeNeighbor").isVisible());
    }
    await send("touchEnd");
  }
  await check(0);
  await p.locator("main[data-editing]").waitFor();
  await p.evaluate(()=>{
    window.headerCovered=false;
    function checkToolbar(){
      const el=document.querySelector(".editorActions");
      const r=el.getBoundingClientRect();
      if (!el.contains(document.elementFromPoint(r.x+22,r.y+22)) &&
          !document.querySelector(".busy")) window.headerCovered=true;
      window.headerFrame=requestAnimationFrame(checkToolbar);
    }
    checkToolbar();
  });
  await swipe(292, 80, "top");
  await check(1);
  assert.ok(await p.locator("main.folded > .tabs").isVisible());
  assert.equal(await p.evaluate(()=>{cancelAnimationFrame(window.headerFrame);return window.headerCovered}),false);
  await swipe(90, 280, "bottom");
  await check(0);
  await p.locator('nav .selected[title="ปรับแต่ง"]').waitFor();
  await tap("แสง");
  await p
    .locator(".rangeTrack:visible")
    .first()
    .tap({ position: { x: 12, y: 14 } });
  await p.evaluate(() => {
    window.slideSeen = false;
    new MutationObserver(() => {
      if (document.querySelector(".slideCover")) window.slideSeen = true;
    }).observe(document.body, { subtree: true, childList: true });
  });
  await swipe(292, 80);
  await check(1);
  assert.ok(await p.evaluate(() => window.slideSeen));
  assert.ok(await p.locator('main[data-secondary] > .tabs .selected[title="แสง"]').isVisible());
  await swipe(90, 280);
  await check(0);
  await p.locator('nav .selected[title="ปรับแต่ง"]').waitFor();
  assert.ok(await p.locator('main[data-secondary] > .tabs .selected[title="แสง"]').isVisible());
  assert.equal(
    await p.locator(".rangeTrack:visible input").first().inputValue(),
    "-0.03",
  );
  await tap("ปรับแต่ง");
  await p.waitForTimeout(330);
  for (const [from,to,index] of [[292,80,1],[90,280,0]]) {
    await swipe(from,to);
    await check(index);
    assert.ok(await p.locator("main[data-idle] > nav").isVisible());
    assert.equal(await p.locator("main > .tabs:visible, main > aside:visible").count(),0);
  }
  const r = await canvas.boundingBox(),
    y = r.y + r.height / 2;
  for (let i = 0; i < 3; i++) {
    await send("touchStart", [115, y], [165, y]);
    await send("touchMove", [50, y], [230, y]);
    await send("touchEnd");
    await p.waitForTimeout(120);
  }
  assert.ok((await canvas.boundingBox()).width / r.width > 15.9);
  await swipe(300, 80);
  await check(0);
  await tap("พอดีจอ");
  for (const border of [false, true]) {
    await tap("ส่งออก");
    if (border) {
      await tap("เพิ่มเส้นขอบและแชร์…");
      const a = await p.locator(".borderPicker").boundingBox();
      assert.equal(a.width, a.height);
      await tap("บันทึกพร้อมเส้นขอบ");
    } else await tap("บันทึกลงในอุปกรณ์");
    await p.waitForSelector(".downloadLink");
    assert.ok(await p.evaluate(() => window.shared[0].size > 1000));
    const download = p.waitForEvent("download");
    await p.locator(".downloadLink").tap();
    assert.equal(await (await download).failure(), null);
    await tap("เสร็จสิ้น");
  }
  console.log("swipe, saved edits, 16x, share fallback and download OK");
} finally {
  await browser.close();
}
