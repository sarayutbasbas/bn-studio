// MODES="trim amber" uses C0866.mov with PCM audio. MODES=fps uses a
// 10 s / 24 fps constant-rate fixture with AAC and browser AAC support.
// C0866.mov: WK=1 H=360,480,720,1080,2160 MODES="real grade plain" node video-stabilized-export-test.mjs <file>
import { webkit, chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK
  ? webkit.launch()
  : chromium.launch({ channel: "chrome" }));
try {
  const p = await browser.newPage({ userAgent: "iPhone" });
  await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  await p.evaluate(() =>
    document.body.insertAdjacentHTML(
      "beforeend",
      "<input type=file id=fixture>",
    ),
  );
  await p.locator("#fixture").setInputFiles(process.argv[2]);
  for (const height of (process.env.H || "2160").split(","))
    for (const mode of (process.env.MODES || "grade both stable").split(" ")) {
      const download = p.waitForEvent("download", { timeout: 120000 });
      void download.catch(() => {});
      const data = await p.evaluate(
        async ([mode, h]) => {
          const { encode } = await import("/videoExport.ts");
          const f = document.querySelector("#fixture").files[0];
          const g = ["amber", "trim", "fps"].includes(mode)
            ? {
                upstream: [
                  { global: { cineLift: -2.88 } },
                  { global: { cineSkin: 80 } },
                ],
                global: { cineAmber: 80, cineToe: 0 },
              }
            : ["stable", "plain", "border"].includes(mode)
              ? { global: {} }
              : {
                  global: { temp: 30 },
                  upstream: [{ global: { contrast: 15 } }],
                };
          if (
            ![
              "amber",
              "trim",
              "fps",
              "grade",
              "plain",
              "border",
              "crop",
            ].includes(mode)
          )
            g.stabilization = {
              power: 18,
              path: Array.from({ length: 242 }, (_, i) => [
                i / 24,
                0.04 * Math.sin(i / 12),
                0.03 * Math.cos(i / 15),
                0.03 * Math.sin(i / 10),
                0.01,
                1.4,
                0,
              ]),
            };
          if (mode.startsWith("real")) {
            const { analyzeMotion } = await import("/videoCompatibility.ts");
            const custom = mode === "realCustom";
            const options = custom ? {
              ...(await import("/stabilization/settings.js")).advancedDefaults,
              radius:1.25, readout:24, zoom:125, subjectLock:true, fill:false,
            } : undefined;
            const key = custom ? "customPath" : "testPath";
            window[key] ??= await analyzeMotion(
              f,
              10.01,
              undefined,
              AbortSignal.timeout(90000),
              () => {},
              custom ? 3 : undefined, options,
            );
            if (!window[key].length) throw Error("No motion samples");
            g.stabilization.path = window[key];
            g.stabilization.options = options;
          }
          const { dimensions } = await import("/videoGrade.ts");
          const { autoMbps } = await import("/exportProfiles.ts");
          let [w] = dimensions(3840, 2160, h);
          const rate = autoMbps((f.size * 8) / 10.01 / 1e6, 3840, 2160, w, h);
          if (mode === "portrait") [w, h] = [h, w];
          if (mode === "crop")
            g.crop = { ratio: 16 / 9, crop: 75, x: 35, y: 60, angle: 4 };
          if (mode === "trim") {
            g.trim = { start: 1.25, end: 6.25 };
            g.volume = 50;
          }
          if (mode === "fps") g.volume = 50;
          const release = (await import("/videoBake.ts")).warmGrade(g);
          const x = await encode(
            f,
            g,
            w,
            h,
            [w, h],
            rate,
            false,
            AbortSignal.timeout(110000),
            () => {},
            true,
            undefined,
            mode === "fps" ? 24 : undefined,
            mode === "border"
              ? { ratio: 1, thickness: 4, color: "#ffffff" }
              : undefined,
            true,
            mode !== "realLegacy",
            false,
          );
          if (
            x.stats.retries ||
            (x.stats.reason &&
              !["crop", "border"].includes(mode) &&
              mode !== "realLegacy" &&
              !(mode === "plain" && h === 2160))
          )
            throw Error(JSON.stringify(x.stats));
          if (h < 1080 && mode === "real" && !x.stats.path.includes("Resize"))
            throw Error(
              "Low-resolution stabilization skipped the resize pipeline",
            );
          if (
            ["border", "crop"].includes(mode) &&
            !x.stats.path.includes("Direct")
          )
            throw Error(JSON.stringify(x.stats));
          if (mode === "real" && h < 2160 && !x.stats.resize)
            throw Error("No resize measurements");
          release?.();
          if (mode === "amber" && !x.stats.path.includes("Fused LUT"))
            throw Error(x.stats.path);
          if (mode === "trim" && !x.stats.path.includes("Trim · Gain"))
            throw Error(x.stats.path);
          if (mode === "fps" && !x.stats.path.includes("Pipeline"))
            throw Error(x.stats.path);
          const a = document.createElement("a");
          a.href = URL.createObjectURL(x.file);
          a.download = "test.mp4";
          a.click();
          return [
            x.frames,
            x.duration,
            x.stats.path,
            x.stats.resize,
            x.stats.queue,
            x.stats.total,
            x.stats.retries,
            x.stats.reason,
            x.stats.uploadFrames,
            x.stats.decodeWait,
            x.stats.render,
            x.stats.encodeWait,
            x.file.size,
          ];
        },
        [mode, Number(height)],
      );
      console.log(height, mode, JSON.stringify(data));
      if (mode === "trim") assert(Math.abs(data[0] - 120) <= 1);
      else assert.equal(data[0], 240);
      assert(Math.abs(data[1] - (mode === "trim" ? 5 : 10.01)) < 0.05);
      const d = await download;
      if (process.argv[3])
        await d.saveAs(
          process.argv[3] +
            (process.env.H?.includes(",") ? height + "-" : "") +
            mode +
            ".mp4",
        );
      await d.delete();
    }
} finally {
  await browser.close();
}
