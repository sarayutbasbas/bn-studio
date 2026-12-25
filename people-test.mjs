import {checkMaskFold} from "./check-mask-fold.mjs";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = process.argv.includes("--webkit")
  ? await webkit.launch()
  : await chromium.launch({
      channel: "chrome",
      args: ["--enable-unsafe-swiftshader"],
    });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    serviceWorkers: "block",
    hasTouch: true,
  });
  p.setDefaultTimeout(30000);
  const outbound = [];
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "localhost")
      outbound.push(r.url());
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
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
  let calls = 0;
  await p.route("**/api/edit*", async (route) => {
    const body = route.request().postDataBuffer();
    assert(body.includes('name="mask"'));
    assert(body.includes('name="mode"'));
    calls++;
    if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fulfill({
      path: calls === 1 ? "public/Alps.jpg" : "public/Forest.jpg",
      contentType: "image/jpeg",
    });
  });
  await tap("รีทัช");
  await tap("นำออก");
  await tap("ลบผู้คนส่วนเกิน");
  const stage = p.locator(".peopleStage canvas").last();
  const header = p.locator(".peopleDialog .brushHeader");
  const done = header.getByRole("button",{name:"เสร็จสิ้น"});
  const cancel = header.getByRole("button",{name:"ยกเลิก"});
  await done.waitFor();
  await checkMaskFold(p,true);
  await stage.tap({position:{x:60,y:100}});
  await p.getByText("กดเสร็จสิ้นเพื่อส่งรูปไปยัง OpenAI ทีละแบบ").waitFor();
  const left=await cancel.boundingBox(),right=await done.boundingBox();
  assert.ok(left.x+left.width<=right.x && left.y===right.y);
  await cancel.tap();
  await header.waitFor({state:"detached"});
  assert.equal(calls,0);
  await tap("ลบผู้คนส่วนเกิน");
  await done.waitFor();
  assert.equal(await done.innerText(),"เสร็จสิ้น");
  assert.ok((await p.locator(".peopleDialog section").boundingBox()).height <= 844 * .23 + 1);
  console.log(await p.locator(".peopleDialog section").innerText());
  const undoStroke = p.getByRole("button",{name:"ย้อนกลับการระบาย"});
  const redoStroke = p.getByRole("button",{name:"ทำซ้ำการระบาย"});
  assert.equal(await p.locator(".peopleDialog .lucide-arrow-left").count(),0);
  assert.ok(await redoStroke.isDisabled());
  const track = p.locator(".peopleDialog .rangeTrack");
  await track.scrollIntoViewIfNeeded();
  const grip = await track.locator(".thumbGrip").boundingBox();
  const ring = p.locator(".peopleStage .brushRing");
  await p.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await p.mouse.down();
  await p.mouse.move(grip.x+100,grip.y+grip.height/2,{steps:6});
  await p.waitForFunction(()=>+document.querySelector(".peopleControls output").value>22);
  await p.waitForFunction(()=>document.querySelector(".peopleStage .brushRing")?.offsetWidth ===
    Number(document.querySelector(".peopleControls input").value));
  await p.mouse.up();
  await ring.waitFor({state:"hidden"});
  const canvasBox = await stage.boundingBox();
  await p.mouse.move(canvasBox.x+60,canvasBox.y+100);
  await p.mouse.down();
  const glass = await p.locator(".peopleLens").boundingBox();
  assert.equal(glass.width,168);
  assert.equal(glass.height,168);
  await p.mouse.up();
  await undoStroke.tap();
  assert.ok(await redoStroke.isEnabled());
  await redoStroke.tap();
  assert.ok(await redoStroke.isDisabled());
  await undoStroke.tap();
  await stage.tap({ position: { x: 60, y: 100 } });
  assert.ok(await redoStroke.isDisabled());
  await stage.tap({ position: { x: 270, y: 100 } });
  await done.tap();
  const loading = p.locator(".peopleProgress");
  await loading.waitFor();
  const bounds = await loading.boundingBox();
  assert.ok(bounds.width <= 250);
  assert.ok(Math.abs(bounds.y + bounds.height / 2 - 422) < 2);
  assert.ok(await loading.locator(".aiMeter b").isVisible());
  assert.match(await loading.locator(".aiEta").innerText(), /ประมาณ .* วินาที/);
  await p.locator(".personPin").nth(1).waitFor();
  await tap("แบบถัดไป");
  await p.getByText("2/2", { exact: false }).first().waitFor();
  await tap("แบบก่อนหน้า");
  await p.locator(".personPin").first().tap();
  await tap("เรียกคืน");
  await tap("เรียกคืนที่เลือกไว้");
  assert.equal(await p.locator(".personPin").count(), 1);
  await p.locator(".peopleDialog").getByRole("button",{name:"เสร็จสิ้น",exact:true}).tap();
  await tap("เสร็จสิ้น");
  await tap("นำออก");
  await tap("ปรับแต่งผู้คน");
  await tap("แบบถัดไป");
  await tap("เรียกคืน");
  await tap("เรียกคืนผู้คนทั้งหมด");
  await p.locator(".peopleDialog").getByRole("button",{name:"เสร็จสิ้น",exact:true}).tap();
  await p
    .locator(".peopleLaunch")
    .getByText("ลบผู้คนส่วนเกิน")
    .or(p.getByText("ลบผู้คนส่วนเกิน"))
    .first()
    .waitFor();
  assert.equal(calls, 2);
  assert.deepEqual(errors, []);
  assert.deepEqual(outbound, []);
  console.log("people ok");
} finally {
  await b.close();
}
