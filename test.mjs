import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on("pageerror", console.error);
p.on("console", (m) => console.log(m.text().slice(0, 300)));
await p.goto("http://localhost:4178");
await p.waitForTimeout(1700);
console.log(await p.locator("body").innerText());
await p.screenshot({ path: "/tmp/bnd.png" });
await p.setViewportSize({ width: 390, height: 844 });
await p.screenshot({ path: "/tmp/bnm.png" });
await b.close();
