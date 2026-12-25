import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const ctx = await b.newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(9000);
    p.on("pageerror", console.error);
    const requests = [];
    p.on("request", (r) => {
      if (/vision\/|\.(onnx|task|wasm|tflite)$/.test(r.url())) requests.push(r.url());
    });
    await p.goto("http://localhost:9001");
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    const about = () => p.getByRole("button", { name: "About" }).tap();
    const ready = () =>
      p.waitForFunction(
        () =>
          document.querySelectorAll(".offlineRow [data-ready=true]").length ===
          7,
      );
    await ctx.setOffline(true);
    await about();
    await p.waitForTimeout(500);
    console.log(engine.name(), await p.locator(".studioAbout").innerText());
    await ctx.setOffline(false);
    await p.getByRole("button", { name: /โหลดทั้งหมดเพิ่ม/ }).tap();
    await ready();
    p.on("dialog", (d) => d.accept());
    await p.getByRole("button", { name: "ลบ เลนส์เบลอและโฟกัส" }).tap();
    const load = p.getByRole("button", { name: "โหลด เลนส์เบลอและโฟกัส" });
    await load.waitFor();
    await p.reload();
    await about();
    await load.waitFor();
    await p.waitForTimeout(500);
    assert.equal(
      await p.evaluate(async () => !!(await caches.match("/depth.onnx"))),
      false,
    );
    assert.equal(
      await p.evaluate(async () => !!(await caches.match("/subject.onnx"))),
      true,
    );
    await load.tap();
    await ready();
    await p.waitForTimeout(900);
    await p.screenshot({ path: "/tmp/about-" + engine.name() + ".png" });
    console.log(await p.locator(".usageBox").innerText());
    requests.length = 0;
    await p.reload();
    await about();
    await ready();
    assert.equal(requests.length, 0);
    await ctx.setOffline(true);
    await p.reload();
    await about();
    await ready();
    assert.equal(requests.length, 0);
    console.log(engine.name(), "offline ready");
    await p.getByRole("button", { name: "ปิดข้อมูลแอป" }).tap();
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/Dolomites.jpg");
    await p.getByRole("button", { name: "มาสก์", exact: true }).tap();
    await p.getByRole("button", { name: "เลือกท้องฟ้า", exact: true }).tap();
    await p
      .locator(".maskFooter")
      .getByText("เลือกท้องฟ้า", { exact: false })
      .waitFor({ timeout: 25000 });
    console.log(engine.name(), "offline sky OK");
    await p.getByRole("button", { name: "คลังภาพ", exact: true }).tap();
    await about();
    await p.getByText("รูปต้นฉบับ 1 รูป", { exact: false }).waitFor();
    const usage = await p.locator(".usageBox").innerText();
    console.log(usage);
    assert.match(usage, /รูปต้นฉบับ 1 รูป\s+[89]\d\d(\.\d+)? KB/);
    await p.getByRole("button", { name: /ลบไฟล์ AI ทั้งหมด/ }).tap();
    await p.waitForFunction(
      () =>
        document.querySelectorAll(".offlineRow [data-ready=true]").length === 0,
    );
    assert.equal(
      await p.evaluate(
        async () => (await (await caches.open("studio-models")).keys()).length,
      ),
      0,
    );
    await p.reload();
    await about();
    await p.getByText("รูปต้นฉบับ 1 รูป", { exact: false }).waitFor();
    console.log(engine.name(), "library preserved");
  } finally {
    await b.close();
  }
}
