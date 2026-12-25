import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", console.error);
  p.on("console", (m) => console.log(m.text().slice(0, 200)));
  let click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  await p.locator("header").waitFor();
  await p.waitForSelector("footer span");
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  let sample = async () => {
    await p.waitForTimeout(350);
    console.log(
      await p.evaluate(() => {
        let c = document.createElement("canvas").getContext("2d");
        c.drawImage(
          document.querySelector(".viewport > canvas"),
          0,
          0,
          100,
          100,
        );
        return [...c.getImageData(50, 50, 1, 1).data];
      }),
      await p.locator(".toast").allTextContents(),
    );
  };
  await p.locator("main[data-editing]").waitFor();
  await sample();
  await p
    .getByRole("slider", { name: "การรับแสง", exact: true })
    .first()
    .press("ArrowRight");
  await sample();
  await click("ประวัติการแก้ไข");
  await click("ย้อนกลับ");
  await sample();
  await click("ทำซ้ำ");
  await click("รีเซ็ต");
  await p.locator("dialog").getByRole("button", { name: "ยืนยัน" }).click();
  await sample();
  await click("มาสก์");
  await click("สร้างมาสก์");
  let canvas = p.locator(".viewport > canvas");
  await canvas.click();
  await sample();
  await click("แสง");
  await p.getByRole("slider", { name: "การรับแสง" }).press("End");
  await sample();
  await click("ส่งออก");
  await click("ตั้งค่าการส่งออก");
  let download = p.waitForEvent("download");
  await click("ดาวน์โหลดรูปภาพ");
  await (await download).saveAs("/tmp/bnexport.jpg");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("/tmp/bnexport.jpg");
  await p.waitForFunction(
    () => document.querySelector(".filename").innerText === "bnexport.jpg",
  );
  await sample();
  await p.context().setOffline(true);
  await p.reload();
  await p.locator("[data-tile]").first().click();
  await p.waitForFunction(
    () => document.querySelector(".viewport > canvas").width === 2048,
  );
  await sample();
  console.log("offline OK");
} finally {
  await b.close();
}
