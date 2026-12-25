import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", { value: () => false }),
  );
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.locator(".veFilm canvas").waitFor();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("โหนดสี");
  await tap("เพิ่มโหนด");
  await p.getByLabel("ชื่อโหนด",{exact:true}).last().fill("ทดสอบ");
  await p.getByLabel("ชื่อโหนด",{exact:true}).last().press("Enter");
  await tap("เพิ่มเติม");
  await tap("คัดลอกพรีเซ็ต");
  const checks=p.locator(".copySettings input:checked");
  assert.equal(await checks.count(),12);
  await p.getByText("เลือกทั้งหมด",{exact:true}).last().tap();
  assert.equal(await checks.count(),0);
  await p.getByText("เลือกทั้งหมด",{exact:true}).last().tap();
  await tap("ยืนยันการคัดลอก");
  await tap("เพิ่มโหนด");
  await tap("เพิ่มเติม");
  await tap("วางพรีเซ็ต");
  await p.waitForTimeout(250);
  assert.equal(await p.getByLabel(/^เลือกโหนด \d/).count(),2);
  console.log("Video copy UI OK");
}finally{await b.close()}
