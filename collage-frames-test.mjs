import { resizeCells, geometry, coveredSlots } from "./collageFrames.ts";
import { layouts } from "./collageLayouts.ts";
import assert from "node:assert/strict";
const area = (arr) => arr.reduce((s, [a, b, c, d]) => s + c * d, 0);
const tiled = (arr) =>
  Math.abs(area(arr) - 1) < 1e-5 &&
  arr.every(([a, b, c, d], j) =>
    arr
      .slice(j + 1)
      .every(
        ([x, y, w, h]) =>
          Math.min(a + c, x + w) - Math.max(a, x) < 0.00001 ||
          Math.min(b + d, y + h) - Math.max(b, y) < 0.00001,
      ),
  );
let count = 0;
for (let n = 2; n <= 12; n++)
  for (const cells of layouts(n))
    for (const [i, cell] of cells.entries())
      for (const axis of [0, 1])
        for (const end of [true, false]) {
          const v = cell[axis] + (end ? cell[axis + 2] : 0);
          if (v < 0.00001 || v > 0.99999) continue;
          for (const d of [-0.4, 0.4]) {
            const arr = resizeCells(cells, i, axis, end, d);
            count++;
            if (tiled(cells)) assert(tiled(arr));
            for (const [a, b, c, d] of arr)
              assert(
                a >= -1e-6 &&
                  b >= -1e-6 &&
                  a + c <= 1.000001 &&
                  b + d <= 1.000001,
              );
            for (const [a, b, c, d] of geometry(arr, 360, 1080, 100, 65).rects)
              assert(c > 0 && d > 0);
          }
        }
console.log(count, "resize cases passed");
const overlapping=[[0,0,100,100],[0,0,50,100],[50,0,50,100]]
assert.deepEqual([...coveredSlots(overlapping,[0,1,2],()=>true)],[0])
assert.deepEqual([...coveredSlots(overlapping,[0,1,2],i=>i!==1)],[])
assert.deepEqual([...coveredSlots(overlapping,[2,0,1],()=>true)],[2])
