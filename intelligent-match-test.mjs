import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch(
    engine === webkit
      ? {}
      : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
  );
  try {
    const page = await browser.newPage();
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
    const result = await page.evaluate(async () => {
      const { captureMatch, matchScenes } = await import("/matchScene.ts");
      const { matchGrade, matchCube, matchFit } =
        await import("/colorMatch.ts");
      const images = await Promise.all(
        ["Alps", "Dolomites"].map(async (name) => {
          const img = new Image();
          img.src = "/" + name + ".jpg";
          await img.decode();
          return captureMatch(img);
        }),
      );
      const maps = await matchScenes(images, new AbortController().signal);
      const fit = matchGrade(...images, maps);
      const make = (color) => {
        const c = document.createElement("canvas");
        c.width = c.height = 160;
        const ctx = c.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 160, 160);
        return ctx;
      };
      const face = make("#c48564"),
        ref = make("#d09780");
      const labels = {
        alpha: new Uint8ClampedArray(160 * 160).fill(1),
        w: 160,
        h: 160,
      };
      const skin = matchGrade(face.canvas, ref.canvas, [labels, labels]);
      const unmatched = matchGrade(face.canvas, ref.canvas, [
        labels,
        { ...labels, alpha: labels.alpha.map(() => 2) },
      ]);
      ref.fillStyle = "black";
      ref.fillRect(0, 0, 160, 20);
      ref.fillRect(0, 140, 160, 20);
      const bars = matchGrade(face.canvas, ref.canvas, [labels, labels]);
      const { pipeline } = await import("/videoGrade.ts");
      const canvas = document.createElement("canvas"),
        pipe = pipeline(canvas, 160, 160);
      const guards = [];
      for (const [key, from, to] of [
        ["cm101", "#c48564", "#57c870"],
        ["cm102", "#888888", "#bd7660"],
        ["cm103", "#cccccc", "#ffffff"],
        ["cm104", "#303030", "#000000"],
      ]) {
        const src = make(from),
          dst = make(to);
        pipe.context.drawImage(src.canvas, 0, 0);
        const recipe = matchGrade(src.canvas, dst.canvas, []);
        const pixel = (ctx) => ctx.getImageData(40, 40, 1, 1).data;
        const original = pixel(src);
        const distance = (value) => {
          pipe.render(
            { global: { ...recipe, [key]: value } },
            0,
            true,
            undefined,
            160,
          );
          dst.drawImage(canvas, 0, 0);
          // Skin and neutral controls preserve chroma independently of exposure.
          if (key === "cm101" || key === "cm102") {
            const [r, g, b] = pixel(dst),
              [x, y, z] = original;
            return Math.abs(r - g - (x - y)) + Math.abs(b - g - (z - y));
          }
          return pixel(dst).reduce(
            (s, x, i) => s + Math.abs(x - original[i]),
            0,
          );
        };
        guards.push([distance(0), distance(100)]);
      }
      const modes = [];
      const src = make("#87634b"),
        dst = make("#b39c87");
      const recipe = matchGrade(src.canvas, dst.canvas, []);
      pipe.context.drawImage(src.canvas, 0, 0);
      for (let cm105 = 0; cm105 < 6; cm105++) {
        pipe.render({ global: { ...recipe, cm105 } }, 0, true, undefined, 160);
        dst.drawImage(canvas, 0, 0);
        modes.push(Array.from(dst.getImageData(0, 0, 1, 1).data.slice(0, 3)));
      }
      pipe.context.drawImage(images[0], 0, 0, 160, 160);
      function adjusted(values) {
        pipe.render({ global: { ...fit, ...values } }, 0, true, undefined, 160);
        return canvas.toDataURL();
      }
      const baseline = adjusted({});
      const changes = [106, 107, 108, 109, 110, 111].map(
        (i) => adjusted({ ["cm" + i]: 0 }) !== baseline,
      );
      pipe.dispose();
      return {
        changes,
        modes,
        guards,
        labels: maps.map((m) => Array.from(new Set(m.alpha))),
        sky: fit.cm82,
        tree: fit.cm88,
        skin: skin.cm94,
        unmatched: !!unmatched.cm94,
        bars: Math.abs(bars.cm22 - skin.cm22),
        valid: matchFit(fit).every(Number.isFinite),
        size: matchCube(matchFit(fit)).length,
      };
    });
    console.log(engine.name(), result);
    assert(result.changes.every(Boolean));
    const [r, g, b] = result.modes[4],
      [x, y, z] = result.modes[5];
    assert(
      Math.abs(0.2126 * (r - 135) + 0.7152 * (g - 99) + 0.0722 * (b - 75)) < 1,
    );
    assert(Math.abs(x - y - 36) <= 1 && Math.abs(y - z - 24) <= 1);
    assert.equal(new Set(result.modes.map(String)).size, 6);
    assert(
      result.guards.every(([a, b]) => b < a) &&
        result.valid &&
        result.skin &&
        !result.unmatched &&
        !result.bars &&
        (result.sky || result.tree),
    );
  } finally {
    await browser.close();
  }
}
