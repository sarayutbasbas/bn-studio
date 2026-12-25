import type { Grade } from "./videoGrade";
export type Timing = Pick<Grade, "speed" | "fadeIn" | "fadeOut">;
// Ramp speed is linear in retained source time. Integrate dt/rate so
// frames and PCM share a clock even across non-contiguous cuts.
export function timing(g: Timing, length: number) {
  const [a, b, c] = g.speed ?? [1, 1, 1],
    half = Math.max(length / 2, 1e-6);
  const integral = (x: number, y: number, t: number) =>
    x === y ? t / x : (half * Math.log1p(((y - x) * t) / half / x)) / (y - x);
  const first = integral(a, b, half);
  const output = (t: number) =>
    t <= 0
      ? t / a
      : t <= half
        ? integral(a, b, t)
        : first +
          integral(b, c, Math.min(t, length) - half) +
          Math.max(0, t - length) / c;
  const duration = output(length);
  const rate = (t: number) =>
    t < half
      ? a + (b - a) * Math.max(0, t / half)
      : b + (c - b) * Math.min(1, t / half - 1);
  const envelope = (t: number) =>
    Math.max(
      0,
      Math.min(
        1,
        g.fadeIn ? t / g.fadeIn : 1,
        g.fadeOut ? (duration - t) / g.fadeOut : 1,
      ),
    );
  return { output, duration, rate, envelope };
}
export function retimeAudio(
  clock: ReturnType<typeof timing>,
  data: Float32Array,
  channels: number,
  hz: number,
  t: number,
  gain: number,
) {
  const frames = data.length / channels;
  const start = Math.round(clock.output(t) * hz),
    end = Math.round(clock.output(t + frames / hz) * hz);
  const count = Math.max(0, end - start);
  const result = new Float32Array(count * channels);
  for (let i = 0; i < count; i++) {
    const pos = (i * frames) / count,
      lo = Math.floor(pos),
      hi = Math.min(frames - 1, lo + 1),
      mix = pos - lo;
    const scale = gain * clock.envelope((start + i) / hz);
    for (let ch = 0; ch < channels; ch++)
      result[i * channels + ch] =
        scale *
        ((1 - mix) * data[lo * channels + ch] + mix * data[hi * channels + ch]);
  }
  return { data: result, timestamp: start / hz };
}
