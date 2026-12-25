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
  await p.goto(process.env.STUDIO_URL || "http://localhost:9001");
  const buffer=(await import("node:fs")).readFileSync(process.argv[2]);
  await p.locator("input[type=file]").first().setInputFiles(["a.mp4","b.mp4"].map(name=>({name,mimeType:"video/mp4",buffer})));
  await p.locator("[data-tile]").nth(1).waitFor();
  await p.locator("[data-tile]").first().tap();
  await p.locator(".veFilm canvas").waitFor();
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const frame = async () => {
    await p.waitForTimeout(250);
    return p
      .locator(".veStage > canvas")
      .first()
      .evaluate((c) => c.toDataURL());
  };
  const exposure = p.locator('.veControls input[aria-label="การรับแสง"]');
  await exposure.fill("-0.72");
  const single = await frame();
  await tap("โหนดสี");
  const calls=[];let frames = 0;
  await p.route("**/api/edit**", async (route) => {
    const body = route.request().postDataBuffer();
    frames = body.toString("latin1").split("image/jpeg").length - 1;
    calls.push({shot:body.includes('name="shot"'),prompt:body.includes("ลดเหลือง"),style:["Natural","Cinematic","Dramatic"].find(x=>body.includes(x)),refine:body.includes('name="refine"'),image:body.subarray(body.indexOf(Buffer.from([255,216,255])),body.indexOf(Buffer.from([255,217]))+2)});
    const keys =
      "olive faces exposure contrast high shadow white black temp tint mixer3 mixer4 mixer5 vib sat grade0 grade1 grade6 grade7 vignette";
    assert.equal(body.toString("latin1").split('name="reference"').length-1,3);
    await route.fulfill({
      json: Object.fromEntries(
        keys.split(" ").concat("toe shoulder grade3 grade4 rolloff protectSkin".split(" "),Array.from({length:24},(_,i)=>"mixer"+i)).map((k) => [k, k === "exposure" ? 0.41 : 5]),
      ),
    });
  });
  await tap("AI Cinematic");
  await p.locator(".gradeRefs input[type=file]").setInputFiles(["public/Forest.jpg","public/Coast.jpg","public/Lake.jpg","public/Alps.jpg"]);
  await p.locator(".gradeRefs>div img").nth(2).waitFor();
  assert.equal(await p.locator(".gradeRefs>div img").count(),3);
  await tap("ลบ REF 2");
  assert.equal(await p.locator(".gradeRefs>div img").count(),2);
  await p.locator(".gradeRefs input[type=file]").setInputFiles("public/Alps.jpg");
  await p.locator(".gradeRefs>label input").check();
  await p.locator(".lookLibrary summary").first().tap();
  await p.getByLabel("ชื่อชุด REF").fill("Golden");
  await p.locator(".lookLibrary").getByText("บันทึก",{exact:true}).tap();
  await p.getByText("Golden",{exact:true}).waitFor();
  await tap("ยกเลิก");
  await tap("AI Cinematic");
  await p.locator(".lookLibrary summary").first().tap();
  await tap("Golden");
  await p.locator(".gradeRefs>label input:checked").waitFor();
  await p.locator(".lookLibrary summary").last().tap();
  await p.locator(".lookLibrary input[type=checkbox]").check();
  await p.getByLabel("คำสั่งเกลี่ยสี").fill("ลดเหลือง");
  await p.locator(".gradeRefs select").selectOption("Kodak");
  await p.getByLabel(/สร้าง 3 โทน/).check();
  await p.getByLabel(/จับคู่มุมกล้อง/).check();
  await p.getByText(/สูงสุด 6 คำขอ/).waitFor();
  await tap("ปรับสีอัตโนมัติ");
  await tap("Dramatic");
  await tap("ใช้โทนนี้");
  await p.getByText("ปรับสีครบ 2 คลิป").waitFor({timeout:20000}).catch(async e=>{console.log(calls.length,(await p.locator("body").innerText()).slice(-450));throw e});
  assert.deepEqual(calls.map(c=>c.style),["Natural","Cinematic","Dramatic","Dramatic","Dramatic","Dramatic"]);
  assert.deepEqual(calls.map(c=>c.shot),[false,false,false,false,true,true]);
  assert(calls.every(c=>c.prompt));
  await tap("โหนดสี");
  await p.getByText("Film · Kodak",{exact:true}).first().waitFor();
  console.log("AI directions OK");
}finally{await b.close()}
