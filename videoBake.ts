import { bakePixels } from "./Cube";
import { filmDefaults } from "./filmSettings";
import { nodes, enabled, renderNodes } from "./gradeStack";
import { gpuRenderer } from "./stabilization/gpu.js";
import type { Grade } from "./videoGrade";
import { safeVideoSurface } from "./videoSurface";

// Only pointwise corrections belong in the lattice. Keep the original stack
// intact for editing, fallback, keyframes and all spatial effects.
const pointwise =
  /^(exposure|contrast|softLight|high|shadow|white|black|temp|tint|haze|vib|sat|mono|mixer\d+|grade\d+|blend|balance|cineLift|cineSkin|cineAmber|cineOlive|cineToe|nodeOpacity)$/;
const cubes = new WeakMap<Grade, Uint8Array | null>();
export function exportLattice(g: Grade) {
  if (safeVideoSurface || g.crop || g.keys?.length || g.cube) return null;
  if (cubes.has(g)) return cubes.get(g);
  const active = nodes(g).filter(enabled);
  if (
    active.length < 2 &&
    !active.some((n) => n.global.cineAmber || n.global.cineOlive)
  )
    return null;
  if (active.some((n) => Object.keys(n.global).some((k) => !pointwise.test(k))))
    return null;
  if (
    active.every(
      (n) =>
        !n.curves &&
        Object.keys(n.global).every((k) =>
          /^(contrast|exposure|temp|tint)$/.test(k),
        ),
    )
  )
    return null;
  try {
    const passes = renderNodes(g).map((n) => ({
      ...filmDefaults,
      ...n.global,
      curves: n.curves,
    }));
    const lut = bakePixels(64, passes[0], undefined, passes);
    cubes.set(g, lut);
    return lut;
  } catch {
    cubes.set(g, null);
    return null;
  }
}
type Warm = {
  grade: Grade;
  canvas: HTMLCanvasElement;
  gpu: ReturnType<typeof gpuRenderer>;
};
let warm: Warm | undefined;
export function warmGrade(g: Grade) {
  const lut = exportLattice(g);
  if (!lut || warm) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2;
  const gpu = gpuRenderer(canvas, true, false, null, false, [], lut);
  if (!gpu) return;
  const entry = (warm = { grade: g, canvas, gpu });
  return () => {
    if (warm === entry) {
      warm = undefined;
      gpu.dispose();
    }
  };
}
export function takeWarm(g: Grade) {
  if (warm?.grade !== g) return;
  const entry = warm;
  warm = undefined;
  return entry;
}
