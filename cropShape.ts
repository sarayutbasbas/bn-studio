import { bounds } from "./geometry";
export const shapeDefaults = {
  tiltV: 0,
  tiltH: 0,
  projection: 0,
  stretch: 0,
  scaleDelta: 0,
  shiftX: 0,
  shiftY: 0,
};

// Estimate the dominant near-axis edges and how their slopes vary across the image.
export function alignPhoto(photo: ImageBitmap, a, mode: string) {
  // Measure the uncorrected crop so repeated taps don't undo the last correction.
  const frame = bounds({ ...a, angle: 0 }, photo);
  const tmp = document.createElement("canvas");
  const k = 480 / Math.max(frame.w, frame.h);
  const w = (tmp.width = Math.max(1, Math.round(frame.w * k)));
  const h = (tmp.height = Math.max(1, Math.round(frame.h * k)));
  const ctx = tmp.getContext("2d")!;
  ctx.setTransform(
    new DOMMatrix().scale(w / frame.w, h / frame.h).multiply(frame.matrix),
  );
  ctx.drawImage(photo, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = Float32Array.from(
    { length: w * h },
    (_, i) => data[4 * i] * 0.3 + data[4 * i + 1] * 0.6 + data[4 * i + 2] * 0.1,
  );
  const bins = Array.from({ length: 4 }, () => new Float64Array(61));
  for (let i = w + 1; i < gray.length - w - 1; i++) {
    const x = i % w;
    if (!x || x === w - 1) continue;
    const dx = gray[i + 1] - gray[i - 1],
      dy = gray[i + w] - gray[i - w];
    const vertical = Math.abs(dx) > Math.abs(dy);
    const strength = Math.max(Math.abs(dx), Math.abs(dy));
    if (strength < 28) continue;
    const angle = Math.round(
      (Math.atan(vertical ? -dy / dx : dx / dy) * 360) / Math.PI,
    );
    if (Math.abs(angle) > 30) continue;
    bins[vertical ? +(x > w / 2) : 2 + +(i > (w * h) / 2)][30 + angle] +=
      strength;
  }
  const [l, r, t, b] = bins.map((bin) => {
    let peak = 0,
      result = 0;
    bin.forEach((v, i) => {
      const score = v + (bin[i - 1] || 0) * 0.7 + (bin[i + 1] || 0) * 0.7;
      if (score > peak) {
        peak = score;
        result = (i - 30) / 2;
      }
    });
    return result;
  });
  const clamp = (n: number) => Math.max(-100, Math.min(100, Math.round(n)));
  const angle =
    mode === "ระดับ"
      ? (t + b) / 2
      : mode === "แนวตั้ง"
        ? (l + r) / 2
        : (l + r + t + b) / 4;
  const full = mode === "เต็ม";
  return {
    angle: Math.max(-45, Math.min(45, Math.round((0 - angle) * 10) / 10)),
    tiltV: mode === "ระดับ" ? 0 : clamp((((l - r) * h) / w) * (full ? 7 : 5)),
    tiltH:
      mode === "ระดับ" || mode === "แนวตั้ง"
        ? 0
        : clamp((((b - t) * w) / h) * (full ? 7 : 5)),
  };
}
