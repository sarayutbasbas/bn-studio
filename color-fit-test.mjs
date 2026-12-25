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
      const { pipeline } = await import("/videoGrade.ts");
      const { matchGrade } = await import("/colorMatch.ts");
      const n = 160,
        canvas = document.createElement("canvas"),
        pipe = pipeline(canvas, n, n);
      const src = pipe.context,
        ref = document.createElement("canvas").getContext("2d");
      ref.canvas.width = ref.canvas.height = n;
      const read = (ctx) => ctx.getImageData(0, 0, n, n).data;
      for (let i = 0; i < n; i++) {
        const x = i / (n - 1);
        src.fillStyle = "rgb(" + [x * 255, x * 255, x * 255].join(",") + ")";
        src.fillRect(i, 0, 1, n);
        const y = 16 + 220 * x ** 0.72;
        ref.fillStyle = "rgb(" + [y + 12, y, y - 10].join(",") + ")";
        ref.fillRect(i, 0, 1, n);
      }
      const original = read(src),
        goal = read(ref);
      const err = (a, b) =>
        a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / (3 * n * n);
      function render(global, cube) {
        pipe.render({ global, cube }, 0, true, undefined, n);
        const c = document.createElement("canvas").getContext("2d");
        c.canvas.width = c.canvas.height = n;
        c.drawImage(canvas, 0, 0);
        return read(c);
      }
      const g = matchGrade(src.canvas, ref.canvas);
      const image = render(g);
      const identity = err(
        original,
        render(matchGrade(src.canvas, src.canvas)),
      );
      const disabled = err(original, render({ ...g, matchStrength: 0 }));
      const data = new Uint8Array(32);
      for (let i = 0; i < 8; i++)
        data.set(
          [i & 1 ? 255 : 0, i & 2 ? 255 : 0, i & 4 ? 255 : 0, 255],
          4 * i,
        );
      const stack = err(image, render(g, { n: 2, data }));
      const restored = err(image, render(JSON.parse(JSON.stringify(g))));
      const photo = new Image();
      photo.src = "/Alps.jpg";
      await photo.decode();
      src.drawImage(photo, 0, 0, n, n);
      const gray = src.getImageData(0, 0, n, n),
        d = gray.data;
      for (let i = 0; i < d.length; i += 4)
        d[i] =
          d[i + 1] =
          d[i + 2] =
            0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      ref.putImageData(gray, 0, 0);
      const mono = render(matchGrade(src.canvas, ref.canvas));
      const tint =
        mono.reduce(
          (s, v, i) => s + (i % 4 === 0 ? Math.abs(v - mono[i + 2]) : 0),
          0,
        ) /
        (n * n);
      const error = canvas.getContext("webgl2").getError();
      pipe.dispose();
      return {
        tint,
        before: err(original, goal),
        after: err(image, goal),
        identity,
        disabled,
        restored,
        stack,
        error,
      };
    });
    console.log(engine.name(), result);
    assert(
      result.tint < 1 &&
        result.after < result.before * 0.5 &&
        result.identity < 1 &&
        result.disabled < 1 &&
        result.stack < 1 &&
        !result.restored &&
        !result.error,
    );
  } finally {
    await browser.close();
  }
}
