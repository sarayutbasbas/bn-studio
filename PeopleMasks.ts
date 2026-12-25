export type Person = {
  erased?: number[];
  added?: number[];
  runs: number[];
  x: number;
  y: number;
};
export function shape(bits: Uint8Array, w: number): Person {
  const runs: number[] = [];
  let x = 0,
    y = 0,
    count = 0;
  for (let i = 0; i < bits.length;) {
    if (!bits[i]) {
      i++;
      continue;
    }
    const start = i;
    while (bits[i] && (i === start || i % w)) {
      x += i % w;
      y += Math.floor(i / w);
      count++;
      i++;
    }
    runs.push(start, i);
  }
  return {
    runs,
    x: count ? x / count / w : 0,
    y: count ? ((y / count) * w) / bits.length : 0,
  };
}

export function bitsOf(person: Person, length: number) {
  const bits = new Uint8Array(length);
  const r = person.runs;
  for (let i = 0; i < r.length; i += 2) bits.fill(1, r[i], r[i + 1]);
  return bits;
}

export async function detectPeople(
  photo: CanvasImageSource,
  w: number,
  h: number,
  signal: AbortSignal,
) {
  const { FilesetResolver, PoseLandmarker, ObjectDetector } =
    await import("@mediapipe/tasks-vision");
  const wasm = await FilesetResolver.forVisionTasks("/vision");
  signal.throwIfAborted();
  const detector = await ObjectDetector.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/people.tflite" },
    categoryAllowlist: ["person", "bicycle"],
    scoreThreshold: 0.19,
    maxResults: 25,
  });
  type Box = {
    x: number;
    y: number;
    b: number;
    r: number;
    score: number;
    label: string;
  };
  const boxes: Box[] = [];
  try {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 320;
    const regions = [
      [0, 0, w, h],
      ...[0, 0.5].flatMap((x) =>
        [0, 0.36, 0.5].map((y) => [
          Math.floor(w * x),
          Math.floor(h * y),
          Math.ceil(w * 0.5),
          Math.ceil(h * 0.5),
        ]),
      ),
      [
        Math.floor(w * 0.21),
        Math.floor(h * 0.2),
        Math.ceil(w * 0.58),
        Math.ceil(h * 0.64),
      ],
    ];
    // Prioritize the full frame and the band where passersby usually appear.
    // Run the remaining edge tiles only if these passes find too few people.
    for (const index of [0, 2, 5, 1, 4, 7, 3, 6]) {
      if (
        index === 3 &&
        boxes.filter((b) => b.label === "person" && b.score > 0.25).length >= 5
      )
        break;
      const [left, top, width, height] = regions[index];
      await new Promise((r) => setTimeout(r, 0));
      signal.throwIfAborted();

      tile
        .getContext("2d")!
        .drawImage(
          photo,
          (-320 * left) / width,
          (-320 * top) / height,
          (320 * w) / width,
          (320 * h) / height,
        );
      for (const det of detector.detect(tile).detections) {
        const { originX, originY, width: dx, height: dy } = det.boundingBox!;
        const { score, categoryName: label } = det.categories[0];
        const x = Math.max(0, Math.floor(left + (originX * width) / 320)),
          y = Math.max(0, Math.floor(top + (originY * height) / 320));
        const r = Math.min(w, Math.ceil(left + ((originX + dx) * width) / 320)),
          b = Math.min(h, Math.ceil(top + ((originY + dy) * height) / 320));
        if (r - x < 4 || b - y < 6) continue;

        boxes.push({ x, y, r, b, score, label });
      }
    }
  } finally {
    detector.close();
  }
  const area = (a: Box) => (a.r - a.x) * (a.b - a.y);
  const overlap = (a: Box, b: Box) =>
    Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
  const rank = (a: Box) =>
    area(a) * a.score * (1 - Math.abs((a.x + a.r) / 2 / w - 0.5));
  const selected: Box[] = [];
  // Accept weak detections when independently confirmed by another crop.
  const repeated = (box: Box) =>
    boxes.some(
      (other) =>
        other !== box &&
        other.label === box.label &&
        overlap(box, other) > 0.5 * Math.max(area(box), area(other)),
    );
  for (const box of boxes.sort((a, b) => rank(b) - rank(a))) {
    if (
      box.label !== "person" ||
      (box.score < 0.24 && !repeated(box)) ||
      selected.some(
        (other) =>
          overlap(box, other) > 0.55 * Math.min(area(box), area(other)) &&
          !(
            area(box) < area(other) * 0.24 &&
            (box.score > 0.45 || repeated(box)) &&
            box.y > other.y + (other.b - other.y) * 0.22
          ),
      )
    )
      continue;
    selected.push(box);
  }

  const riders = new Map<Box, Box>();
  for (const bike of boxes.filter((b) => b.label === "bicycle")) {
    const rider = selected.find(
      (p) =>
        overlap(p, bike) > 0.08 * Math.min(area(p), area(bike)) &&
        p.y < bike.y &&
        p.b <= bike.b,
    );
    if (rider && !riders.has(rider)) riders.set(rider, bike);
  }
  const model = await PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/pose.task" },
    outputSegmentationMasks: true,
    numPoses: selected.length ? 1 : 6,
    minPoseDetectionConfidence: selected.length ? 0.22 : 0.55,
    minPosePresenceConfidence: selected.length ? 0.22 : 0.6,
  }).catch(() => null);
  const people: Person[] = [];
  const occupied = new Uint8Array(w * h);
  try {
    if (!selected.length && model) {
      signal.throwIfAborted();
      const frame = document.createElement("canvas");
      frame.width = Math.ceil(w / 4) * 4;
      frame.height = h;
      frame.getContext("2d")!.drawImage(photo, 0, 0, w, h);
      model.detect(frame, (result) => {
        for (const mask of result.segmentationMasks ?? []) {
          const data = mask.getAsFloat32Array();
          const bits = new Uint8Array(w * h);
          for (let i = 0; i < bits.length; i++) {
            const offset =
              Math.floor((Math.floor(i / w) * mask.height) / h) * mask.width +
              Math.floor(((i % w) * mask.width) / frame.width);
            if (data[offset] > 0.35) bits[i] = 1;
          }
          const person = shape(bits, w);
          if (person.runs.length) people.push(person);
        }
      });
      const size = (person: Person) =>
        person.runs.reduce((sum, n, i) => sum + (i % 2 ? n : -n), 0);
      return people.sort((a, b) => size(b) - size(a));
    }
    for (const box of selected.slice(0, 20)) {
      await new Promise((r) => setTimeout(r, 0));
      signal.throwIfAborted();
      const { x, y, b, r } = box;
      const tile = document.createElement("canvas");
      // Aligned dimensions avoid a WASM float-mask stride fault on narrow tiles.
      tile.width = tile.height = 256;
      const size = Math.max(b - y, r - x) * 1.2;
      const left = (x + r - size) / 2,
        top = (y + b - size) / 2;
      tile
        .getContext("2d")!
        .drawImage(
          photo,
          (-left * 256) / size,
          (-top * 256) / size,
          (w * 256) / size,
          (h * 256) / size,
        );
      const bits = new Uint8Array(w * h);
      let count = 0;
      if (!riders.has(box))
        model?.detect(tile, (result) => {
          const mask = result.segmentationMasks?.[0];
          if (!mask) return;
          const data = mask.getAsFloat32Array();
          for (let j = y; j < b; j++)
            for (let i = x; i < r; i++) {
              if (
                data[
                  Math.floor(((j - top) * mask.height) / size) * mask.width +
                    Math.floor(((i - left) * mask.width) / size)
                ] > 0.32
              ) {
                bits[j * w + i] = 1;
                count++;
              }
            }
        });
      function fill(region: Box) {
        for (let j = region.y; j < region.b; j++)
          bits.fill(1, j * w + region.x, j * w + region.r);
      }
      // A distant or occluded figure may be detectable without reliable landmarks.
      if (count < area(box) * 0.23) {
        // Avoid treating a weak, isolated texture match as the only person.
        if (
          selected.length === 1 &&
          box.score < 0.55 &&
          !riders.has(box) &&
          !repeated(box)
        )
          continue;
        fill(box);
      }
      const bike = riders.get(box);
      if (bike) {
        fill({
          ...bike,
          y: Math.max(y, bike.y - Math.ceil((bike.b - bike.y) * 0.2)),
        });
        fill(box);
      }
      if (
        box === selected[0] &&
        area(box) > w * h * 0.15 &&
        count > area(box) * 0.23
      )
        alignSides(bits, photo, w, h);
      if (b >= h * 0.97 && box !== selected[0]) {
        for (let j = b; j < h; j++) bits.copyWithin(j * w, (b - 1) * w, b * w);
      }
      for (let i = 0; i < bits.length; i++) {
        if (occupied[i]) bits[i] = 0;
        else if (bits[i]) occupied[i] = 1;
      }
      const person = shape(bits, w);
      if (person.runs.length) people.push(person);
    }
  } finally {
    model?.close();
  }
  return people;
}
// Follow a coherent color boundary near each side of the foreground silhouette.
// A pose mask tends to round off elbows and recede near the edge of the frame.
function alignSides(
  bits: Uint8Array,
  photo: CanvasImageSource,
  w: number,
  h: number,
) {
  const frame = document.createElement("canvas");
  frame.width = w;
  frame.height = h;
  const ctx = frame.getContext("2d")!;
  ctx.drawImage(photo, 0, 0, w, h);
  const rgb = ctx.getImageData(0, 0, w, h).data;
  for (const dir of [1, -1]) {
    let prev = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let x = dir === 1 ? 0 : w - 1;
      while (x >= 0 && x < w && !bits[row + x]) x += dir;
      if (x < 2 || x >= w - 2) {
        prev = -1;
        continue;
      }
      const near = prev >= 0 && Math.abs(prev - x) < w * 0.09;
      const center = near ? prev : x;
      let best = 0,
        cut = x;
      for (
        let i = Math.max(2, center - 11);
        i <= Math.min(w - 2, center + 11);
        i++
      ) {
        if (Math.abs(i - x) > Math.max(12, w * 0.08)) continue;
        const p = 4 * (row + i);
        let delta = 0;
        for (let k = 0; k < 3; k++) {
          const a = rgb[p + k - 4],
            b = rgb[p + k];
          delta +=
            Math.abs(a - b) + 0.4 * Math.abs(rgb[p + k - 8] - rgb[p + k + 4]);
        }
        const score =
          delta / (1 + 0.12 * Math.abs(i - center) + 0.03 * Math.abs(i - x));
        if (score > best) {
          best = score;
          cut = dir === 1 ? i : i - 1;
        }
      }
      if (best < 65) {
        prev = x;
        continue;
      }
      if (Math.abs(cut - x) > 10 && !near) {
        prev = x;
        continue;
      }
      for (let j = x; j !== cut; j += Math.sign(cut - x)) {
        if ((cut - x) * dir > 0) bits[row + j] = 0;
        else bits[row + j] = 1;
      }
      bits[row + cut] = 1;
      prev = cut;
    }
  }
}

