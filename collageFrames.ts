import type { Cell } from "./collageLayouts";

export type InsetFrames = Record<
  number,
  { outer?: number; bottom?: number; gap?: number; round?: number }
>;
export function geometry(
  cells: Cell[],
  w: number,
  h: number,
  outer: number,
  gap: number,
  frames?: InsetFrames,
  bottom = 0,
) {
  const unit = Math.min(w, h) / 1000,
    margin = outer * unit;
  h -= bottom * unit;
  const inner = Math.min(
    gap * unit,
    ...cells.map(
      ([, , c, d]) =>
        0.75 * Math.min(c * (w - 2 * margin), d * (h - 2 * margin)),
    ),
  );
  const W = w - 2 * margin + inner,
    H = h - 2 * margin + inner;
  const rects = cells.map(
    ([a, b, c, d]) =>
      [margin + a * W, margin + b * H, c * W - inner, d * H - inner] as Cell,
  );
  const bottomInsets = rects.map((rect, i) => {
    const inset = Math.min(
      (frames?.[i]?.outer ?? 0) * unit,
      Math.min(rect[2], rect[3]) * 0.4,
    );
    rect[0] += inset;
    rect[1] += inset;
    rect[2] -= 2 * inset;
    rect[3] -= 2 * inset;
    // Scale to the individual frame so small cells retain a usable photo area.
    const extra =
      ((frames?.[i]?.bottom ?? 0) * Math.min(rect[2], rect[3])) / 1000;
    rect[3] -= extra;
    return extra;
  });
  return { rects, W, H, bottomInsets };
}

// Follow only edges overlapping this seam. Aligned rows can move independently.
export function resizeCells(
  cells: Cell[],
  index: number,
  axis: number,
  end: boolean,
  delta: number,
) {
  const pos = (c: Cell) => c[axis],
    far = (c: Cell) => pos(c) + c[axis + 2];
  const line = (end ? far : pos)(cells[index]);
  const other = 1 - axis;
  delta = Math.max(-line, Math.min(1 - line, delta));
  const group = new Set([index]);
  for (const i of group) {
    const a = cells[i];
    cells.forEach((b, j) => {
      if (
        Math.min(a[other] + a[other + 2], b[other] + b[other + 2]) -
          Math.max(a[other], b[other]) >
          1e-6 &&
        Math.min(Math.abs(pos(b) - line), Math.abs(far(b) - line)) < 1e-6
      )
        group.add(j);
    });
  }
  for (const i of group) {
    const c = cells[i],
      room = c[axis + 2] - 0.06;
    delta =
      Math.abs(pos(c) - line) < 1e-6
        ? Math.min(delta, room)
        : Math.max(delta, -room);
  }
  return cells.map((c, i) => {
    if (!group.has(i)) return c;
    const next: Cell = [...c];
    if (Math.abs(pos(c) - line) < 1e-6) {
      next[axis] += delta;
      next[axis + 2] -= delta;
    } else next[axis + 2] += delta;
    return next;
  });
}

// Only opaque, square-cornered tiles may occlude a lower layer.
export function coveredSlots(
  rects: number[][],
  order: number[],
  opaque: (i: number) => boolean,
) {
  const covered = new Set<number>();
  const boxes = rects.map(([x, y, w, h]) =>
    [x, y, x + w, y + h].map(Math.round),
  );
  const front: number[][] = [];
  for (const i of [...order].reverse()) {
    if (i < 0 || !boxes[i]) continue;
    const [x, y, r, b] = boxes[i];
    let parts = [[x, y, r, b]];
    for (const [l, t, u, v] of front) {
      parts = parts.flatMap(([a, c, d, e]) => {
        if (l >= d || t >= e || u <= a || v <= c) return [[a, c, d, e]];
        const rows = [];
        if (c < t) rows.push([a, c, d, t]);
        if (e > v) rows.push([a, v, d, e]);
        if (a < l) rows.push([a, Math.max(t, c), l, Math.min(v, e)]);
        if (d > u) rows.push([u, Math.max(t, c), d, Math.min(v, e)]);
        return rows;
      });
      if (!parts.length) {
        covered.add(i);
        break;
      }
    }
    if (opaque(i)) front.push(boxes[i]);
  }
  return covered;
}
