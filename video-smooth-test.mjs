import assert from "node:assert/strict";
import { pathFor, sample } from "./stabilization/motion.js";
import { defaults } from "./stabilization/settings.js";
for (const fps of [24, 30, 60]) {
  const rows = Array.from({ length: fps * 4 }, (_, i) => [
    i / fps,
    ((i % (2 * fps)) * 0.12) / fps,
    0,
    0,
    0,
    Math.floor(i / (2 * fps)),
    0,
    0,
  ]);
  const path = pathFor(rows, defaults, 16 / 9);
  assert.equal(path.length, rows.length);
  for (const [t] of rows) {
    assert(
      Math.abs(sample(path, t, 18)[1]) < 1e-8,
      "a pan should not jump at a cut",
    );
    assert.equal(sample(path, t, 18)[5], 1.18);
  }
  const shaky = pathFor(
    rows.map(([t, x, ...rest], i) => [t, x + 0.002 * (-1) ** i, ...rest]),
    defaults,
    16 / 9,
  );
  assert.equal(Math.abs(sample(shaky, 1, 0)[1]), 0);
  assert(Math.abs(sample(shaky, 1, 18)[1] + 0.002) < 0.0004);
}
console.log("Smooth motion OK");

// Simulate the browser missing presentations despite low CPU submission time.
import { previewQuality } from "./stabilization/preview.js";
const adaptive = previewQuality();
let scale;
for (let i = 0; i < 30; i++)
  scale = adaptive.observe(i * 33, 2, i / 30, 1 / 30, 1, false, i % 2);
assert.ok(scale < 1);
for (let i = 30; i < 260; i++)
  scale = adaptive.observe(i * 33, 2, i / 30, 1 / 30, 1);
assert.equal(scale, 1);
adaptive.resume();
assert.equal(adaptive.observe(20000, 2, 16, 1 / 30, 1), 1);
adaptive.reset();
for (let i = 0; i < 4; i++)
  scale = adaptive.observe(100 + i * 33, 60, i / 30, 1 / 30, 1);
assert.equal(scale, 0.875);
for (let i = 4; i < 35; i++)
  scale = adaptive.observe(100 + i * 33, 60, i / 30, 1 / 30, 1, true);
assert.equal(scale, 0.75);
