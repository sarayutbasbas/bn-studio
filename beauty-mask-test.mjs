import {checkMaskFold} from "./check-mask-fold.mjs";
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
  await p.locator(".busy .peopleProgress").waitFor();
  await p.getByText("ตรวจจับอีกครั้ง").waitFor();
  const back = () => tap("เสร็จสิ้น");
  const area = p.locator(".viewport > canvas");
  const hash = async () => {
    await p.waitForTimeout(480);
    return area.evaluate((c) => c.toDataURL().length);
  };
  await tap("โทน");
  await tap("ความสว่างผิว");
  await p.getByRole("slider", { name: "ความสว่างผิว" }).press("End");
  await tap("รีเซ็ตโทน");
  await p.locator(".editorDialog").getByRole("button",{name:"รีเซ็ต",exact:true}).tap();
  assert.equal(await p.getByRole("slider", { name: "ความสว่างผิว" }).inputValue(),"0");
  await p.getByRole("slider", { name: "ความสว่างผิว" }).press("End");
  const initial = await hash();
  await tap("มาสก์ผิว");
  await checkMaskFold(p);
  assert.ok(await p.locator(".brushModesRow").evaluate(row =>
    row.getBoundingClientRect().bottom <= document.querySelector('input[aria-label="ขนาดแปรง"]').getBoundingClientRect().top
  ));
  assert.equal(await p.locator(".skinEditor input").count(), 1);
  const size = p.getByRole("slider", { name: "ขนาดแปรง", exact: true });
  const initialSize = Number(await size.inputValue());
  await size.press("ArrowRight");
  assert.equal(Number(await size.inputValue()), initialSize + 1);
  await snap("skin");
  const brush = async () => {
    await p.mouse.move(188, 310);
    await p.mouse.down();
    assert.equal((await p.locator(".brushLens").boundingBox()).width,168);
    await p.mouse.move(200, 332, { steps: 7 });
    await p.mouse.up();
    await p.waitForTimeout(500);
  };
  await brush();
  await snap("paint");
  await tap("เสร็จสิ้น");
  const changed = await hash();
  console.log(initial, changed);
  assert.notEqual(changed, initial);
  await tap("มาสก์ผิว");
  await p.locator(".brushModesRow").getByRole("button",{name:"ลบ",exact:true}).tap();
  await brush();
  await tap("ย้อนรอยล่าสุด");
  await tap("เสร็จสิ้น");
  assert.equal(await hash(), changed);
  await tap("เพิ่มเติม");
  await tap("คัดลอกพรีเซ็ต");
  await p.getByLabel("บิวตี้", { exact: true }).check();
  await snap("copy");
  await tap("ยืนยันการคัดลอก");
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  await snap("confirm");
  await tap("ยกเลิก");
  assert.equal(await hash(), changed);
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  await tap("วางค่าบิวตี้");
  await p.locator(".busy").waitFor({ state: "hidden" });
  const pasted = await hash();
  console.log("paste", pasted);
  assert.equal(pasted, initial);
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Forest.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "Forest.jpg",
  );
  const landscape = await hash();
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  await tap("วางค่าบิวตี้");
  await p.getByText("ข้ามค่าบิวตี้ที่ตรวจจับไม่ได้").waitFor();
  assert.equal(await hash(), landscape);
  console.log("no face skipped");
} finally {
  await b.close();
}
