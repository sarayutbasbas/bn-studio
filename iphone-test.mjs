import { webkit, devices } from "playwright";
const b = await webkit.launch();
try {
  const p = await b.newPage({
    ...devices["iPhone 15"],
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.100 Mobile/15E148 Safari/604.1",
  });
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 160));
  });
  p.on("requestfailed", (r) => console.log(r.url(), r.failure()));
  await p.goto("https://studio-bn-dev.basnana.com/", {
    waitUntil: "domcontentloaded",
  });
  await p.waitForTimeout(3500);
  console.log(
    await p.evaluate(() => [
      document.body.innerText.slice(0, 260),
      document.querySelector(".viewport > canvas")?.width,
    ]),
  );
  await p.screenshot({ path: "/tmp/bn-ios.png" });
} finally {
  await b.close();
}
