import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => console.log(m.text().slice(0, 180)));
  p.setDefaultTimeout(12000);
  await p.goto("http://localhost:" + (process.argv[2] || 9001));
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
  await tap("มาสก์");
  async function mask(name) {
    await tap(name);
    await p.waitForSelector(".busy", { state: "hidden" });
    await p.locator(".maskFooter").getByText(name, { exact: false }).waitFor();
    console.log(name, await p.locator(".toast,.maskFooter").allTextContents());
  }
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await mask("เลือกท้องฟ้า");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bn-person.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bn-person.jpg",
  );
  await mask("เลือกคน");
  await p.waitForTimeout(400);
  await p.screenshot({ path: "/tmp/bnmask.png" });
  await tap("เพิ่มมาสก์");
  await mask("เลือกพื้นหลัง");
  await tap("ส่งออก");
  await p.waitForTimeout(800);
  await p.screenshot({ path: "/tmp/bnshare.png" });
  await tap("เพิ่มเส้นขอบและแชร์…");
  await tap("1:1");
  await p.waitForTimeout(600);
  await p.screenshot({ path: "/tmp/bnframe.png" });
  let download = p.waitForEvent("download");
  await tap("บันทึกพร้อมเส้นขอบ");
  await (await download).saveAs("/tmp/bnsquare.jpg");
} finally {
  await browser.close();
}