// Expand edges for stray hair and the original blur halo, but never cover a kept person.
export function coverage(
  people: Person[],
  ids: number[],
  w: number,
  h: number,
  purpose: "preview" | "send" | "blend" = "preview",
) {
  const active = new Uint8Array(w * h),
    keep = new Uint8Array(w * h);
  people.forEach((person, i) => {
    const dst = ids.includes(i) ? active : keep;
    const erased = person.erased ?? [];
    if (ids.includes(i))
      for (let k = 0; k < erased.length; k += 2)
        keep.fill(1, erased[k], erased[k + 1]);
    const r = person.runs;
    for (let j = 0; j < r.length; j += 2) dst.fill(1, r[j], r[j + 1]);
  });
  // Give painted strokes a smaller cleanup margin than detector masks.
  const manual = new Uint8Array(w * h);
  people.forEach((p, i) => {
    if (!ids.includes(i) || !p.added) return;
    for (let j = 0; j < p.added.length; j += 2)
      manual.fill(1, p.added[j], p.added[j + 1]);
  });
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  // Chamfer distance keeps edge expansion linear even on large selections.
  const dist = new Float32Array(active.length);
  for (let i = 0; i < dist.length; i++) {
    if (active[i] && manual[i]) {
      image.data[4 * i + 3] = 255;
      if (purpose !== "preview") {
        // Offset the seed distance so only a thin rim extends beyond the brush.
        dist[i] = purpose === "send" ? 10 : 9;
        continue;
      }
    }
    if (active[i] && !manual[i]) continue;
    const x = i % w;
    dist[i] = Math.min(
      x ? dist[i - 1] + 1 : 99,
      i >= w ? dist[i - w] + 1 : 99,
      i >= w && x ? dist[i - w - 1] + 1.414 : 99,
      i >= w && x < w - 1 ? dist[i - w + 1] + 1.414 : 99,
    );
  }
  const inner = purpose === "send" ? 16 : purpose === "blend" ? 10 : 4;
  const feather = purpose === "blend" ? 5 : 1;
  for (let i = dist.length - 1; i >= 0; i--) {
    const x = i % w,
      below = i + w < dist.length;
    dist[i] = Math.min(
      dist[i],
      x < w - 1 ? dist[i + 1] + 1 : 99,
      below ? dist[i + w] + 1 : 99,
      below && x ? dist[i + w - 1] + 1.414 : 99,
      below && x < w - 1 ? dist[i + w + 1] + 1.414 : 99,
    );
    if (
      (manual[i] && active[i]) ||
      (keep[i] && !active[i]) ||
      dist[i] >= inner + feather
    )
      continue;
    const a = Math.min(1, (inner + feather - dist[i]) / feather);
    image.data[i * 4 + 3] = 255 * a * a * (3 - 2 * a);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
