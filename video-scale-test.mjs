import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ userAgent: "iPhone" });
  await p.goto("http://127.0.0.1:5197");
  await p.evaluate(() =>
    document.body.insertAdjacentHTML(
      "beforeend",
      "<input type=file id=fixture>",
    ),
  );
  await p.locator("#fixture").setInputFiles(process.argv[2]);
  const sizes = [];
  for (const h of [1080, 2160]) {
    const r = await p.evaluate(async (h) => {
      const { encode } = await import("/videoExport.ts");
      const profiles = await import("/exportProfiles.ts");
      const f = document.querySelector("#fixture").files[0],
        w = (h * 16) / 9;
      const rate = profiles.autoMbps?.(34, 3840, 2160, w, h) ?? 34;
      const x = await encode(
        f,
        { global: { temp: 30 }, upstream: [{ global: { contrast: 15 } }] },
        w,
        h,
        [w, h],
        rate,
        false,
        AbortSignal.timeout(90000),
        () => {},
        true,
        undefined,
        undefined,
        undefined,
        true,
        true,
        false,
      );
      const v = document.createElement("video");
      await new Promise((ok, err) => {
        v.onloadedmetadata = ok;
        v.onerror = () => err(Error("decode"));
        v.src = URL.createObjectURL(x.file);
      });
      URL.revokeObjectURL(v.src);
      return [
        v.videoWidth,
        v.videoHeight,
        x.file.size,
        x.frames,
        rate,
        x.stats.path,
        x.stats.total,
        x.stats.retries,
      ];
    }, h);
    console.log(r);
    assert.deepEqual(r.slice(0, 2), [(h * 16) / 9, h]);
    sizes.push(r[2]);
  }
  assert(sizes[0] < sizes[1] * 0.7);
} finally {
  await b.close();
}
