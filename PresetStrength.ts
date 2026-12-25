import { curve, defaults } from "./engine";

// Always interpolate from the two original recipes, never the last slider tick.
export function blendPreset(base, target, amount: number) {
  if (amount <= 0) return base;
  if (amount === 100) return target;
  const t = amount / 100;
  const mix = (a: number, b: number) =>
    Math.round((a + (b - a) * t) * 10000) / 10000;
  const result: any = {};
  for (const key of new Set([...Object.keys(base), ...Object.keys(target)])) {
    const from = base[key] ?? defaults[key] ?? 0;
    const to = target[key] ?? defaults[key] ?? 0;
    if (key === "curves") {
      result.curves = from.map((channel, i) => {
        const xs = new Set<number>([...channel, ...to[i]].map((p) => p[0]));
        return [...xs]
          .sort((a, b) => a - b)
          .map((x) => [
            x,
            Math.max(0, Math.min(255, mix(curve(channel, x), curve(to[i], x)))),
          ]);
      });
    } else if (key === "lut" || key === "intensity") continue;
    else if (
      key.startsWith("surfaceFlip") ||
      key === "surfaceId" ||
      key === "glowStyle" ||
      key === "lensShape" ||
      key === "blurFilter"
    ) {
      result[key] = t < 0.5 ? from : to;
    } else if (typeof from === "number" && typeof to === "number")
      result[key] = mix(from, to);
    else result[key] = t < 0.5 ? from : to;
  }
  // Hue is circular. A neutral wheel should fade saturation without rotating.
  for (let i = 0; i < 12; i += 3) {
    const h = "grade" + i,
      s = "grade" + (i + 1);
    if (!(h in result)) continue;
    const a = base[h] || 0,
      b = target[h] || 0;
    result[h] = !base[s]
      ? b
      : !target[s]
        ? a
        : (a + (((b - a + 540) % 360) - 180) * t + 360) % 360;
  }
  if (base.lut || target.lut) {
    const both = base.lut && target.lut && base.lut !== target.lut;
    result.lut = both && t < 0.5 ? base.lut : target.lut || base.lut;
    const a = base.lut ? (base.intensity ?? 100) : 0,
      b = target.lut ? (target.intensity ?? 100) : 0;
    result.intensity = Math.max(
      0,
      Math.min(
        100,
        both ? (t < 0.5 ? a * (1 - 2 * t) : b * (2 * t - 1)) : mix(a, b),
      ),
    );
  }
  return result;
}
