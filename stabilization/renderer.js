import { gpuRenderer } from "./gpu.js";
import { paint } from "./motion.js";

// Preview displays this surface directly. Export binds it to CanvasSource.
export function createRenderer(width, height, { sourceSize, preserve = true, cpuOnly = false, preview = false }) {
  let canvas = document.createElement("canvas"), gpu, failed = false;
  canvas.width = width;
  canvas.height = height;
  if (!cpuOnly && sourceSize >= 1920) {
    try { gpu = gpuRenderer(canvas, preserve, preview); } catch { gpu = null; }
    // A canvas with a failed WebGL program cannot be reused for 2D.
    if (!gpu) canvas = canvas.cloneNode();
  }
  const ctx = gpu ? null : canvas.getContext("2d", { alpha: false });
  return {
    canvas,
    singlePass: !!gpu && preview,
    get failed() { return failed; },
    draw(source, pose, fill, split) {
      if (!gpu) return paint(ctx, source, pose, fill);
      try {
        gpu.draw(source, pose, fill, split);
      } catch (error) {
        failed = true;
        throw error;
      }
    },
    dispose() { gpu?.dispose(); },
  };
}
