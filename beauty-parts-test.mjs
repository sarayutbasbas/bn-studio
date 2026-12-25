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
  p.setDefaultTimeout(12000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/bnb-" + name + ".png" });
  };
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bn-person.jpg",
  );
  await tap("Beauty");
  await p.locator(".resetZoom").waitFor();
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  const back = () => tap("เสร็จสิ้น");
  const area = p.locator(".viewport > canvas");
  const hash = async () => {
    await p.waitForTimeout(480);
    return area.evaluate(async (c) =>
      Array.from(
        new Uint32Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(c.toDataURL()),
          ),
        ),
      ).join("-"),
    );
  };
  const checkSwatches = async selector => {
    const circles = await p.locator(selector).evaluateAll(nodes=>nodes.map(el=>{
      const {width,height}=el.getBoundingClientRect();
      return width===height && width>0 && getComputedStyle(el).borderRadius==="50%";
    }));
    assert.ok(circles.length && circles.every(Boolean));
  };
  await tap("ดวงตา");
  await tap("สี");
  await tap("เลือกสีตาเอง");
  const original = await hash();
  await tap("#8cbecc");
  const picked = await hash();
  assert.notEqual(original, picked);
  const channels = p.locator(".lipPicker input");
  assert.deepEqual(
    await channels.evaluateAll((inputs) => inputs.map((i) => i.value)),
    ["140", "190", "204"],
  );
  let live = picked;
  for (let i = 0; i < 3; i++) {
    await channels.nth(i).press("Home");
    const next = await hash();
    assert.notEqual(next, live);
    live = next;
  }
  await tap("ไม่ใช้สี");
  assert.equal(await hash(), original);
  assert.equal(await channels.count(), 0);
  await tap("เลือกสีตาเอง");
  await checkSwatches(".beautyColors .iris");
  await tap("ดวงตา สี 3");
  await channels.first().press("End");
  const finalPreview = await hash();
  await tap("เลือกสีตาเอง");
  assert.equal(await hash(), finalPreview);
  assert.equal(await channels.count(), 0);
  assert.equal(
    await p.getByLabel("เลือกสีตาเอง").getAttribute("aria-pressed"),
    "true",
  );
  await back();
  for (const [part, y] of [
    ["ปาก", 435],
    ["ผม", 198],
  ]) {
    if (part === "ปาก") {
      await tap("ริมฝีปาก");
      await tap("ความเข้มสีปาก");
      await tap("แดงเชอร์รี");
    } else {
      await tap("ผม");
      await tap("ผม สี 4");
      await checkSwatches(".beautyColors .hair");
      assert.equal(await p.locator(".beautyPanel .beautyItems").count(),0);
      const preset = await hash();
      await tap("เลือกสีผมเอง");
      await channels.first().press("Home");
      assert.notEqual(await hash(), preset);
      await tap("เลือกสีผมเอง");
      assert.notEqual(await hash(), preset);
      await tap("เลือกสีผมเอง");
      await tap("#24677a");
      const swatch = await hash();
      assert.notEqual(swatch, preset);
      await channels.last().press("End");
      const liveHair = await hash();
      assert.notEqual(liveHair, swatch);
      await tap("เลือกสีผมเอง");
      assert.equal(await hash(), liveHair);
      await tap("เลือกสีผมเอง");
      assert.deepEqual(await channels.evaluateAll(nodes => nodes.map(n => n.value)), ["36","103","255"]);
      await tap("เลือกสีผมเอง");
      console.log("Custom hair live update and reopen OK");
    }
    const before = await hash();
    await tap("มาสก์" + part);
    assert.equal(await p.locator(".skinEditor input").count(), 1);
    const size = p.getByRole("slider", { name: "ขนาดแปรง", exact: true });
    const initialSize = Number(await size.inputValue());
    await size.press("ArrowRight");
    assert.equal(Number(await size.inputValue()), initialSize + 1);
    await snap("start" + y);
    await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
    await p.mouse.move(148, y);
    await p.mouse.down();
    await p.mouse.move(235, y, { steps: 12 });
    await p.mouse.up();
    await snap("end" + y);
    await tap("เสร็จสิ้น");
    const after = await hash();
    console.log(part, before, after);
    assert.notEqual(after, before);
    await back();
  }
} finally {
  await b.close();
}
