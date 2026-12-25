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
  await tap("ลบวัตถุ AI");
  const stage = p.locator(".peopleStage canvas").last();
  const header = p.locator(".peopleDialog .brushHeader");
  const done = header.getByRole("button",{name:"เสร็จสิ้น"});
  const cancel = header.getByRole("button",{name:"ยกเลิก"});
  await done.waitFor();
  await stage.tap({position:{x:60,y:100}});
  await done.tap();
  await p.locator(".personPin").first().waitFor();
  await done.tap();
  await p.getByText("ปรับวัตถุ").waitFor();
  assert.equal(calls,1);
  assert.deepEqual(errors,[]);
  console.log("Object removal mock passed");
}finally{await b.close()}
