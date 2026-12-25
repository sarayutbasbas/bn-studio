type Point = [number, number];

// Sample across each lip, following the landmarks even on tilted faces.
// A tongue can cross the lower landmark ring, so the opening need not be
// surrounded by a continuous strip of selected pixels.
export function lipMask(image: ImageBitmap, mouth: Point[]) {
  const outer = mouth.slice(0, 20),
    inner = mouth.slice(20);
  const fallback = { contours: [outer, inner] };
  const { width: w, height: h } = image;
  const distance = (a: Point, b: Point) =>
    Math.hypot((a[0] - b[0]) * w, (a[1] - b[1]) * h);
  const width = distance(outer[0], outer[10]);
  if (width < 48 || distance(inner[5], inner[15]) < width * 0.12)
    return fallback;
  const xs = outer.map((p) => p[0] * w),
    ys = outer.map((p) => p[1] * h);
  const x = Math.floor(Math.min(...xs) - width * 0.22),
    y = Math.floor(Math.min(...ys) - width * 0.22);
  const canvas = new OffscreenCanvas(
    Math.ceil(Math.max(...xs) - x + width * 0.22),
    Math.ceil(Math.max(...ys) - y + width * 0.22),
  );
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, -x, -y);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const mix = (a: Point, b: Point, t: number): Point => [
    a[0] + t * (b[0] - a[0]),
    a[1] + t * (b[1] - a[1]),
  ];
  function sample(p: Point) {
    const u = Math.round(p[0] * w - x),
      v = Math.round(p[1] * h - y);
    if (u < 1 || v < 1 || u >= canvas.width - 1 || v >= canvas.height - 1)
      return { pink: NaN, light: NaN };
    let r = 0,
      g = 0,
      b = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const k = ((v + j) * canvas.width + u + i) * 4;
        r += data[k];
        g += data[k + 1];
        b += data[k + 2];
      }
    // Relative pink chroma is less sensitive to warm lighting than raw red.
    return {
      pink: (r + b - 2 * g) / Math.max(1, r + g + b),
      light: (r + 2 * g + b) / 36,
    };
  }
  const skin = [12, 13, 14, 15, 16, 17, 18]
    .map((i) => {
      const p = outer[i],
        q = inner[i];
      return sample(mix(p, q, (-0.18 * width) / Math.max(1, distance(p, q))))
        .pink;
    })
    .sort((a, b) => a - b)[2];
  // Never extend the outer border from colour alone. Test only the central
  // lower lip for an unbroken band from inside the mouth to well below it.
  const rows = Array.from({ length: 100 }, (_, k) => {
    const i = Math.floor(k / 5),
      j = (i + 1) % 20,
      t = (k % 5) / 5;
    const edge = mix(outer[i], outer[j], t),
      inside = mix(inner[i], inner[j], t);
    const depth = distance(edge, inside);
    let blocked = false;
    if (k >= 60 && k <= 90 && depth >= 2) {
      const values = [
        -depth / width - 0.025,
        (-depth / width) * 0.5,
        0,
        0.035,
        0.075,
      ].map((offset) => sample(mix(edge, inside, (-offset * width) / depth)));
      const lights = values.map((s) => s.light),
        pinks = values.map((s) => s.pink);
      blocked =
        Math.min(...pinks) > skin + 0.035 &&
        Math.max(...lights) - Math.min(...lights) < 38 &&
        Math.max(...pinks) - Math.min(...pinks) < 0.075;
    }
    return { edge, inside, blocked };
  });
  // Isolated hits and broad colour casts are unreliable. Preserve the
  // original landmark polygons unless a coherent protrusion is visible.
  let start = -1,
    count = 0;
  for (let i = 60; i <= 90;) {
    if (!rows[i].blocked) {
      i++;
      continue;
    }
    const first = i;
    while (i <= 90 && rows[i].blocked) i++;
    if (i - first > count) {
      start = first;
      count = i - first;
    }
  }
  if (count < 5 || count > 23) return fallback;
  const boundary = rows.map(({ inside, edge }, i) => {
    const inset = Math.min(i - start, start + count - 1 - i);
    return inset < 0
      ? inside
      : mix(
          inside,
          edge,
          inset === 0 ? 0.5 : 1 + 1.5 / Math.max(2, distance(inside, edge)),
        );
  });
  return { contours: [rows.map((r) => r.edge), boundary], refinedLips: true };
}
