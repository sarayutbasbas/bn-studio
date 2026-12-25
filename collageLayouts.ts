export type Cell = [number, number, number, number];
export const ratios = [
  "3:4",
  "1:1",
  "4:3",
  "2:3",
  "4:5",
  "3:2",
  "16:9",
  "9:16",
  "3:1",
  "1:3",
];
export function aspect(name: string) {
  const [w, h] = name.split(":").map(Number);
  return w / h;
}
// Each digit counts the pictures in one row. Prefix c transposes rows into columns.
const patterns = [
  "",
  "1",
  "11 2",
  "12 21 c12 c21 111 3",
  "22 c13 c31 31 13 121 c121 4 1111",
  "c23 23 32 c32 212 c212 c14 c41 14 41 5 11111",
  "222 33 c24 c42 42 24 51 15 111111 6",
  "133 322 313 c232 c43 34 c313 c223 43 c34 331 223 412 214",
  "233 2222 44 422 c233 431 323 c323 332 224 134 242",
  "333 c333 432 234 144 441 c243 342 423",
  "22222 c3331 c3313 424 55 c424 244 1333 3133 c244 3331 343",
  "c434 515 434 c3332 c515 2333 3332 c2333 c344 344 443",
  "3333 444 c444 525 c525 4224 2442 c3333 3432",
];
// Repeated letters describe one spanning cell.
const mosaics: Record<number, string> = {
  4: "abb/acc/ddd aab/cdd abb/ccd",
  5: "aaab/cddb/cddb/ceee aab/cdb/cee abb/acd/eed",
  6: "abc/dde/ddf abc/dee/fee",
  7: "abbc/defg abcc/decc/ffgg",
  8: "abbc/deef/dggh",
  9: "aabbc/deeec/deeef/geeef/ghhii abbc/addc/efgh/eiih abbc/deef/deef/ghhi aabc/deec/deef/ghif abbc/dbbe/fghi",
  10: "abcde/agcie/fghij abbc/dbbe/fghi/fghj abcc/defg/hijj abcc/decc/ffgh/ffij abccd/efccg/hiccj aabc/ddef/gghh/iijj",
  11: "abccd/efccg/hijjk abbc/deef/geeh/ijjk abcd/effg/hijk",
  12: "abcd/ebcf/ghij/khil abcd/efcd/ghij/ghkl abbcce/fbbcch/ijklmn abcc/deff/gghi/jjkl",
};
function grid(pattern: string): Cell[] {
  const rows = pattern.split("/"),
    w = rows[0].length,
    h = rows.length;
  const cells = new Map<string, Cell>();
  rows.forEach((row, y) =>
    [...row].forEach((id, x) => {
      const [a, b] = cells.get(id) ?? [x / w, y / h];
      cells.set(id, [a, b, (x + 1) / w - a, (y + 1) / h - b]);
    }),
  );
  return [...cells.values()];
}
function bands(pattern: string, weights?: number[]): Cell[] {
  const transpose = pattern.startsWith("c");
  const counts = [...pattern.replace("c", "")].map(Number);
  const sizes = weights ?? counts.map(() => 1),
    total = sizes.reduce((a, b) => a + b);
  let y = 0;
  return counts.flatMap((n, i) => {
    const height = sizes[i] / total;
    const row = Array.from({ length: n }, (_, j): Cell =>
      transpose ? [y, j / n, height, 1 / n] : [j / n, y, 1 / n, height],
    );
    y += height;
    return row;
  });
}
export function layouts(n: number) {
  const result = patterns[n].split(" ").map((code) => bands(code));
  const add = (...cells: Cell[]) => result.push(cells);
  for (const code of (mosaics[n] || "").split(" ").filter(Boolean)) {
    const cells = grid(code);
    add(...cells);
    add(...cells.map(([x, y, w, h]): Cell => [y, x, h, w]));
  }
  const full: Cell = [0, 0, 1, 1];
  function inset(code: string, x: number, y: number, w: number, h: number) {
    return bands(code).map(([a, b, c, d]): Cell => [
      x + a * w,
      y + b * h,
      c * w,
      d * h,
    ]);
  }
  if (n === 1) add([0.07, 0.06, 0.86, 0.78]);
  if (n === 2) {
    add(full, [0.25, 0.22, 0.5, 0.56]);
    add([0.25, 0.08, 0.5, 0.35], [0.12, 0.49, 0.76, 0.42]);
    add([0, 0.5, 1, 0.5], [0.23, 0.12, 0.54, 0.26]);
    add(full, [0.17, 0.36, 0.66, 0.28]);
  }
  if (n === 3) {
    add(full, ...inset("11", 0.3, 0.2, 0.4, 0.6));
    add(...bands("11"), [0.32, 0.37, 0.36, 0.26]);
    add(
      [0.34, 0.08, 0.32, 0.15],
      [0.23, 0.29, 0.54, 0.23],
      [0.14, 0.58, 0.72, 0.34],
    );
    add(...bands("2"), [0.31, 0.31, 0.38, 0.38]);
  }
  if (n === 4) {
    add(full, ...inset("3", 0.12, 0.36, 0.76, 0.28));
    add(full, ...inset("111", 0.29, 0.12, 0.42, 0.76));
    add(
      [0.39, 0.09, 0.22, 0.18],
      ...inset("2", 0.25, 0.31, 0.5, 0.2),
      [0.14, 0.56, 0.72, 0.3],
    );
    add(...bands("11"), ...inset("11", 0.32, 0.23, 0.36, 0.54));
    add(...bands("11"), ...inset("2", 0.32, 0.23, 0.36, 0.54));
    add([0, 0.5, 1, 0.5], ...inset("3", 0.12, 0.14, 0.76, 0.22));
    add(...bands("111"), [0.24, 0.39, 0.52, 0.22]);
  }
  if (n === 5) {
    add(...bands("22"), [0.33, 0.34, 0.34, 0.32]);
    add(full, ...inset("22", 0.23, 0.18, 0.54, 0.42));
    add(...bands("2"), ...inset("111", 0.36, 0.2, 0.28, 0.6));
    add(
      [0.39, 0.09, 0.22, 0.18],
      [0.28, 0.32, 0.44, 0.21],
      ...inset("3", 0.12, 0.59, 0.76, 0.23),
    );
    add(
      [0, 0.5, 1, 0.5],
      [0.37, 0.61, 0.26, 0.25],
      ...inset("3", 0.12, 0.14, 0.76, 0.22),
    );
    add([0, 0, 0.5, 1], ...inset("22", 0.5, 0, 0.5, 1));
  }
  if (n === 6) {
    add(
      [0.39, 0.08, 0.22, 0.16],
      ...inset("2", 0.24, 0.3, 0.52, 0.22),
      ...inset("3", 0.09, 0.58, 0.82, 0.24),
    );
    add(full, ...inset("32", 0.12, 0.18, 0.76, 0.58));
  }
  if (n === 7) {
    add(full, ...inset("33", 0.18, 0.29, 0.64, 0.42));
    add(...bands("22"), ...inset("3", 0.18, 0.4, 0.64, 0.2));
    add(
      [0.39, 0.06, 0.22, 0.17],
      ...inset("2", 0.24, 0.28, 0.52, 0.17),
      ...inset("3", 0.1, 0.5, 0.8, 0.18),
      [0.39, 0.73, 0.22, 0.2],
    );
    add(
      ...inset("11", 0, 0, 0.5, 1),
      ...inset("111", 0.5, 0, 0.25, 1),
      ...inset("11", 0.75, 0, 0.25, 1),
    );
  }
  if (n === 9)
    add(
      ...inset("22", 0, 0, 0.25, 0.66),
      ...inset("2", 0.25, 0, 0.75, 0.66),
      ...inset("3", 0, 0.66, 1, 0.34),
    );
  if (n === 10) add(full, ...inset("333", 0.18, 0.15, 0.64, 0.48));
  for (const code of patterns[n].split(" ")) {
    const counts = [...code.replace("c", "")].map(Number);
    if (Math.max(...counts) !== Math.min(...counts))
      add(
        ...bands(
          code,
          counts.map((k) => 1 / k),
        ),
      );
  }
  const seen = new Set<string>();
  return result.filter((cells) => {
    const signature = cells
      .map((cell) => cell.map((v) => v.toFixed(5)).join(","))
      .sort()
      .join("/");
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}
