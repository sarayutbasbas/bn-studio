const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Project the frame onto both axes of the rotated source. These two
// intervals constrain all four corners, including at +/-45 degrees.
export function cropSpace(a, img) {
  const [W, H] =
    a.rotation % 180 ? [img.height, img.width] : [img.width, img.height];
  const rad = ((a.angle || 0) * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  const r = a.ratio || W / H;
  // Reserve one source pixel per side for bilinear filtering on tilted edges.
  const inset = a.angle && Math.min(W, H) > 4 ? 2 : 0;
  const maxWidth = (ratio) =>
    Math.min(
      (W - inset) / (c + Math.abs(s) / ratio),
      (H - inset) / (Math.abs(s) + c / ratio),
    );
  const margin = (w, h) => [
    (W - inset - w * c - h * Math.abs(s)) / 2,
    (H - inset - h * c - w * Math.abs(s)) / 2,
  ];
  const source = (x, y) => [x * c + y * s, y * c - x * s];
  const screen = (u, v) => [u * c - v * s, u * s + v * c];
  function place(w, h, x, y) {
    const [u, v] = source(x, y),
      [mx, my] = margin(w, h);
    const percent = (value, m) =>
      m <= 0.00001 ? 50 : clamp(50 + (50 * value) / m, 0, 100);
    return { x: percent(u, mx), y: percent(v, my) };
  }
  return { W, H, r, maxWidth, margin, source, screen, place };
}
export function bounds(a, img) {
  const { W, H, r, maxWidth, margin, screen } = cropSpace(a, img);
  const width = (maxWidth(r) * clamp(a.crop, 10, 100)) / 100;
  const w = Math.max(1, Math.floor(width + 1e-7)),
    h = Math.max(1, Math.floor(width / r + 1e-7));
  const [mx, my] = margin(w, h);
  const [x, y] = screen(
    Math.max(0, mx) * (clamp(a.x, 0, 100) / 50 - 1),
    Math.max(0, my) * (clamp(a.y, 0, 100) / 50 - 1),
  );
  const left = (W - w) / 2 + x,
    top = (H - h) / 2 + y;
  const matrix = new DOMMatrix()
    .translate(W / 2 - left, H / 2 - top)
    .rotate(a.angle || 0)
    .scale(a.mirror ? -1 : 1, 1)
    .rotate(a.rotation)
    .translate(-img.width / 2, -img.height / 2);
  return { W, H, w, h, left, top, matrix };
}
export function drawBase(ctx, img, a) {
  ctx.setTransform(bounds(a, img).matrix);
  ctx.drawImage(img, 0, 0);
  ctx.resetTransform();
}
export function geometryOf({
  rotation,
  ratio,
  crop,
  x,
  y,
  mirror,
  angle,
  freeAngle,
  cropSource,
  cropLabel,
  expand,
  fill,
}) {
  return {
    rotation,
    ratio,
    crop,
    x,
    y,
    mirror,
    angle,
    freeAngle,
    cropSource,
    cropLabel,
    expand,
    fill,
  };
}
export function landmarks(gl, loc, a, img) {
  const { matrix, w, h } = bounds(a, img);
  const point = ([x, y]) => {
    const p = matrix.transformPoint({ x: x * img.width, y: y * img.height });
    return [p.x / w, p.y / h];
  };
  const { facePoints = [], limbs = [] } = a.portrait || {};
  gl.uniform2fv(
    loc("features[0]"),
    facePoints.length ? facePoints.flatMap(point) : new Float32Array(16),
  );
  const mouth = a.portrait?.mouth;
  gl.uniform2fv(
    loc("mouth[0]"),
    mouth?.length === 40 ? mouth.flatMap(point) : new Float32Array(80),
  );
  const irises = a.portrait?.irises;
  gl.uniform2fv(
    loc("irises[0]"),
    irises?.length === 8 ? irises.flatMap(point) : new Float32Array(16),
  );
  for (const name of ["lip", "tone", "iris", "hair"]) {
    const rgb = parseInt((a[name + "Color"] || "#b52e53").slice(1), 16);
    gl.uniform3f(
      loc(name + "Tint"),
      (rgb >> 16) / 255,
      ((rgb >> 8) & 255) / 255,
      (rgb & 255) / 255,
    );
  }
  gl.uniform4fv(
    loc("bones[0]"),
    limbs.length
      ? limbs.flatMap((s) => (s ? s.flatMap(point) : [0, 0, 0, 0]))
      : new Float32Array(32),
  );
}

// Faces and their correction strokes keep their source indices across crops.
export function visibleFaceIndices(faces, a, img) {
  if (!img || !faces?.length) return [];
  const { matrix, w, h } = bounds(a, img);
  return faces.flatMap((face, index) => {
    const points = face.outline?.length ? face.outline : face.facePoints;
    if (!points?.length) return [];
    const projected = points.map(([x, y]) =>
      matrix.transformPoint({ x: x * img.width, y: y * img.height }),
    );
    // Separating axes of the crop and face hull also handle a crop inside a face.
    const separated = (x, y) => {
      const lo = Math.min(0, x * w) + Math.min(0, y * h);
      const hi = Math.max(0, x * w) + Math.max(0, y * h);
      return projected.every(p => x * p.x + y * p.y <= lo) ||
        projected.every(p => x * p.x + y * p.y >= hi);
    };
    if (separated(1, 0) || separated(0, 1)) return [];
    if (face.outline?.length && projected.some((p, i) => {
      const q = projected[(i + 1) % projected.length];
      return (p.x !== q.x || p.y !== q.y) && separated(p.y - q.y, q.x - p.x);
    })) return [];
    return [index];
  });
}
