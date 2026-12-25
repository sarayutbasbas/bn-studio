import {checkMaskFold} from "./check-mask-fold.mjs";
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
  await tap("พื้นผิว");
  const base = await pixel();
  await tap("แสงแฟลร์");
  await tap("แสงแฟลร์ 2");
  const selected = await pixel();
  const client = await p.context().newCDPSession(p);
  const touch = (type, coords) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: coords.map(([x, y], id) => ({ x, y, id })),
    });
  await touch("touchStart", [
    [150, 320],
    [240, 320],
  ]);
  await touch("touchMove", [
    [120, 320],
    [270, 320],
  ]);
  const enlarged = await pixel();
  const menus = p.locator("main > :is(header, aside, .tabs, nav):visible");
  assert.equal(await menus.count(),0);
  assert.notEqual(enlarged, selected);
  await touch("touchMove", [
    [195, 245],
    [195, 395],
  ]);
  const rotated = await pixel();
  assert.notEqual(rotated, enlarged);
  await touch("touchMove", [
    [195, 270],
    [195, 370],
  ]);
  assert.notEqual(await pixel(), rotated);
  await touch("touchEnd", []);
  await p.locator(".surfaceRow:visible").waitFor();
  await p.mouse.move(190,300);
  await p.mouse.down();
  await p.mouse.move(210,320);
  await p.locator("main[data-moving-surface]").waitFor();
  assert.equal(await menus.count(),0);
  await p.mouse.up();
  await p.locator(".surfaceRow:visible").waitFor();
  await tap("แสงแฟลร์ 2");
  for (const name of ["ซ้ายขวา", "บนล่าง", "ขนาด", "พลิกแนวนอน", "พลิกแนวตั้ง"])
    assert.equal(
      await p.locator(".surfaceTools").getByText(name, { exact: true }).count(),
      0,
    );
  await tap("รีเซ็ตการปรับพื้นผิว");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await pixel(), selected);
  await snap("editing");
  const range = () => p.locator(".surfaceEditor input[type=range]").first();
  await range().press("Home");
  assert.equal(await pixel(), base);
  await tap("รีเซ็ตการปรับพื้นผิว");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  const drag = async () => {
    await p.mouse.move(312, 300);
    await p.mouse.down();
    await p.mouse.move(159, 372, { steps: 6 });
    await p.mouse.up();
  };
  await drag();
  let prev = await pixel();
  console.log("move", selected, prev);
  assert.notEqual(selected, prev);
  const tool = (name) =>
    p.locator(".surfaceTools").getByRole("button", { name, exact: true }).tap();
  for (const name of ["สี", "ความสว่าง", "ความนุ่ม"]) {
    await tool(name);
    await range().press("End");
    const next = await pixel();
    console.log(name, next);
    assert.notEqual(next, prev);
    prev = next;
  }
  await tool("ลบ/มาสก์");
  await checkMaskFold(p);
  await drag();
  await snap("erased");
  await tap("ย้อนรอย");
  await tap("เสร็จสิ้น");
  assert.equal(await pixel(), prev);
  await tap("แสงแฟลร์ 2");
  await tap("เสร็จสิ้น");
  assert.equal(await pixel(), prev);
  await tap("เสร็จสิ้น");
  await tap("ส่งออก");
  const dl = p.waitForEvent("download");
  await p.getByText("บันทึกลงในอุปกรณ์", { exact: false }).first().tap();
  await (await dl).saveAs("/tmp/bn-surface-edit.jpg");
  console.log("OK");
} finally {
  await b.close();
}
