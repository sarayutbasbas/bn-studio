import { bitsOf, shape, Person } from "./PeopleMasks";
import { refineEdges } from "./MaskEdges";

export type Point = { x: number; y: number };
export type BrushMode = "detect" | "add" | "erase";

export async function loadBrush() {
  const { FilesetResolver, InteractiveSegmenter } =
    await import("@mediapipe/tasks-vision");
  return InteractiveSegmenter.createFromOptions(
    await FilesetResolver.forVisionTasks("/vision"),
    {
      baseOptions: { modelAssetPath: "/magic_touch.tflite" },
      outputConfidenceMasks: true,
    },
  );
}

// Keep only connected regions that intersect the stroke. A crop gives small
// bystanders enough resolution even when they are close to the main portrait.
export function segmentStroke(
  model: Awaited<ReturnType<typeof loadBrush>>,
  photo: HTMLCanvasElement,
  path: Point[],
  stroke: Uint8Array,
  w: number,
  h: number,
) {
  let x0 = w,
    x1 = 0,
    y0 = h,
    y1 = 0;
  for (const { x, y } of path) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const side = Math.ceil(Math.max(144, 2.1 * Math.max(x1 - x0, y1 - y0)));
  const width = Math.min(w, side),
    height = Math.min(h, side);
  const left = Math.max(
    0,
    Math.min(w - width, Math.round((x0 + x1 - width) / 2)),
  );
  const top = Math.max(
    0,
    Math.min(h - height, Math.round((y0 + y1 - height) / 2)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(
    photo,
    (left * photo.width) / w,
    (top * photo.height) / h,
    (width * photo.width) / w,
    (height * photo.height) / h,
    0,
    0,
    512,
    512,
  );
  const points = path
    .filter((_, i) => i % Math.ceil(path.length / 40) === 0)
    .map(({ x, y }) => ({
      x: Math.max(0.001, Math.min(0.999, (x - left) / width)),
      y: Math.max(0.001, Math.min(0.999, (y - top) / height)),
    }));
  const alpha = new Uint8ClampedArray(width * height);
  model.segment(
    canvas,
    points.length > 1 ? { scribble: points } : { keypoint: points[0] },
    (result) => {
      const masks = result.confidenceMasks!;
      const mask = masks[masks.length - 1];
      const data = mask.getAsFloat32Array();
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          alpha[y * width + x] =
            255 *
            data[
              Math.floor((y * mask.height) / height) * mask.width +
                Math.floor((x * mask.width) / width)
            ];
    },
  );
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(photo, -left, -top, w, h);
  const refined = refineEdges(
    alpha,
    ctx.getImageData(0, 0, width, height).data,
    width,
    height,
  );
  const out = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let size = 0,
    hits = 0,
    total = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (top + y) * w + left + x;
      if (stroke[i]) total++;
      if (refined[y * width + x] < 112) continue;
      out[i] = 1;
      if (stroke[i]) {
        hits++;
        queue[size++] = i;
        out[i] = 2;
      }
    }
  for (let n = 0; n < size; n++) {
    const i = queue[n];
    for (const j of [i - w, i + w, i - 1, i + 1]) {
      if (out[j] === 1 && Math.abs((j % w) - (i % w)) <= 1) {
        out[j] = 2;
        queue[size++] = j;
      }
    }
  }
  if (size < 12 || size > width * height * 0.83 || hits < total * 0.12)
    return null;
  for (let i = 0; i < out.length; i++) out[i] = out[i] === 2 ? 1 : 0;
  return out;
}

export function editSelection(
  people: Person[],
  ids: number[],
  mode: BrushMode,
  stroke: Uint8Array,
  w: number,
  detected?: Uint8Array | null,
) {
  const list = people.slice(),
    selected = ids.slice();
  let best = -1,
    max = 0;
  const length = stroke.length;
  const masks = people.map((p) => bitsOf(p, length));
  for (let i = 0; i < masks.length; i++) {
    if (!ids.includes(i) && (mode !== "detect" || i === 0)) continue;
    let hits = 0;
    const bits = masks[i];
    for (let j = 0; j < length; j++) hits += bits[j] & stroke[j];
    if (hits > max) {
      best = i;
      max = hits;
    }
  }
  if (mode === "erase") {
    for (const i of ids) {
      const bits = masks[i];
      const erased = bitsOf(
        { ...people[i], runs: people[i].erased ?? [] },
        length,
      );
      const added = bitsOf(
        { ...people[i], runs: people[i].added ?? [] },
        length,
      );
      for (let j = 0; j < length; j++)
        if (stroke[j]) {
          added[j] = 0;
          bits[j] = 0;
          erased[j] = 1;
        }
      list[i] = {
        ...people[i],
        ...shape(bits, w),
        added: shape(added, w).runs,
        erased: shape(erased, w).runs,
      };
    }
    return { people: list, ids: selected.filter((i) => list[i].runs.length) };
  }
  const next = detected ?? stroke;
  if (mode === "detect") {
    if (best >= 0 && !selected.includes(best)) selected.push(best);
    // A broad scribble across a sleeve must not select the foreground subject.
    for (let i = 0; i < masks.length; i++)
      if (!selected.includes(i) || (detected && i !== best)) {
        for (let j = 0; j < length; j++) if (masks[i][j]) next[j] = 0;
      }
  }
  if (best >= 0) {
    const bits = masks[best];
    const added = bitsOf(
      { ...people[best], runs: people[best].added ?? [] },
      length,
    );
    if (detected) {
      const before = bits.reduce((a, b) => a + b, 0);
      const matched = next.reduce((a, b, i) => a + (b & bits[i]), 0);

      if (matched > before * 0.4) bits.set(added);
    }
    const erased = bitsOf(
      { ...people[best], runs: people[best].erased ?? [] },
      length,
    );
    for (let j = 0; j < length; j++)
      if (next[j] && (mode === "add" || !erased[j])) {
        if (!detected && !bits[j]) added[j] = 1;
        bits[j] = 1;
        erased[j] = 0;
      }
    list[best] = {
      ...people[best],
      ...shape(bits, w),
      added: shape(added, w).runs,
      erased: shape(erased, w).runs,
    };
  } else {
    const person = shape(next, w);
    if (person.runs.length) {
      selected.push(list.length);
      list.push(detected ? person : { ...person, added: person.runs });
    }
  }
  return { people: list, ids: selected };
}
