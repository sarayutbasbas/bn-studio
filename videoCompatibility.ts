import { defaults as motionDefaults } from "./stabilization/settings.js";
import { sourceRate } from "./stabilization/sourceRate.js";
import { pathFor } from "./stabilization/motion.js";
import { Input, BlobSource, ALL_FORMATS } from "mediabunny";
import { videoURL } from "./videoGrade";

// Same local remux, then AVC/AAC recovery as StabilizingBN.
export function compatible(
  file: File,
  encode: boolean,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  return new Promise<File>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(
      new URL("./stabilization/compatible.js", import.meta.url),
      { type: "module" },
    );
    function dispose() {
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function cancel() {
      dispose();
      reject(signal.reason);
    }
    function failed() {
      dispose();
      reject(Error("แปลงคลิปไม่ได้"));
    }
    signal.addEventListener("abort", cancel);
    worker.onerror = failed;
    worker.onmessage = ({ data }) => {
      if (data.percent != null) return progress(data.percent);
      if (!data.bytes) return failed();
      dispose();
      resolve(
        new File([data.bytes], file.name.replace(/\.[^.]+$/, "") + ".mp4", {
          type: "video/mp4",
          lastModified: file.lastModified,
        }),
      );
    };
    worker.postMessage({ file, encode });
  });
}

async function measure(
  file: File,
  duration: number,
  ranges,
  native: boolean,
  signal: AbortSignal,
  report: (n: number) => void,
  profile: number,
  options: import("./MotionSettings").MotionOptions,
) {
  signal.throwIfAborted();
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  let start: number, aspect: number;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("ไม่พบแทร็กวิดีโอ");
    const [info, packetStart, width, height] = await Promise.all([
      sourceRate(track),
      track.getFirstTimestamp(),
      track.getDisplayWidth(),
      track.getDisplayHeight(),
    ]);
    start = info?.first ?? packetStart;
    aspect = width / height;
  } finally {
    input.dispose();
  }
  const raw: number[][] = [];
  const path: number[][] = [];
  const work = ranges?.reduce((n, r) => n + r.to - r.from, 0) ?? duration;
  return new Promise<number[][]>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = !native
      ? new Worker(new URL("./stabilization/analyze.js", import.meta.url), {
          type: "module",
        })
      : new Worker(new URL("./videoMotion.worker.ts", import.meta.url), {
          type: "module",
        });
    let v: HTMLVideoElement, ctx: CanvasRenderingContext2D, timer: number;
    function dispose() {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
      if (v) {
        v.onseeked = v.onloadedmetadata = v.onerror = null;
        URL.revokeObjectURL(v.src);
        v.removeAttribute("src");
        v.load();
      }
    }
    function cancel() {
      dispose();
      reject(signal.reason);
    }
    function failed() {
      dispose();
      reject(Error("อ่านเฟรมไม่ได้"));
    }
    function watchdog() {
      clearTimeout(timer);
      timer = window.setTimeout(failed, 30000);
    }
    signal.addEventListener("abort", cancel);
    watchdog();
    worker.onerror = failed;
    worker.onmessage = ({ data }) => {
      watchdog();
      if (data.fresh || data.scrub || data.thumb) return;
      if (data.batch) {
        // Match StabilizingBN's progressive rebuild windows, including the final batch.
        for (const row of data.batch) raw.push(row);
        if (
          data.done ||
          (profile !== 4 && (raw.length <= 16 || raw.length % 32 === 0))
        )
          pathFor(
            raw,
            { ...motionDefaults, ...options, profile, power: 100 },
            aspect,
            path,
          );
        if (!data.done) {
          const completed =
            ranges?.reduce(
              (n, r) => n + Math.max(0, Math.min(data.t, r.to) - r.from),
              0,
            ) ?? data.t;
          report(Math.min(99, Math.floor((completed * 100) / work)));
          return;
        }
        dispose();
        if (path.length) resolve(path);
        else reject(Error("ไม่มีเฟรมวิดีโอ"));
        return;
      }
      if (data.request != null) {
        if (!v) {
          v = document.createElement("video");
          v.playsInline = true;
          v.muted = true;
          v.preload = "auto";
          const c = document.createElement("canvas");
          c.width = data.w;
          c.height = data.h;
          ctx = c.getContext("2d", { willReadFrequently: true });
          v.onerror = failed;
          v.onseeked = () => {
            try {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const image = ctx.getImageData(0, 0, c.width, c.height);
              worker.postMessage({ image }, [image.data.buffer]);
            } catch {
              failed();
            }
          };
          v.onloadedmetadata = () => {
            v.currentTime = data.request;
          };
          v.src = videoURL(file);
          v.load();
        } else v.currentTime = data.request;
        return;
      }
      if (data.progress != null) return report(data.progress);
      dispose();
      if (data.path) resolve(data.path);
      else reject(Error(data.error));
    };
    worker.postMessage({ file, duration, native, ranges, start, profile, options });
  });
}

export async function analyzeMotion(
  file: File,
  duration: number,
  ranges,
  signal: AbortSignal,
  report: (n: number) => void,
  profile = motionDefaults.profile,
  options: import("./MotionSettings").MotionOptions = motionDefaults,
) {
  for (const native of [false, true]) {
    try {
      return await measure(
        file,
        duration,
        ranges,
        native,
        signal,
        report,
        profile,
        options,
      );
    } catch (e) {
      signal.throwIfAborted();
    }
  }
  for (const encode of [false, true]) {
    try {
      const fixed = await compatible(file, encode, signal, (n) =>
        report(Math.floor(n / 2)),
      );
      const progress = (n: number) => report(50 + Math.floor(n / 2));
      try {
        return await measure(
          fixed,
          duration,
          ranges,
          false,
          signal,
          progress,
          profile,
          options,
        );
      } catch {
        signal.throwIfAborted();
        return await measure(
          fixed,
          duration,
          ranges,
          true,
          signal,
          progress,
          profile,
          options,
        );
      }
    } catch {
      signal.throwIfAborted();
    }
  }
  throw Error("อ่านเฟรมเพื่อกันสั่นไม่ได้ กรุณาตรวจสอบไฟล์วิดีโอ");
}
