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
    p.setDefaultTimeout(12000);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    const portrait = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 800;
      c.height = 1600;
      c.getContext("2d").fillStyle = "#ab8766";
      c.getContext("2d").fillRect(0, 0, 800, 1600);
      return c.toDataURL().split(",")[1];
    });
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "portrait.png",
        mimeType: "image/png",
        buffer: Buffer.from(portrait, "base64"),
      });
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await tap("พรีเซ็ต");
    await tap("โปรไฟล์ LUT");
    async function bake(){
      const dl = p.waitForEvent("download");
      await tap("ส่งออกโทน .cube");
      const fs = await import("node:fs/promises");
      const text = await fs.readFile(await (await dl).path(),"utf8");
      const rows = text.trim().split("\n").slice(4);
      assert.equal(rows.length,33**3);
      return rows;
    }
    const neutral = await bake();
    assert.equal(neutral[32],"1.000000 0.000000 0.000000");
    assert.equal(neutral[32*33],"0.000000 1.000000 0.000000");
    assert.equal(neutral[32*33**2],"0.000000 0.000000 1.000000");
    const files = ["LUT_3D_SIZE 2\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n0 0 0\n1 0 0\n0 1 0\n1 1 0","LUT_1D_SIZE 2\n0 0 0\n1 1 1"];
    await p.locator("#cube").setInputFiles(files.map((s,i)=>({name:i+".CUBE",mimeType:"text/plain",buffer:Buffer.from(s)})));
    await p.locator("#cube ~ select option").nth(2).waitFor({state:"attached"});
    const flip = await bake();
    assert.equal(flip[0],"0.000000 0.000000 1.000000");
    assert.equal(flip.at(-1),"1.000000 1.000000 0.000000");
    console.log(engine.name(),"RGB order, 1D/3D import and LUT bake OK");
  } finally {await b.close()}
}
