import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(4000);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/Dolomites.jpg");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await p.locator("main[data-editing]").waitFor();
    await tap("แสง");
    const slider=p.getByRole("slider",{name:"คอนทราสต์",exact:true});
    for(let i=0;i<24;i++)await slider.press(i%2?"Home":"End");
    await p.waitForTimeout(700);
    await tap("ประวัติการแก้ไข");
    await tap("เวอร์ชัน");
    await p.getByText(/ย้อนกลับได้ 20 ขั้น/).waitFor();
    await tap("เก่าสุด");
    await tap("ประวัติการแก้ไข");
    await tap("ทำซ้ำ");
    await p.waitForTimeout(500);
    await p.evaluate(async()=>{
      const get=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
      const db=await get(indexedDB.open("StudioBN"));
      const tx=db.transaction(["photos","edits"],"readwrite");
      const edits=tx.objectStore("edits"), photos=tx.objectStore("photos");
      const [row]=await get(edits.getAll());
      if(row.past.length!==1 || row.future.length!==19)throw Error("Unexpected redo count");
      const photo=await get(photos.get(row.id));
      const heavy=()=>({aiFlash:{data:new ArrayBuffer(9*1024*1024)}});
      row.past=[heavy(),heavy(),{...row.a,contrast:50}];
      row.future=[];
      edits.put(row);
      photos.put({...photo,editBytes:19*1024*1024,historyLimited:false});
      await new Promise(resolve=>tx.oncomplete=resolve);
      db.close();
    });
    await p.reload();
    await p.waitForFunction(async()=>{
      const db=await new Promise(resolve=>{const r=indexedDB.open("StudioBN");r.onsuccess=()=>resolve(r.result)});
      const rows=await new Promise(resolve=>{const r=db.transaction("edits").objectStore("edits").getAll();r.onsuccess=()=>resolve(r.result)});
      db.close();
      return rows[0].past.length===2 && rows[0].past.at(-1).contrast===50;
    });
    console.log(engine.name(),"history, undo/redo and 16 MB migration OK");
  }finally{await b.close()}
}
