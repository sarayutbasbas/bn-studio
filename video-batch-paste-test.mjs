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
  const bytes=(await import("node:fs")).readFileSync(process.argv[2]);
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  await p.locator("input[type=file]").first().setInputFiles(["a.mp4","b.mp4","c.mp4"].map(name=>({name,mimeType:"video/mp4",buffer:bytes})));
  await p.locator("[data-tile]").nth(2).waitFor();
  await p.locator("[data-tile]").first().tap();
  await p.locator(".veFilm canvas").waitFor();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  await tap("สี");await tap("ขาวดำ");
  await tap("โหนดสี");
  await tap("เพิ่มโหนด");
  await p.getByLabel("ชื่อโหนด",{exact:true}).last().fill("ทดสอบ");
  await p.getByLabel("ชื่อโหนด",{exact:true}).last().press("Enter");
  await tap("เพิ่มเติม");
  await tap("คัดลอกพรีเซ็ต");
  await tap("คัดลอกชุดสีทั้งหมด");
  await tap("กลับ");
  await tap("เลือกภาพ");
  await p.locator("[data-tile]").nth(1).tap();
  await p.locator("[data-tile]").nth(2).tap();
  await p.locator(".pasteVideos").tap();
  await p.locator(".editorDialog").getByText("วางพรีเซ็ต",{exact:true}).tap();
  await p.locator(".pasteVideos").waitFor({state:"detached"});
  const list=await p.evaluate(()=>new Promise(resolve=>{
    const req=indexedDB.open("StudioBN");
    req.onsuccess=()=>{const r=req.result.transaction("photos").objectStore("photos").getAll();r.onsuccess=()=>resolve(r.result.map(p=>p.videoGrade))};
  }));
  assert.equal(list.length,3);
  for(const row of list){
    assert.equal(row.upstream.length,1);
    assert.ok(row.upstream[0].global.mono);
    assert.equal(row.name,"ทดสอบ");
  }
  console.log("Batch paste OK");
}finally{await b.close()}
