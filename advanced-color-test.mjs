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
  await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  if (!process.env.PROD) {
    const results = await p.evaluate(async () => {
      const { pipeline } = await import("/videoGrade.ts");
      const canvas = document.createElement("canvas"),
        pipe = pipeline(canvas, 64, 64, [64, 64]);
      function color(global, rgb) {
        pipe.context.fillStyle = "rgb(" + rgb.join(",") + ")";
        pipe.context.fillRect(0, 0, 64, 64);
        pipe.render({ global }, 0, true);
        const gl = canvas.getContext("webgl2"),
          a = new Uint8Array(4);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
        return [...a].slice(0, 3);
      }
      const red = [220, 30, 30],
        blue = [30, 30, 220];
      const select = { proPicked: 1, proSat: 76, proLight: 49, proShift: 120 };
      const gray = [105, 124, 87].map((x, i) =>
        color({ proInput: i + 1 }, [x, x, x]),
      );
      const curves = [120, -100, 40, -100].map((x, i) =>
        color({ ["proK" + (i === 3 ? 11 : i)]: x }, red),
      );
      const pixels = {
        gray,
        sony: color({ proInput: 1, proGamut: 4 }, [105, 105, 105]),
        pink: color({ ...select, proShift: 0, proMaskPreview: 1 }, red),
        untouched: color({ ...select, proMaskPreview: 1 }, blue),
        curves,
        red: color(select, red),
        blue: color(select, blue),
        plain: color({}, red),
        hlg: color({ proInput: 4 }, [128, 128, 128]),
        srgb: color({ proInput: 5, proOutput: 1 }, [128, 128, 128]),
      };
      pipe.dispose();
      return pixels;
    });
    console.log(results);
    assert.ok(results.sony.every((x) => Math.abs(x - 104) < 4));
    assert.ok(results.pink[2] > 55);
    assert.deepEqual(results.untouched, [30, 30, 220]);
    assert.deepEqual(results.blue, [30, 30, 220]);
    assert.deepEqual(results.plain, [220, 30, 30]);
    assert.ok(results.red[1] > 210);
    assert.ok(
      results.curves[0][1] > 210 &&
        results.curves[1][0] < 130 &&
        results.curves[2][1] > 55 &&
        results.curves[3][0] < 220,
    );
    assert.ok(results.gray.every((row) => Math.abs(row[0] - 104) < 4));
  }
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  await p.locator(".veFilm canvas").waitFor();
  const tap = (label) =>
    p.getByRole("button", { name: label, exact: true }).first().tap();
  await tap("โหนดสี");
  assert.equal(await p.locator(".nodeHead .autoGrade").innerText(), "AI");
  await tap("แปลงสี");
  await p.locator(".proColor select").first().selectOption("1");
  assert.equal(await p.locator(".proColor select").nth(1).inputValue(), "2");
  await tap("สี");
  await p.waitForTimeout(260);
  const colorHeight = (await p.locator(".veStage").boundingBox()).height;
  await tap("เลือกสี HSL");
  assert.equal((await p.locator(".veStage").boundingBox()).height, colorHeight);
  await p.locator(".hslTarget").waitFor();
  await p.waitForTimeout(300);
  const box = await p.locator(".veStage > canvas").first().boundingBox();
  const lens = p.locator(".proGlass");
  await p.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.25);
  await p.mouse.down();
  await lens.waitFor({ state: "visible" });
  const fixed = await lens.boundingBox();
  assert.ok(Math.abs(fixed.width - fixed.height) < 0.01);
  await p.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.75, {
    steps: 10,
  });
  await p.waitForTimeout(60);
  assert.deepEqual(await lens.boundingBox(), fixed);
  await p.mouse.up();
  assert.equal(await lens.isVisible(), false);
  const hex = p.getByLabel("รหัสสี HEX");
  await hex.fill("#3C9EFA");
  await hex.evaluate((input) => {
    input.focus();
    Object.defineProperty(visualViewport, "height", { configurable: true, value: 400 });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  const raised = await hex.boundingBox();
  assert.ok(raised.y > 0 && raised.y + raised.height <= 400);
  await hex.press("Enter");
  await p.evaluate(() => {
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  assert.equal(await hex.inputValue(), "#3C9EFA");
  await p.locator(".proGlass").waitFor({ state: "hidden" });
  await tap("แสดงพื้นที่สี HSL");
  await p.locator(".gradeHead .hslEye[aria-pressed=true]").waitFor();
  await p.getByLabel("เปลี่ยนเฉดสี", { exact: true }).fill("55");
  await p
    .locator('.gradeHead button[aria-label="แสดงพื้นที่สี HSL"][aria-pressed=false]')
    .waitFor();
  await tap("เสร็จสิ้น");
  await tap("เคิร์ฟสี");
  await p.locator(".vePanel .proGraph").waitFor();
  assert.equal(await p.locator(".veStage .proGraph").count(), 0);
  await p.locator(".proGraph").tap({ position: { x: 42, y: 24 } });
  assert.notEqual(
    await p.getByLabel("Hue vs Hue", { exact: true }).inputValue(),
    "0",
  );
  await p.locator(".proPoints button").nth(2).tap();
  await p.getByLabel("Hue vs Hue", { exact: true }).fill("30");
  await p.locator(".proGraph circle").nth(1).dblclick({ force: true });
  assert.equal(
    await p.getByLabel("Hue vs Hue", { exact: true }).inputValue(),
    "0",
  );
  await p.locator(".proPoints button").nth(2).tap();
  assert.equal(
    await p.getByLabel("Hue vs Hue", { exact: true }).inputValue(),
    "30",
  );
  await tap("ยกเลิก");
  await tap("เคิร์ฟสี");
  assert.equal(
    await p.getByLabel("Hue vs Hue", { exact: true }).inputValue(),
    "0",
  );
  await tap("เสร็จสิ้น");
  await tap("เลือกสี HSL");
  await p.locator(".hslTarget").waitFor();
  await p.getByLabel("เปลี่ยนเฉดสี", { exact: true }).fill("80");
  await tap("ยกเลิก");
  await p.waitForTimeout(950);
  await p.reload();
  await p.locator("[data-tile]").first().tap();
  await p.locator(".veStage video").waitFor({ state: "attached" });
  await tap("แปลงสี");
  await p.locator(".proColor").waitFor();
  assert.equal(await p.locator(".proColor select").first().inputValue(), "1");
  await tap("สี");
  await tap("เลือกสี HSL");
  assert.equal(
    await p.getByLabel("เปลี่ยนเฉดสี", { exact: true }).inputValue(),
    "55",
  );
  await p.locator(".hslTarget").waitFor();
  await tap("ยกเลิก");
  await tap("ครอป");
  const crop = p.locator(".coCropTools");
  await crop.waitFor();
  assert.equal(await crop.evaluate((el) => el.scrollWidth - el.clientWidth), 0);
  await p.waitForFunction((width) => {
    const rect = document.querySelector(".coCropTools .cropActions")?.getBoundingClientRect();
    return rect && Math.abs(rect.right - width) < 1 && Math.abs(rect.left) < 1;
  }, p.viewportSize().width);
  const row = await p.locator(".coCropTools .cropActions").boundingBox();
  assert.ok(row.y + row.height <= (await crop.boundingBox()).y + 1);
  assert.ok(row.x + row.width >= 389);
  console.log("advanced controls + recovery OK");
} finally {
  await b.close();
}
