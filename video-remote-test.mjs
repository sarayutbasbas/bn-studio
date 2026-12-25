import { chromium, webkit } from "playwright";
const mac = await chromium.launch({ channel: "chrome" });
const client = process.env.WK ? await webkit.launch() : mac;
const host = await mac.newPage();
const sender = await client.newPage({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
});
try {
  for (const p of [host, sender]) {
    p.on("pageerror", (e) => console.log(e.message));
    p.setDefaultTimeout(12000);
  }
  await host.goto("http://localhost:9001/?mac=1");
  const code = await host.locator(".macReceiver strong").innerText();
  await sender.addInitScript(() =>
    Object.defineProperty(navigator, "share", {
      value: () => new Promise(() => {}),
    }),
  );
  await sender.goto("http://127.0.0.1:9001/");
  await sender
    .locator("input[type=file]")
    .first()
    .setInputFiles(process.argv[2]);
  const out = sender.locator("output[data-number]:visible").first();
  await out.tap();
  await sender.locator(".uxPopup input").fill("1");
  await sender.locator(".uxPopup footer button:last-child").tap();
  await sender.locator('[aria-label="ส่งออกวิดีโอ"]').first().tap();
  await sender.getByText("ส่งออกด้วย Mac mini", { exact: true }).tap();
  await sender.locator(".macLink input").fill(code);
  const start = Date.now();
  await sender.locator(".macLink button").tap();
  const done = sender.getByText(/ตรวจแล้ว/);
  await done
    .or(sender.locator("[role=alert]"))
    .first()
    .waitFor({ timeout: 90000 });
  await host.getByText("ส่งไฟล์กลับแล้ว").waitFor();
  console.log(await done.innerText(), Date.now() - start);
} catch (e) {
  console.log(
    (await host.locator("body").innerText()).slice(0, 200),
    (await sender.locator("body").innerText()).slice(-500),
  );
  throw e;
} finally {
  if (client !== mac) await client.close();
  await mac.close();
}
