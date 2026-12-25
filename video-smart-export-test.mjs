// Supply a short AVC MP4 with audio. Run against the Vite dev server.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const source = process.argv[2];
const packets = (file) =>
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-map",
    "0:v:0",
    "-c",
    "copy",
    "-f",
    "h264",
    "-",
  ]);
const original = packets(source);
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
const dir = mkdtempSync(join(tmpdir(), "smart-export-"));
try {
  const p = await browser.newPage();
  await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  await p.evaluate(() => {
    const i = document.createElement("input");
    i.type = "file";
    i.id = "fixture";
    document.body.append(i);
  });
  await p.locator("#fixture").setInputFiles(source);
  for (const mode of ["audio", "grade", "mute"]) {
    const data = await p.evaluate(async (mode) => {
      const { encode } = await import("/videoExport.ts");
      const file = document.querySelector("#fixture").files[0];
      const v = document.createElement("video");
      v.muted = true;
      await new Promise((resolve, reject) => {
        v.onloadedmetadata = resolve;
        v.onerror = reject;
        v.src = URL.createObjectURL(file);
      });
      const { videoWidth: w, videoHeight: h } = v;
      URL.revokeObjectURL(v.src);
      const grade =
        mode === "grade"
          ? { global: { temp: 30 } }
          : mode === "mute"
            ? { global: {}, muted: true }
            : { global: {}, volume: 30, fadeIn: 0.3 };
      const r = await encode(
        file,
        grade,
        w,
        h,
        [w, h],
        5,
        false,
        new AbortController().signal,
        () => {},
        true,
        undefined,
        undefined,
        undefined,
        true,
      );
      return [...new Uint8Array(await r.file.arrayBuffer())];
    }, mode);
    const path = join(dir, mode + ".mp4");
    writeFileSync(path, Buffer.from(data));
    assert.equal(original.equals(packets(path)), mode !== "grade");
    const audio =
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "a",
        "-show_entries",
        "stream=codec_name",
        "-of",
        "csv=p=0",
        path,
      ]).length > 0;
    assert.equal(audio, mode !== "mute");
    console.log(mode, "OK");
  }
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
