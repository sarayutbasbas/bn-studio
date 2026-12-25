import { VideoSample } from "mediabunny";

// Time the actual render and VideoFrame capture, without submitting test
// frames to the muxer. Keep one route for the clip to avoid color flicker.
export function chooseResize(
  key: string,
  frame: VideoSample,
  canvas: () => HTMLCanvasElement,
  gpu: () => HTMLCanvasElement,
  trials: { canvas: number[]; gpu: number[] },
  shortEdge: number,
) {
  if (suggestions.has(key)) {
    const preferred = suggestions.get(key)!;
    suggestions.delete(key);
    return { gpu: preferred, detail: "ผลวัด 3 เฟรมก่อนหน้า" };
  }
  const best = trials.canvas.length
    ? undefined
    : history()
        .filter((x) => x.key === key)
        .sort((a, b) => a.ms - b.ms)[0];
  if (best)
    return {
      gpu: best.gpu,
      detail: "cache · " + best.ms.toFixed(1) + " ms/frame",
    };
  const measure = (draw: () => HTMLCanvasElement) => {
    const start = performance.now();
    const snapshot = new VideoSample(draw(), {
      timestamp: frame.timestamp,
      duration: frame.duration,
    });
    snapshot.close();
    return performance.now() - start;
  };
  const median = (values: number[]) => values.slice().sort((a, b) => a - b)[1];
  // Reserve 25% for decode, encoding and muxing. Only skip the second
  // route when the measured render time already fits the clip cadence.
  const secondsPerTen =
    shortEdge <= 480 ? 4 : shortEdge <= 720 ? 5 : shortEdge <= 1080 ? 7 : 12;
  const budget = Math.min(
    25,
    Math.max(4, frame.duration * 1000) * secondsPerTen * 0.075,
  );
  if (!trials.canvas.length) measure(canvas);
  trials.canvas.push(measure(canvas));
  try {
    if (trials.gpu.length || trials.canvas.some((ms) => ms >= budget)) {
      if (!trials.gpu.length) measure(gpu);
      trials.gpu.push(measure(gpu));
    }
    if (trials.canvas.length < 3) return null;
    const a = median(trials.canvas);
    if (a < budget || trials.gpu.length < 2)
      return { gpu: false, detail: "Canvas ×3 ≈ " + a.toFixed(1) + " ms" };
    const b =
      trials.gpu.length === 3 ? median(trials.gpu) : Math.max(...trials.gpu);
    return {
      gpu: b < a * 0.85,
      detail:
        "Canvas / GPU ×3 ≈ " + a.toFixed(1) + " / " + b.toFixed(1) + " ms",
    };
  } catch {
    return { gpu: false, detail: "GPU ไม่รองรับการย่อเฟรม" };
  }
}

// Only retain timing data from verified exports. A regression invalidates
// the preferred route so the next export can probe both again.
const pending = new WeakMap<object, { key: string; gpu: boolean }>();
const storageKey = "studio.resize.37";
const suggestions = new Map<string, boolean>();
const recommendations = new WeakMap<object, { key: string; gpu: boolean }>();
export function recommendResize(stats: object, key: string, gpu: boolean) {
  recommendations.set(stats, { key, gpu });
}
type Entry = { key: string; gpu: boolean; ms: number; date: number };
function history(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "[]").filter(
      (x: Entry) =>
        x &&
        Number.isFinite(x.ms) &&
        typeof x.gpu === "boolean" &&
        x.ms > 0 &&
        Date.now() - x.date < 604800000,
    );
  } catch {
    return [];
  }
}
export function trackResize(stats: object, key: string, gpu: boolean) {
  pending.set(stats, { key, gpu });
}
// Keep one sampling method throughout a clip. Re-probe on the next
// job if throughput drops across two consecutive 24-frame windows.
export function resizeMonitor(stats: { resize: string }) {
  let count = 0,
    start = 0,
    baseline = 0,
    slow = 0;
  return () => {
    if (!count++) start = performance.now();
    if (count !== 25) return;
    const now = performance.now(),
      elapsed = now - start;
    count = 1;
    start = now;
    if (!baseline) baseline = elapsed;
    slow = elapsed > baseline * 1.4 ? slow + 1 : 0;
    if (slow === 2) {
      unstable.add(stats);
      stats.resize += " · วัดใหม่รอบหน้า";
    }
  };
}
const unstable = new WeakSet<object>();
export function finishResize(
  stats: {
    total: number;

    reason: string;
    retries: number;
  },
  frames: number,
) {
  const next = recommendations.get(stats);
  if (next && !stats.retries && frames >= 24) {
    if (suggestions.size >= 12) suggestions.clear();
    suggestions.set(next.key, next.gpu);
  }
  const route = pending.get(stats);
  if (!route) return;

  if (stats.retries || frames < 24) return;
  const list = history(),
    other = list.filter((x) => x.key !== route.key);
  const ms = stats.total / frames;
  const prior = list.find((x) => x.key === route.key && x.gpu === route.gpu);
  if (
    !unstable.has(stats) &&
    ms > 0 &&
    !stats.reason.includes("→") &&
    (!prior || ms < prior.ms * 1.55)
  ) {
    other.unshift({
      ...route,
      ms: prior?.ms ? prior.ms * 0.65 + ms * 0.35 : ms,
      date: Date.now(),
    });
    other.push(
      ...list.filter((x) => x.key === route.key && x.gpu !== route.gpu),
    );
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(other.slice(0, 40)));
  } catch {}
}
