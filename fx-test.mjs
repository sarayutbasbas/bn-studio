import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(6000);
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
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const snap = async (name) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: "/tmp/bnfx-" + name + ".png" });
  };
  const pixel = async () => {
    await p.waitForTimeout(350);
    return p.locator(".viewport>canvas").evaluate((c) => c.toDataURL().length);
  };
  await tap("เคิร์ฟ");
  const graph = p.locator(".curve");
  const b1 = await graph.boundingBox();
  assert.ok(b1.width > 320);
  await graph.tap({ position: { x: 145, y: 83 } });
  assert.equal(await graph.locator("circle").count(), 3);
  const node = graph.locator("circle").nth(1);
  const xy = await node.boundingBox();
  const x = xy.x + xy.width / 2,
    y = xy.y + xy.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 30, y + 35, { steps: 6 });
  await p.mouse.up();
  assert.ok((await node.boundingBox()).y > xy.y + 30);
  await snap("curve");
  await p.mouse.dblclick(x + 30, y + 35);
  assert.equal(await graph.locator("circle").count(), 2);

  await tap("R");
  await tap("เสร็จสิ้น");
  await tap("เอฟเฟค");
  let prev = await pixel();
  for (let [tab, names] of [
    ["ขอบมืด", ["ขอบมืด"]],
    ["หยาบ", ["หยาบ", "ขนาด", "ความหยาบ"]],
    ["เรืองรอง", ["เรืองรอง", "ช่วง", "กระจาย"]],
  ]) {
    await tap(tab);
    for (let name of names) {
      await p
        .locator("section.current")
        .getByRole("slider", { name, exact: true })
        .press(name === "ขอบมืด" ? "Home" : "End");
      let next = await pixel();
      assert.notEqual(prev, next, name);
      prev = next;
    }
    await snap(tab);
  }
  console.log("effects and curve OK");
} finally {
  await b.close();
}
