export const neutral = { zoom: 100, x: 0, y: 0, exposure: 0, temp: 0, sat: 0 };
export type VideoKey = typeof neutral & { time: number };
// Times refer to the original media, including after a non-contiguous trim.
export function atTime(keys: VideoKey[], time: number): VideoKey {
  const right = keys.findIndex((k) => k.time >= time);
  if (!keys.length) return { ...neutral, time };
  if (right < 0) return keys[keys.length - 1];
  if (!right) return keys[0];
  const a = keys[right - 1],
    b = keys[right],
    t = (time - a.time) / (b.time - a.time);
  const result = { ...a, time };
  for (const key of Object.keys(neutral) as (keyof typeof neutral)[])
    result[key] = a[key] + (b[key] - a[key]) * t;
  return result;
}
