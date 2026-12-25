import { captureMatch, matchScenes } from "./matchScene";
import { matchGrade, matchScore, type MatchPair } from "./colorMatch";
import { gradeEdited, pipeline, videoURL, type Grade } from "./videoGrade";
import { nodes, selectNode, MAX_NODES } from "./gradeStack";

function describe(canvas: HTMLCanvasElement, time: number) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 48;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, 64, 48);
  const data = ctx.getImageData(0, 0, 64, 48).data;
  const hist = new Float32Array(48);
  let quality = 0,
    last = 0;
  for (let i = 0; i < data.length; i += 4) {
    const y = (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
    for (let j = 0; j < 3; j++) {
      const x = (data[i + j] * 15) / 255,
        b = Math.floor(x) + 16 * j;
      hist[b] += 1 - (x % 1);
      if (x % 1) hist[b + 1] += x % 1;
    }
    quality +=
      (y < 10 || y > 245 ? -2 : 1) -
      Math.abs(y - 128) / 256 +
      (i % 256 ? Math.min(30, Math.abs(y - last)) / 24 : 0);
    last = y;
  }
  return { canvas, time, hist, quality: quality / 3072 };
}
type Sample = ReturnType<typeof describe>;
function distance(a: Sample, b: Sample) {
  return (
    a.hist.reduce((s, v, i) => s + Math.abs(v - b.hist[i]), 0) / (2 * 3 * 3072)
  );
}
function summarize(samples: Sample[]) {
  const score = (a: Sample) =>
    a.quality -
    (2 * samples.reduce((s, b) => s + distance(a, b), 0)) / samples.length;
  const best = samples.reduce((a, b) => (score(a) >= score(b) ? a : b));
  const grid = document.createElement("canvas");
  grid.width = grid.height = 480;
  const n = Math.ceil(Math.sqrt(samples.length)),
    size = 480 / n;
  for (let i = 0; i < n * n; i++)
    grid
      .getContext("2d")!
      .drawImage(
        (samples[i] ?? best).canvas,
        (i % n) * size,
        Math.floor(i / n) * size,
        size,
        size,
      );
  return { best: best.canvas, grid, count: samples.length };
}
export type Reference = ReturnType<typeof summarize>;
export function still(canvas: HTMLCanvasElement) {
  return { best: canvas, grid: canvas, count: 1 };
}
export async function analyzeVideo(
  input: File | string,
  signal: AbortSignal,
  g?: Grade,
  split = false,
) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = typeof input === "string" ? input : videoURL(input);
  let pipe: ReturnType<typeof pipeline>;
  const surface = document.createElement("canvas");
  function wait(event: string) {
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        video.removeEventListener(event, ok);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      };
      const ok = () => {
          finish();
          resolve();
        },
        fail = () => {
          finish();
          reject(Error("decode"));
        };
      const timer = setTimeout(fail, 12000);
      video.addEventListener(event, ok);
      video.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
    });
  }
  try {
    const ready = wait("loadeddata");
    video.src = url;
    await ready;
    const ranges = g?.trim?.ranges?.length
      ? g.trim.ranges
      : [{ from: g?.trim?.start ?? 0, to: g?.trim?.end ?? video.duration }];
    const length = ranges.reduce((s, r) => s + r.to - r.from, 0);
    if (!Number.isFinite(length) || length <= 0) throw Error();
    const count = Math.max(5, Math.min(12, Math.ceil(length / 2)));
    if (g && gradeEdited(g))
      pipe = pipeline(surface, video.videoWidth, video.videoHeight);
    async function read(t: number) {
      signal.throwIfAborted();
      const done = wait("seeked");
      video.currentTime = t;
      await done;
      pipe?.render(g, t, true, video, 480);
      return describe(captureMatch(pipe ? surface : video), t);
    }
    const groups: { start: number; frames: Sample[] }[] = [
      { start: 0, frames: [] },
    ];
    let prev: Sample,
      range = -1;
    for (let i = 0; i < count; i++) {
      let t = (length * (i + 0.5)) / count,
        j = 0;
      while (j < ranges.length - 1 && t >= ranges[j].to - ranges[j].from) {
        t -= ranges[j].to - ranges[j].from;
        j++;
      }
      const sample = await read(ranges[j].from + t);
      if (split && prev && (j !== range || distance(prev, sample) > 0.48)) {
        let lo = prev.time,
          hi = sample.time;
        if (j !== range) hi = ranges[j].from;
        else
          for (let k = 0; k < 6 && hi - lo > 0.025; k++) {
            const mid = await read((lo + hi) / 2);
            if (distance(mid, prev) < distance(mid, sample)) lo = mid.time;
            else hi = mid.time;
          }
        groups.push({ start: hi, frames: [] });
      }
      groups[groups.length - 1].frames.push(sample);
      prev = sample;
      range = j;
    }
    return groups.map(({ start, frames }) => ({ start, ...summarize(frames) }));
  } finally {
    pipe?.dispose();
    video.removeAttribute("src");
    video.load();
    if (typeof input !== "string") URL.revokeObjectURL(url);
  }
}
export async function fitVideo(
  file: File,
  g: Grade,
  target: Reference,
  mode: number,
  signal: AbortSignal,
  pairs: MatchPair[] = [],
  evaluate = false,
) {
  const list = nodes(g);
  if (list.length >= MAX_NODES) throw Error("full");
  const scenes = await analyzeVideo(file, signal, g, true);
  const maps = await matchScenes(
    [target.best, ...scenes.map((s) => s.best)],
    signal,
  ).catch(() => []);
  signal.throwIfAborted();
  const fits = scenes.map((s, i) => {
    const fit = matchGrade(
      s.best,
      target.best,
      maps.length ? [maps[i + 1], maps[0]] : [],
    );
    // Pool tonal and hue statistics, retaining semantic anchors from the representative image.
    if (s.count > 1 || target.count > 1) {
      const pooled = matchGrade(s.grid, target.grid, []);
      for (let k = 13; k <= 75; k++)
        fit["cm" + k] = 0.35 * fit["cm" + k] + 0.65 * pooled["cm" + k];
      fit.anchor0 = fit.cm13;
    }
    // Keep global context while giving selected regions up to half of
    // the tonal and chromatic fit. A zero-weight selection has no effect.
    const regions = pairs.filter((p) => p.regionFit && p.weight);
    const sum = regions.reduce((s, p) => s + p.weight, 0);
    if (sum) {
      for (let k = 13; k <= 75; k++) {
        const key = "cm" + k;
        const value =
          regions.reduce((s, p) => s + p.regionFit[key] * p.weight, 0) / sum;
        fit[key] += (value - fit[key]) * Math.min(0.5, sum / 200);
      }
      fit.anchor0 = fit.cm13;
    }
    return fit;
  });
  const global = fits[0];
  global.cm105 = mode;
  global.cm119 = pairs.length;
  pairs.forEach(({ source, target, weight }, i) =>
    [...source, ...target, weight / 100].forEach(
      (v, j) => (global["cm" + (120 + 7 * i + j)] = v),
    ),
  );
  // Numeric node settings survive history, recovery and structured cloning.
  global.cm200 = fits.length - 1;
  for (let i = 1; i < fits.length; i++) {
    const offset = 201 + (i - 1) * 100;
    global["cm" + offset] = scenes[i].start;
    for (let k = 13; k <= 99; k++)
      global["cm" + (offset + k - 12)] = fits[i]["cm" + k] ?? 0;
  }
  if (
    list.length === 1 &&
    !list[0].curves &&
    !Object.keys(list[0].global).length
  )
    list.pop();

  let score: ReturnType<typeof matchScore>;
  if (evaluate) {
    const source = scenes[0].best,
      output = document.createElement("canvas");
    const pipe = pipeline(output, source.width, source.height);
    try {
      pipe.render({ global }, 0, true, source);
      score = matchScore(
        output,
        target.best,
        maps.length ? [maps[1], maps[0]] : [],
      );
    } catch {
      /* A score is optional on devices without an additional WebGL context. */
    } finally {
      pipe.dispose();
    }
  }
  const thumb = document.createElement("canvas");
  const ratio = Math.min(
    1,
    128 / Math.max(target.best.width, target.best.height),
  );
  thumb.width = Math.max(1, Math.round(target.best.width * ratio));
  thumb.height = Math.max(1, Math.round(target.best.height * ratio));
  thumb
    .getContext("2d")
    .drawImage(target.best, 0, 0, thumb.width, thumb.height);
  list.push({
    name: "Color Match",
    global,
    matchReport: { reference: thumb.toDataURL("image/jpeg", 0.78), score },
  });
  return {
    grade: selectNode(g, list, list.length - 1),
    count: scenes.length,
    score,
  };
}
