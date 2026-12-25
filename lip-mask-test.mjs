import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const s = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 5191 },
  optimizeDeps: { noDiscovery: true },
});
await s.listen();
try {
  for (const e of [chromium, webkit]) {
    const b = await e.launch(e === chromium ? { channel: "chrome" } : {});
    try {
      const p = await b.newPage();
      await p.goto(s.resolvedUrls.local[0] + "geometry.ts");
      const result = await p.evaluate(async () => {
        const { maskCanvas, defaults } = await import("/engine.ts");
        const { lipMask } = await import("/LipMask.ts");
        const ring = (rx, ry) =>
          Array.from({ length: 20 }, (_, i) => [
            0.5 - rx * Math.cos((i * Math.PI) / 10),
            0.5 - ry * Math.sin((i * Math.PI) / 10),
          ]);
        const c = new OffscreenCanvas(400, 400),
          ctx = c.getContext("2d");
        ctx.fillStyle = "#d09872";
        ctx.fillRect(0, 0, 400, 400);
        for (const [rx, ry, color] of [
          [160, 86, "#aa4050"],
          [124, 40, "#441e1e"],
        ]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(200, 200, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        const outer = ring(0.4, 0.215);
        const smile = ring(0.31, 0.1);
        function detect(opening) {
          return lipMask(c, [...outer, ...opening]);
        }
        for (const opening of [ring(0.31, 0), ring(0.31, 0.022), smile]) {
          if (
            JSON.stringify(detect(opening).contours) !==
            JSON.stringify([outer, opening])
          )
            throw Error("Normal lip contours changed");
        }
        ctx.fillStyle = "#fffbe0";
        ctx.beginPath();
        ctx.ellipse(200, 200, 124, 40, 0, 0, Math.PI * 2);
        ctx.fill();
        if (detect(smile).refinedLips) throw Error("Teeth misclassified");
        ctx.fillStyle = "#ee9099";
        ctx.beginPath();
        ctx.ellipse(200, 264, 51, 50, 0, 0, Math.PI * 2);
        ctx.fill();
        const ai = detect(smile);
        return [0, 30, 100].map((autoFeather) => {
          const mask = maskCanvas(
            { autoFeather, ai, strokes: [] },
            400,
            400,
            defaults,
            { width: 400, height: 400 },
          ).getContext("2d");
          return [
            [200, 140],
            [200, 200],
            [200, 260],
            [200, 285],
            [110, 250],
            [200, 116],
          ].map(([x, y]) => mask.getImageData(x, y, 1, 1).data[3]);
        });
      });
      console.log(e.name(), result);
      for (const [upper, inside, tongue, tip, lower, edge] of result)
        assert.ok(
          upper > 0 && lower > 0 && edge > 0 && inside + tip + tongue === 0,
        );
    } finally {
      await b.close();
    }
  }
} finally {
  await s.close();
}
