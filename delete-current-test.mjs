import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:9001");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/Dolomites.jpg");
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const tap = (name) => btn(name).tap();
  const confirm = async action=>{
    await tap("เพิ่มเติม");
    await p.locator(".morePanel .deleteCurrent").tap();
    const dialog=p.locator("dialog[open]");
    await dialog.getByText("ลบออกจากคลัง",{exact:true}).waitFor();
    await dialog.getByRole("button",{name:action,exact:true}).tap();
  };
  await confirm("ยกเลิก");
  assert.equal(await p.locator(".filename").innerText(),"Dolomites.jpg");
  await confirm("ลบ");
  await p.locator(".emptyGallery").waitFor();
  await p.reload();
  await p.locator(".emptyGallery").waitFor();
  console.log("Delete cancelled, confirmed and persisted");
}finally{await browser.close()}
