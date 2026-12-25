import { chromium } from "playwright";
import fs from "node:fs";
const b = await chromium.launch({ channel: "chrome" });
try {
  let p = await b.newPage();
  await p.addScriptTag({
    content: fs
      .readFileSync("geometry.ts", "utf8")
      .replaceAll("export function", "function"),
  });
  console.log(
    await p.evaluate(() => {
      let n = 0,
        max = 0,
        info;
      for (const img of [
        { width: 2048, height: 1365 },
        { width: 1080, height: 1920 },
        { width: 4032, height: 3024 },
      ]) {
        for (const rotation of [0, 90, 180, 270])
          for (const ratio of [0, 0.8, 1, 9 / 16, 1.91, 3 / 4])
            for (const angle of [-45, -35.7, -1, 0, 13.5, 45])
              for (const crop of [10, 33, 95, 100, 200])
                for (const x of [0, 50, 100])
                  for (const y of [0, 50, 100]) {
                    let { matrix, w, h } = bounds(
                      { angle, crop, x, y, rotation, ratio, mirror: x === 0 },
                      img,
                    );
                    let inv = matrix.inverse();
                    for (const i of [0, w])
                      for (const j of [0, h]) {
                        let pt = inv.transformPoint({ x: i, y: j });
                        const delta = Math.max(
                          -pt.x,
                          -pt.y,
                          pt.x - img.width,
                          pt.y - img.height,
                        );
                        if (delta > max) {
                          max = delta;
                          info = {
                            angle,
                            crop,
                            x,
                            y,
                            rotation,
                            ratio,
                            w,
                            h,
                            px: pt.x,
                            py: pt.y,
                          };
                        }
                      }
                    n++;
                  }
      }
      if (max > 1e-6) throw Error(JSON.stringify({ max, info }));
      return n + " crop bounds OK";
    }),
  );
} finally {
  await b.close();
}
