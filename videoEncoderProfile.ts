import {
  Output,
  NullTarget,
  Mp4OutputFormat,
  VideoSampleSource,
  VideoSample,
} from "mediabunny";
export const appleMobile =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export async function chooseEncoder(
  codec: "avc" | "hevc",
  config: {
    width: number;
    height: number;
    bitrate: number;
    frameRate?: number;
  },
  signal: AbortSignal,
  probe = true,
) {
  const key = [
    navigator.userAgent,
    codec,
    config.width,
    config.height,
    config.frameRate,
    // Reuse the preference across similar source bitrates. Capability
    // detection still checks the exact bitrate on each new configuration.
    Math.ceil(config.bitrate / 5000000),
  ].join("/");
  const storage = "studio.encoder.2";
  let cache: { key: string; date: number; hardware: boolean; label: string }[] =
    [];
  try {
    const entries = JSON.parse(localStorage.getItem(storage) || "[]");
    cache = entries.filter((x) => x && Date.now() - x.date < 604800000);
    const found = cache.find((x) => x.key === key);
    if (found) return { ...found, label: found.label + " · cache" };
  } catch {}
  if (!probe) return { hardware: true, label: "คลิปสั้น · ข้ามการทดสอบ" };
  const c = document.createElement("canvas");
  c.width = config.width;
  c.height = config.height;
  try {
    const ctx = c.getContext("2d", { alpha: false });
    if (!ctx) return { hardware: true, label: "ไม่ได้วัด" };
    async function test(hardwareAcceleration: HardwareAcceleration) {
      signal.throwIfAborted();
      const output = new Output({
        format: new Mp4OutputFormat(),
        target: new NullTarget(),
      });
      const source = new VideoSampleSource({
        codec,
        bitrate: config.bitrate,
        hardwareAcceleration,
      });
      output.addVideoTrack(source);
      const start = performance.now();
      let timer: number;
      const cancel = () => void output.cancel().catch(() => {});
      signal.addEventListener("abort", cancel);
      try {
        await Promise.race([
          (async () => {
            await output.start();
            const fps = config.frameRate || 30;
            for (let i = 0; i < 5; i++) {
              signal.throwIfAborted();
              ctx!.fillStyle = "hsl(" + i * 32 + " 50% 50%)";
              ctx!.fillRect((i * c.width) / 6, 0, c.width / 3, c.height);
              const sample = new VideoSample(c, {
                timestamp: i / fps,
                duration: 1 / fps,
              });
              try {
                await source.add(sample);
              } finally {
                sample.close();
              }
            }
            source.close();
            await output.finalize();
          })(),
          new Promise((_, reject) => {
            timer = window.setTimeout(
              () => reject(Error("probe timeout")),
              1800,
            );
          }),
        ]);
        return Math.round(performance.now() - start);
      } catch {
        cancel();
        signal.throwIfAborted();
        return Infinity;
      } finally {
        clearTimeout(timer!);
        signal.removeEventListener("abort", cancel);
      }
    }
    const hw = await test("prefer-hardware"),
      auto = await test("no-preference");
    const record = {
      key,
      date: Date.now(),
      hardware: !(auto < hw * 0.9),
      label:
        "HW / Auto " +
        [hw, auto].map((n) => (isFinite(n) ? n : "–")).join(" / ") +
        " ms",
    };
    if (isFinite(hw) && isFinite(auto))
      try {
        localStorage.setItem(
          storage,
          JSON.stringify([...cache.slice(-7), record]),
        );
      } catch {}
    return record;
  } finally {
    c.width = c.height = 1;
  }
}
