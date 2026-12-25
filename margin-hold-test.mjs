import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(12000);
  p.on("console", (m) => console.log(m.text().slice(0, 150)));
  p.on("pageerror", console.error);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  let tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  const canvas = p.locator(".viewport > canvas");
  await tap("ครอป");
  await tap("อิสระ");
  await p.waitForTimeout(350);
  const box=await p.locator(".cropFrame").boundingBox();
  const x=box.x+box.width/2, bottom=box.y+box.height;
  await send("touchStart",[x,bottom]);
  await send("touchMove",[x,bottom-55]);
  await send("touchEnd");
  await p.waitForTimeout(400);
  await tap("ใช้การครอป");
  await p.waitForTimeout(600);
  const badge=p.locator(".viewport > small");
  const bounds=await canvas.boundingBox();
  assert.ok(bounds.width/bounds.height>1.55);
  for(const y of [bounds.y-24,bounds.y+bounds.height+24]){
    assert.equal(await p.evaluate(y=>document.elementFromPoint(195,y).className,y),"viewport");
    await send("touchStart",[195,y]);
    await badge.waitFor({timeout:2000});
    await send("touchEnd");
    await badge.waitFor({state:"hidden",timeout:2000});
  }
  await send("touchStart",[195,bounds.y-24]);
  await send("touchMove",[195,bounds.y-40]);
  await p.waitForTimeout(350);
  assert.equal(await badge.count(),0);
  await send("touchEnd");
  console.log("Cropped photo top and bottom margin holds, release and drag OK");
}finally{await b.close()}
