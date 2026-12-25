// Supply a local HEVC MOV or MP4. Includes open GOP streams with leading B frames.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const source = process.argv[2];
const packets = (path) =>
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      path,
      "-map",
      "0:v:0",
      "-c",
      "copy",
      "-bsf:v",
      "hevc_mp4toannexb",
      "-f",
      "streamhash",
      "-",
    ],
    { encoding: "utf8" },
  );
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  await page.evaluate(() => {
    const input = document.createElement("input");
    input.id = "fixture";
    input.type = "file";
    document.body.append(input);
  });
  await page.locator("#fixture").setInputFiles(source);
  const download = page.waitForEvent("download");
  const result = await page.evaluate(async () => {
    const { videoThumb } = await import("/videoGrade.ts");
    const { encode } = await import("/videoExport.ts");
    const file = document.querySelector("#fixture").files[0];
    const { width: w, height: h } = await videoThumb(file, 320, true);
    const out = await encode(
      file,
      { global: {} },
      w,
      h,
      [w, h],
      20,
      false,
      new AbortController().signal,
      () => {},
      true,
      undefined,
      undefined,
      undefined,
      true,
      true,
      true,
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(out.file);
    link.download = out.file.name;
    link.click();
    return { frames: out.frames, duration: out.duration, stats: out.stats };
  });
  const path = await (await download).path();
  assert.equal(result.stats.path, "Smart HEVC");
  assert.equal(packets(path), packets(source));
  const count = Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-count_packets",
      "-show_entries",
      "stream=nb_read_packets",
      "-of",
      "csv=p=0",
      source,
    ]),
  );
  assert.equal(result.frames, count);
  console.log(result);
} finally {
  await browser.close();
}
