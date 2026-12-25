// Compare a sparse grid after compensating for the estimated camera motion.
// Normalized correlation tolerates exposure changes and flashes.
export function sceneChanged(a, b, w, h, [dx, dy, angle]) {
  let n = 0, sumA = 0, sumB = 0, aa = 0, bb = 0, ab = 0, changed = 0;
  const stepX = Math.max(1, Math.floor(w / 32));
  const stepY = Math.max(1, Math.floor(h / 20));
  for (let y = stepY; y < h; y += stepY) {
    const offset = Math.round(dx * w - angle * (y - h / 2));
    for (let x = stepX; x < w; x += stepX) {
      const u = x + offset, v = y + Math.round(dy * h + angle * (x - w / 2));
      if (u < 0 || u >= w || v < 0 || v >= h) continue;
      const p = a[y * w + x], q = b[v * w + u];
      n++;
      sumA += p;
      sumB += q;
      aa += p * p;
      bb += q * q;
      ab += p * q;
      if (Math.abs(p - q) > 28) changed++;
    }
  }
  if (n < 60 || changed < 0.48 * n) return false;
  const energy = Math.sqrt((n * aa - sumA ** 2) * (n * bb - sumB ** 2));
  return energy > 0 && n * ab - sumA * sumB < 0.32 * energy;
}
