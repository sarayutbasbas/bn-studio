import type { SceneMap } from "./matchScene";
// cm12 identifies the compact fit. Older projects retain their three-zone shader.
const zones = 9,
  hues = 12,
  tau = Math.PI * 2;
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const linear = (x: number) =>
  x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
const gamma = (x: number) =>
  x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
type Lab = [number, number, number];
function lab(r: number, g: number, b: number): Lab {
  r = linear(r);
  g = linear(g);
  b = linear(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function linearChannels(y: number, a: number, b: number) {
  const l = (y + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (y - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (y - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return channels;
}
function gamut([y, a, b]: Lab, compress: boolean) {
  const channels = linearChannels(y, a, b);
  if (compress && channels.some((x) => x < 0 || x > 1)) {
    // Compress chroma toward the same OKLab lightness before encoding.
    let low = 0,
      high = 1;
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) / 2;
      const test = linearChannels(y, a * mid, b * mid);
      if (test.some((x) => x <= 0 || x >= 1)) high = mid;
      else low = mid;
    }
    return linearChannels(y, a * low, b * low);
  }
  return channels;
}
function rgb(p: Lab, compress = false) {
  return gamut(p, compress).map((x) => clamp(gamma(x)));
}
function samples(image: CanvasImageSource, map?: SceneMap, cleanup = false) {
  const ctx = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!;
  ctx.canvas.width = ctx.canvas.height = 160;
  ctx.drawImage(image, 0, 0, 160, 160);
  const bytes = ctx.getImageData(0, 0, 160, 160).data;
  const out: Lab[] = [];
  const groups: Lab[][] = [[], [], [], []];
  // Trim only contiguous nearly black bands. Avoid discarding dark subjects.
  const at = (x: number, y: number) => 4 * (160 * y + x);
  const black = (i: number) =>
    Math.max(bytes[i], bytes[i + 1], bytes[i + 2]) <= 10;
  function edge(vertical: boolean, reverse: boolean) {
    if (!cleanup) return 0;
    for (let d = 0; d < 48; d++) {
      let n = 0;
      const a = reverse ? 159 - d : d;
      for (let j = 0; j < 160; j++)
        if (black(vertical ? at(a, j) : at(j, a))) n++;
      if (n < 158) return d;
    }
    return 0;
  }
  const left = edge(true, false),
    right = 160 - edge(true, true),
    top = edge(false, false),
    bottom = 160 - edge(false, true);
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = at(x, y);
      if (bytes[i + 3] < 128) continue;
      const r = bytes[i],
        g = bytes[i + 1],
        b = bytes[i + 2];
      if (cleanup && x > 1 && x < 158 && y > 1 && y < 158) {
        // Thin bright/dark strokes and small corner marks with hard edges.
        const lum = (j: number) =>
          (bytes[j] + 2 * bytes[j + 1] + bytes[j + 2]) / 4;
        const v = lum(i);
        const corner = (x < 40 || x > 119) && (y < 36 || y > 123);
        const stroke = (d: number) =>
          (v - lum(i - d)) * (v - lum(i + d)) > 4900;
        if ((corner || v > 218 || v < 34) && (stroke(8) || stroke(1280)))
          continue;
      }
      const p = lab(r / 255, g / 255, b / 255);
      out.push(p);
      const label =
        map?.alpha[
          Math.floor(((y + 0.5) * map.h) / 160) * map.w +
            Math.floor(((x + 0.5) * map.w) / 160)
        ];
      if (label > 0 && label <= 3) {
        const [, a, t] = p;
        const hue = Math.atan2(t, a);
        if (
          label === 1 &&
          hue > 0.2 &&
          hue < 1.48 &&
          Math.hypot(a, t) > 0.018 &&
          Math.hypot(a, t) < 0.2 &&
          p[0] > 0.2 &&
          p[0] < 0.97
        )
          groups[3].push(p);
        else groups[label - 1].push(p);
      }
    }
  if (!out.length) throw Error("ไม่พบสีในภาพอ้างอิง");
  return { out, groups };
}
const quantiles = [0.005, 0.035, 0.12, 0.28, 0.5, 0.72, 0.88, 0.965, 0.995];
function stats(pixels: Lab[]) {
  const levels = pixels.map((p) => p[0]).sort((a, b) => a - b);
  const tone = quantiles.map((q) => levels[Math.floor(q * levels.length)]);
  const bins = Array.from({ length: zones + hues }, () => ({
    n: 0,
    a: 0,
    b: 0,
    c: 0,
  }));
  let chroma = 0,
    neutral = 0,
    tint = 0,
    warmth = 0;
  for (const [y, a, b] of pixels) {
    const c = Math.hypot(a, b);
    chroma += c;
    const w = clamp(1 - c / 0.055) * clamp(y * 8) * clamp((1 - y) * 8);
    neutral += w;
    tint += a * w;
    warmth += b * w;
    const z = clamp(y) * 8,
      h = ((Math.atan2(b, a) / tau + 1) * hues) % hues;
    for (let k = 0; k < 2; k++) {
      const i = Math.floor(z) + k,
        j = (Math.floor(h) + k) % hues;
      const wz = 1 - Math.abs(z - i),
        wh = (1 - Math.abs(h - Math.floor(h) - k)) * clamp((c - 0.015) / 0.04);
      if (i < zones) {
        const bin = bins[i];
        bin.n += wz;
        bin.a += wz * a;
        bin.b += wz * b;
      }
      const bin = bins[zones + j];
      bin.n += wh;
      bin.c += wh * c;
    }
  }
  for (const bin of bins) {
    const n = Math.max(1, bin.n);
    bin.a /= n;
    bin.b /= n;
    bin.c /= n;
    bin.n /= pixels.length;
  }
  return {
    tone,
    chroma: chroma / pixels.length,
    bins,
    white: [tint, warmth].map(
      (v) => v / Math.max(neutral, pixels.length * 0.025),
    ),
  };
}
// Nine histogram knots, two white-balance axes, nine local casts and
// twelve circular hue sectors with saturation and rotation per sector.
function transform(
  [y, a, b]: Lab,
  fit: number[],
  polar?: Float64Array,
  index = 0,
): Lab {
  let i = 0;
  while (i < 7 && y > fit[i + 1]) i++;
  const f = clamp((y - fit[i]) / (fit[i + 1] - fit[i]));
  const light = clamp(y + fit[9 + i] * (1 - f) + fit[10 + i] * f);
  const z = clamp(y) * 8,
    j = Math.min(7, Math.floor(z)),
    u = z - j;
  const h = polar
      ? polar[index + 3]
      : ((Math.atan2(b, a) / tau + 1) * hues) % hues,
    k = Math.floor(h),
    v = h - k;
  const hue = (axis: number) =>
    fit[38 + 2 * k + axis] * (1 - v) +
    fit[38 + 2 * ((k + 1) % hues) + axis] * v;
  const local = (axis: number) =>
    fit[18 + axis] +
    fit[20 + 2 * j + axis] * (1 - u) +
    fit[22 + 2 * j + axis] * u;
  const weight = polar ? polar[index + 4] : clamp(Math.hypot(a, b) / 0.045);
  const angle = hue(1) * weight,
    sat = 1 + hue(0) * weight;
  const cos = Math.cos(angle) * sat,
    sin = Math.sin(angle) * sat;
  // Near-monochrome references lack reliable hue sectors.
  const retain = 1 - fit[62];
  return [
    light,
    retain * (a * cos - b * sin + local(0)),
    retain * (b * cos + a * sin + local(1)),
  ];
}
export function matchGrade(
  source: CanvasImageSource,
  reference: CanvasImageSource,
  maps?: SceneMap[],
) {
  const input = samples(source, maps?.[0]),
    ref = samples(reference, maps?.[1], !!maps);
  const pixels = input.out,
    target = stats(ref.out);
  let current = stats(pixels);
  const fit = Array(63).fill(0);
  fit[62] =
    clamp(1 - target.chroma / 0.018) *
    clamp((current.chroma - target.chroma) / 0.012);
  // Separate duplicate quantiles in flat footage without generating steep inversions.
  for (let i = 0; i < zones; i++)
    fit[i] = Math.max(i ? fit[i - 1] + 0.012 : 0, current.tone[i]);
  for (const gain of [0.88, 0.5, 0.3]) {
    const add = (i: number, delta: number, max: number) =>
      (fit[i] = clamp(fit[i] + gain * delta, -max, max));
    const white = target.white.map((x, i) => x - current.white[i]);
    white.forEach((d, i) => add(18 + i, d, 0.05));
    for (let i = 0; i < zones; i++) {
      add(9 + i, target.tone[i] - current.tone[i], 0.32);
      if (i)
        fit[9 + i] = Math.max(
          fit[9 + i],
          fit[8 + i] - 0.92 * (fit[i] - fit[i - 1]),
        );
      const a = current.bins[i],
        b = target.bins[i];
      const confidence = clamp(Math.min(a.n, b.n) * 45);
      add(20 + i * 2, confidence * (b.a - a.a - white[0]), 0.065);
      add(21 + i * 2, confidence * (b.b - a.b - white[1]), 0.065);
    }
    for (let i = 0; i < hues; i++) {
      const sector = (s: typeof current, j: number) =>
        s.bins[zones + ((j + hues) % hues)];
      const a = sector(current, i),
        b = sector(target, i);
      const confidence = clamp(Math.min(a.n, b.n) * 75);
      const skew = (s: typeof current) => {
        const l = sector(s, i - 1).n,
          r = sector(s, i + 1).n;
        return (r - l) / (l + r + sector(s, i).n + 0.01);
      };
      add(38 + i * 2, (confidence * (b.c - a.c)) / (a.c + 0.025), 0.65);
      add(39 + i * 2, confidence * (skew(target) - skew(current)) * 0.18, 0.22);
    }
    if (gain !== 0.3)
      current = stats(
        pixels.map((p) => {
          const [r, g, b] = rgb(transform(p, fit));
          return lab(r, g, b);
        }),
      );
  }
  const global: Record<string, number> = {
    matchStrength: 100,
    anchor0: fit[0],
    cm12: 2,
  };
  fit.forEach((x, i) => (global["cm" + (13 + i)] = +x.toFixed(7)));
  if (maps) {
    Object.assign(global, matchDefaults, { cm100: 1 });
    // A compact set of colour anchors transfers semantic statistics to the LUT.
    const mean = (points: Lab[]) =>
      [0, 1, 2].map(
        (k) => points.reduce((sum, p) => sum + p[k], 0) / points.length,
      );
    input.groups.forEach((group, j) => {
      const other = ref.groups[j];
      if (group.length < 48 || other.length < 48) return;
      const center = mean(group),
        target = mean(other),
        baseline = mean(group.map((p) => transform(p, fit)));
      const strength = j === 3 ? 0.86 : 0.66;
      const delta = baseline.map(
        (v, k) =>
          strength * clamp(target[k] - v, k ? -0.085 : -0.16, k ? 0.085 : 0.16),
      );
      [...center, ...delta].forEach(
        (v, k) => (global["cm" + (76 + j * 6 + k)] = +v.toFixed(6)),
      );
    });
  }
  return global;
}
export const matchDefaults: Record<string, number> = {
  matchStrength: 100,
  matchLight: 85,
  matchColor: 100,
  cm101: 75,
  cm102: 50,
  cm103: 75,
  cm104: 65,
  cm106: 85,
  cm107: 90,
  cm108: 80,
  cm109: 100,
  cm110: 100,
  cm111: 100,
};
export const matchSize = 33;
export function matchFit(m: Record<string, number>) {
  const fit = Array.from(
    { length: m.cm100 ? 87 : 63 },
    (_, i) => m["cm" + (13 + i)] ?? 0,
  );
  for (let i = 0; i < Math.min(10, m.cm119 || 0) * 7; i++)
    fit.push(m["cm" + (120 + i)]);
  return fit;
}
// Cache only scene-independent lattice coordinates. A shared table costs
// about 1.4 MiB, allocated on first use, independent of clip or node count.
let lattice: Float64Array;
function matchGrid() {
  if (lattice) return lattice;
  const n = matchSize;
  lattice = new Float64Array(n ** 3 * 5);
  let j = 0;
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const [y, a, t] = lab(r / (n - 1), g / (n - 1), b / (n - 1));
        lattice[j++] = y;
        lattice[j++] = a;
        lattice[j++] = t;
        lattice[j++] = ((Math.atan2(t, a) / tau + 1) * hues) % hues;
        lattice[j++] = clamp(Math.hypot(a, t) / 0.045);
      }
  return lattice;
}
// Find the exact sRGB byte via half-step thresholds in linear light.
const cuts = Float64Array.from({ length: 255 }, (_, i) =>
  linear((i + 0.5) / 255),
);
const coarse = Uint8Array.from({ length: 4096 }, (_, i) =>
  Math.round(gamma(i / 4096) * 255),
);
function encode(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 255;
  const k = coarse[Math.floor(x * 4096)];
  return k < 255 && x >= cuts[k] ? k + 1 : k;
}
export function matchCube(fit: number[]) {
  const grid = matchGrid(),
    p: Lab = [0, 0, 0],
    data = new Uint8Array(matchSize ** 3 * 4);
  let offset = 0;
  for (let j = 0; j < grid.length; j += 5) {
    p[0] = grid[j];
    p[1] = grid[j + 1];
    p[2] = grid[j + 2];
    const out = transform(p, fit, grid, j);
    if (fit.length > 63) {
      let total = 0,
        l = 0,
        a = 0,
        t = 0;
      for (let k = 63; k < 87; k += 6) {
        if (!fit[k]) continue;
        const distance =
          ((p[0] - fit[k]) / 0.26) ** 2 +
          ((p[1] - fit[k + 1]) / 0.075) ** 2 +
          ((p[2] - fit[k + 2]) / 0.075) ** 2;
        const weight = Math.exp(-distance) * (k === 81 ? 2 : 1);
        total += weight;
        l += weight * fit[k + 3];
        a += weight * fit[k + 4];
        t += weight * fit[k + 5];
      }
      const scale = 1 / Math.max(1, total);
      out[0] = clamp(out[0] + l * scale);
      out[1] += a * scale;
      out[2] += t * scale;
    }
    // Weighted local targets, applied after the statistical and semantic fit.
    let mass = 0,
      dl = 0,
      da = 0,
      db = 0;
    for (let i = 87; i + 6 < fit.length; i += 7) {
      const d =
        ((p[0] - fit[i]) / 0.18) ** 2 +
        ((p[1] - fit[i + 1]) / 0.065) ** 2 +
        ((p[2] - fit[i + 2]) / 0.065) ** 2;
      const w = fit[i + 6] * Math.exp(-d);
      mass += w;
      dl += w * (fit[i + 3] - out[0]);
      da += w * (fit[i + 4] - out[1]);
      db += w * (fit[i + 5] - out[2]);
    }
    if (mass) {
      const scale = 1 / Math.max(1, mass);
      out[0] = clamp(out[0] + dl * scale);
      out[1] += da * scale;
      out[2] += db * scale;
    }
    const result = gamut(out, fit.length > 63);
    for (const x of result) data[offset++] = encode(x);
    data[offset++] = 255;
  }
  return data;
}

export type MatchPair = {
  source: Lab;
  target: Lab;
  weight: number;
  region: boolean;
  regionFit?: Record<string, number>;
};
export function regionMean(canvas: HTMLCanvasElement): Lab {
  const points = samples(canvas).out;
  return [0, 1, 2].map(
    (i) => points.reduce((s, p) => s + p[i], 0) / points.length,
  ) as Lab;
}
export function swatch(p: Lab) {
  return (
    "rgb(" +
    rgb(p, true)
      .map((v) => Math.round(v * 255))
      .join(",") +
    ")"
  );
}
// Relative similarity, not an assessment of subject or composition.
// Compare quantiles of L,a,b and chroma, plus interdecile luminance range.
export function matchScore(
  output: HTMLCanvasElement,
  ref: HTMLCanvasElement,
  maps: SceneMap[],
) {
  const a = samples(output, maps[0]),
    b = samples(ref, maps[1], true);
  const pct = (delta: number) => Math.round(100 * clamp(1 - delta));
  const distribution = (p: Lab[], k: number) => {
    const v = p
      .map((x) => (k === 3 ? Math.hypot(x[1], x[2]) : x[k]))
      .sort((a, b) => a - b);
    return Array.from(
      { length: 19 },
      (_, i) => v[Math.floor((v.length * (i + 1)) / 20)],
    );
  };
  function diff(p: Lab[], q: Lab[], k: number) {
    const x = distribution(p, k),
      y = distribution(q, k);
    return x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / 19;
  }
  const light = pct(diff(a.out, b.out, 0));
  const color = pct(
    [1, 2, 3].reduce((s, k) => s + diff(a.out, b.out, k), 0) / 0.9,
  );
  const range = (p: Lab[]) => {
    const x = distribution(p, 0);
    return x[17] - x[1];
  };
  const contrast = pct(Math.abs(range(a.out) - range(b.out)));
  const skin =
    a.groups[3].length >= 48 && b.groups[3].length >= 48
      ? pct(
          Math.hypot(
            ...[0, 1, 2].map((k) => diff(a.groups[3], b.groups[3], k)),
          ) / 0.5,
        )
      : null;
  const parts = [light, color, contrast, ...(skin == null ? [] : [skin])];
  return {
    light,
    color,
    contrast,
    skin,
    overall: Math.round(parts.reduce((s, x) => s + x, 0) / parts.length),
  };
}
