import {smoothPath} from "./smooth.js";
// Robust inter-frame registration in reduced-resolution image coordinates.
export function estimate(a, b, w, h, searchGPU, smooth=false) {
  const local = register(a, b, w, h, 0, 0, smooth);
  if (local || Math.min(w, h) < 64) return local;
  // Recover large jumps with a sparse global search on half-size luma.
  // Require a clear improvement and verify again at full analysis resolution.
  const W = w >> 1,
    H = h >> 1;
  function reduce(src) {
    const dst = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = 2 * (y * w + x);
        dst[y * W + x] =
          (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) >> 2;
      }
    return dst;
  }
  if(smooth && Math.min(w,h)>=180){
    const half=register(reduce(a),reduce(b),W,H,0,0,true);
    if(half)return half;
  }
  const A = reduce(a),
    B = reduce(b);
  function score(offset, limit) {
    let total = 0;
    for (let y = 14; y < H - 14 && total < limit; y += 5)
      for (let x = 14; x < W - 14; x += 5) {
        const i = y * W + x;
        total += Math.min(48, Math.abs(A[i] - B[i + offset]));
      }
    return total;
  }
  const scores = searchGPU?.(A, B, W, H, score);
  let best = score(0, Infinity) * 0.78,
    dx = 0,
    dy = 0;
  for (let y = -12; y <= 12; y++)
    for (let x = -12; x <= 12; x++) {
      const cost = scores?.[(y+12)*25+x+12] ?? score(y * W + x, best);
      if (cost < best) {
        best = cost;
        dx = x * 2;
        dy = y * 2;
      }
    }
  // Verify a coarse shift with subpixel flow at the half resolution.
  // Use the refined translation only with agreement at both scales.
  if ((dx || dy) && Math.min(W,H) >= 90) {
    const flow = register(A, B, W, H, dx/2, dy/2);
    if (flow && Math.hypot(flow[0]*w-dx, flow[1]*h-dy) < 4) {
      const refined = register(a,b,w,h,Math.round(flow[0]*w),Math.round(flow[1]*h));
      if (refined && Math.hypot((refined[0]-flow[0])*w,(refined[1]-flow[1])*h) < 3)
        return refined;
    }
  }
  const recovered = dx || dy ? register(a, b, w, h, dx, dy) : null;
  if (recovered || Math.min(w, h) < 180) return recovered;
  // A whip pan can exceed the full-resolution search radius. Recover its
  // displacement on a coarser pyramid before declaring a scene cut.
  const coarse = estimate(A, B, W, H);
  if (!coarse || Math.hypot(coarse[0] * w, coarse[1] * h) < 12) return null;
  return register(a, b, w, h, Math.round(coarse[0] * w), Math.round(coarse[1] * h)) ?? coarse;
}
function register(a, b, w, h, baseX, baseY, smooth=false) {
  const matches = [];
  let hintX = 0,
    hintY = 0;
  for (let y = 14; y < h - 14; y += Math.max(9, Math.floor(h / 10)))
    for (let x = 14; x < w - 14; x += Math.max(9, Math.floor(w / 11))) {
      if (
        x + baseX < 14 ||
        x + baseX >= w - 14 ||
        y + baseY < 14 ||
        y + baseY >= h - 14
      )
        continue;
      let i = y * w + x,
        gx = 0,
        gy = 0;
      for (let j = -3; j <= 3; j += 2)
        for (let k = -3; k <= 3; k += 2) {
          let n = i + j * w + k;
          gx += Math.abs(a[n + 1] - a[n - 1]);
          gy += Math.abs(a[n + w] - a[n - w]);
        }
      if (Math.min(gx, gy) < 48) continue;
      function cost(u, v, bound = Infinity) {
        let d = 0,
          off = (v + baseY) * w + u + baseX;
        for (let j = -4; j <= 4 && d < bound; j += 2) {
          const n = i + j * w,
            m = n + off;
          d +=
            Math.abs(a[n - 4] - b[m - 4]) +
            Math.abs(a[n - 2] - b[m - 2]) +
            Math.abs(a[n] - b[m]) +
            Math.abs(a[n + 2] - b[m + 2]) +
            Math.abs(a[n + 4] - b[m + 4]);
        }
        return d;
      }
      let dx = 0,
        dy = 0,
        best = cost(0, 0);
      // Adjacent background patches usually travel together. Try this motion
      // first, but keep the wide search for weak matches and moving subjects.
      function search(cx, cy, radius, step) {
        for (
          let v = Math.max(-9, cy - radius);
          v <= Math.min(9, cy + radius);
          v += step
        )
          for (
            let u = Math.max(-9, cx - radius);
            u <= Math.min(9, cx + radius);
            u += step
          ) {
            if (u === dx && v === dy) continue;
            const c = cost(u, v, best);
            if (c < best) {
              best = c;
              dx = u;
              dy = v;
            }
          }
      }
      if (best > 0) search(hintX, hintY, 1, 1);
      if (best > 90) {
        search(0, 0, 8, 2);
        search(dx, dy, 1, 1);
        // Repeated edges can make an even-grid search jump a full period.
        // Verify a distant winner against odd-pixel offsets near the origin.
        if (best > 90 && (Math.abs(dx) > 4 || Math.abs(dy) > 4))
          search(0, 0, 3, 1);
      }
      if (best < 300) {
        hintX = dx;
        hintY = dy;
      }
      if (best > 600) continue;
      // Refine each integer match using the two frames' spatial gradients.
      // This keeps fractional motion on slow pans instead of snapping to zero.
      let xx = 0,
        xy = 0,
        yy = 0,
        xt = 0,
        yt = 0;
      const off = (dy + baseY) * w + dx + baseX;
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++) {
          const m = i + j * w + k,
            n = m + off;
          const gx = a[m + 1] - a[m - 1] + b[n + 1] - b[n - 1];
          const gy = a[m + w] - a[m - w] + b[n + w] - b[n - w];
          const dt = 4 * (a[m] - b[n]);
          xx += gx * gx;
          xy += gx * gy;
          yy += gy * gy;
          xt += gx * dt;
          yt += gy * dt;
        }
      const det = xx * yy - xy * xy;
      if (det < 1e-4 * (xx + yy) ** 2 || !det) continue;
      // Sparse Lucas–Kanade flow seeded by the integer block match.
      // Refine both directions with the same tensor so that sampling blur
      // on either frame does not systematically bias the displacement.
      let u = (xt * yy - yt * xy) / det;
      let v = (yt * xx - xt * xy) / det;
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      let error = 0;
      for (let pass = 0; pass < 3 && u * u + v * v > 0.0001; pass++) {
        const sx = u < 0 ? -1 : 1, sy = v < 0 ? -w : w;
        const fx = Math.abs(u), fy = Math.abs(v);
        const c00 = (1 - fx) * (1 - fy), c10 = fx * (1 - fy);
        const c01 = (1 - fx) * fy, c11 = fx * fy;
        xt = yt = error = 0;
        for (let j = -3; j <= 3; j++) {
          const row = i + j * w;
          for (let k = -3; k <= 3; k++) {
            const m = row + k, n = m + off;
            const forward = a[m] - (c00 * b[n] + c10 * b[n + sx] +
              c01 * b[n + sy] + c11 * b[n + sx + sy]);
            const backward = c00 * a[m] + c10 * a[m - sx] +
              c01 * a[m - sy] + c11 * a[m - sx - sy] - b[n];
            const dt = 2 * (forward + backward);
            xt += (a[m + 1] - a[m - 1] + b[n + 1] - b[n - 1]) * dt;
            yt += (a[m + w] - a[m - w] + b[n + w] - b[n - w]) * dt;
            error += Math.abs(forward) + Math.abs(backward);
          }
        }
        const du = (xt * yy - yt * xy) / det;
        const dv = (yt * xx - xt * xy) / det;
        u += du;
        v += dv;
        if (Math.abs(u) > 1 || Math.abs(v) > 1 || du * du + dv * dv < 0.000025) break;
      }
      // Reject diverging or occluded patches before fitting camera motion.
      if (Math.abs(u) > 1 || Math.abs(v) > 1 || error > 2 * 49 * 24) continue;
      matches.push([x - w / 2, y - h / 2, dx + u, dy + v]);
    }
  if (matches.length < 4) return null;
  const median = (arr) => arr.sort((a, b) => a - b)[arr.length >> 1];
  let u = median(matches.map((m) => m[2])),
    v = median(matches.map((m) => m[3])),
    r = 0, scale=0;
  for (const limit of (smooth?[8,4,2,1.6]:[4, 2.5, 1.6])) {
    let n = 0,
      count = 0,
      X = 0,
      Y = 0,
      U = 0,
      V = 0,
      L = 0,
      R = 0, S=0;
    for (const [x, y, dx, dy] of matches) {
      const residual = (dx - u + r * y-scale*x) ** 2 + (dy - v - r * x-scale*y) ** 2;
      if (residual > limit ** 2) continue;
      // Favour central details, but keep independent peripheral support for rotation.
      const central = 1 + 3 / (1 + 32 * ((x / w) ** 2 + (y / h) ** 2));
      // Once aligned, reduce the influence of independently moving features.
      const weight = limit === 1.6 && residual > 0.09
        ? central * 0.09 / residual : central;
      count++;
      n += weight;
      X += weight * x;
      Y += weight * y;
      U += weight * dx;
      V += weight * dy;
      L += weight * (x * x + y * y);
      R += weight * (x * dy - y * dx);
      if(smooth) S+=weight*(x*dx+y*dy);
    }
    if (count < Math.max(4, matches.length * 0.22)) return null;
    r = (R - (X * V - Y * U) / n) / Math.max(1, L - (X * X + Y * Y) / n);
    // Model optical zoom as radial flow, not translation or a failed match.
    if(smooth)scale=(S-(X*U+Y*V)/n)/Math.max(1,L-(X*X+Y*Y)/n);
    u = (U + r * Y-scale*X) / n;
    v = (V - r * X-scale*Y) / n;
  }
  return [(u + baseX) / w, (v + baseY) / h, r];
}
// For sustained fast pans, follow a shorter trajectory. Reflect samples
// about the shot boundaries to retain the intended entry and exit framing.
function panTarget(data, i, steps, offset) {
  const [t, x, y, , , cut] = data[i];
  // Reject oscillation even when the short window sees only half a cycle.
  let a = i, b = i, distance = 0, peak = 0;
  while (a && data[a-1][5] === cut && t - data[a-1][0] < 1.4) a--;
  while (b+1 < data.length && data[b+1][5] === cut && data[b+1][0] - t < 1.4) b++;
  const span = Math.hypot(data[b][1] - data[a][1], data[b][2] - data[a][2]);
  if (span < 0.1) return null;
  for (let j = a + 1; j <= b; j++) {
    const p = data[j], q = data[j-1];
    const delta = steps[j - offset];
    distance += delta;
    const dt = Math.abs((p[0] + q[0]) / 2 - t);
    if (dt < 0.8) peak = Math.max(peak, delta / Math.max(0.001, p[0]-q[0]) * (1 - (dt/0.8)**2)**2);
  }
  const smooth = value => value <= 0 ? 0 : value >= 1 ? 1 : value * value * (3 - 2 * value);
  const mix = smooth((span - 0.1) / 0.13) * smooth((span / distance - 0.4) / 0.3) * smooth((peak - 0.25) / 0.8);
  if (!mix) return null;
  const window = 0.32;
  let left = i, right = i;
  while (left && data[left - 1][5] === cut && t - data[left - 1][0] < window) left--;
  while (right + 1 < data.length && data[right + 1][5] === cut && data[right + 1][0] - t < window) right++;
  let X = 0, Y = 0, W = 0;
  function add(time, u, v) {
    const d = Math.abs(time - t) / window;
    if (d >= 1) return;
    const weight = (1 - d * d) ** 2;
    W += weight;
    X += (u - x) * weight;
    Y += (v - y) * weight;
  }
  for (let j = left; j <= right; j++) {
    const [time, u, v] = data[j];
    add(time, u, v);
    if (j > left) {
      add(2 * data[left][0] - time, 2 * data[left][1] - u, 2 * data[left][2] - v);
    }
    if (j < right) add(2 * data[right][0] - time, 2 * data[right][1] - u, 2 * data[right][2] - v);
  }
  return [X / W, Y / W, mix];
}

// Smooth the intended camera trajectory, never the inverse correction itself.
// A local linear fit retains pan speed even at the first and last frame.
const settle = 0.145;
function radiusFor(s) {
  return [0.65, 0.22, 1.55, s.radius, 0.375][s.profile];
}
export function motionLookAhead(s) {
  return radiusFor(s) + (s.profile === 2 ? settle : 0);
}
function smoothTarget(targets, i, axis) {
  const row = targets[i];
  let w=0, t=0, tt=0, v=0, tv=0;
  for (const dir of [-1,1]) {
    for (let j=i+(dir>0?1:0); targets[j]; j+=dir) {
      const other=targets[j], dt=(other[0]-row[0])/settle;
      if (other[4]!==row[4] || Math.abs(dt)>=1) break;
      const weight=(1-dt*dt)**2, delta=other[axis]-row[axis];
      w+=weight;
      t+=weight*dt;
      tt+=weight*dt*dt;
      v+=weight*delta;
      tv+=weight*dt*delta;
    }
  }
  const det=w*tt-t*t;
  return row[axis]+(det>1e-9 ? (v*tt-tv*t)/det : 0);
}

export function pathFor(data, s, aspect, path = []) {
  // Smooth supplies the pan-preserving offsets. Apply the same axis,
  // anchor, readout and framing controls as the other profiles below.
  const smooth = s.profile === 4 ? smoothPath(data,aspect,[]) : null;
  if (smooth) path.length = 0;
  const radius = radiusFor(s);
  const reserve = (s.zoom ?? 200) / 100;
  const maxZoom = Math.max(reserve, [1.6, 2.5, 4][s.limit]);
  // Only the final smoothing window changes when frames are appended.
  const smoothing = s.profile === 2 ? settle : 0;
  const edge = path.length ? path[path.length - 1][0] - radius - smoothing : 0;
  while (path.length && path[path.length - 1][0] >= edge) path.pop();
  // Overlapping windows share the same per-frame residual and travel.
  // For progressive analysis only prepare the tail and its left neighbours.
  let begin = path.length;
  while (begin && data[path.length] && data[path.length][0]-data[begin-1][0] < smoothing) begin--;
  const targets = [];
  let offset = begin, residuals, steps;
  if (s.profile === 2 && offset < data.length) {
    const first = data[offset][0];
    while (offset && first - data[offset-1][0] < radius) offset--;
    residuals = new Float64Array(data.length - offset);
    steps = new Float64Array(data.length - offset);
    for (let j = Math.max(1, offset); j < data.length; j++) {
      const prev = data[j-1], p = data[j], next = data[j+1];
      if (prev[5] !== p[5]) continue;
      steps[j-offset] = Math.hypot(p[1]-prev[1], p[2]-prev[2]);
      if (!next || next[5] !== p[5]) continue;
      const q = (p[0]-prev[0]) / Math.max(0.001, next[0]-prev[0]);
      const ex = p[1]-prev[1] - (next[1]-prev[1])*q;
      const ey = p[2]-prev[2] - (next[2]-prev[2])*q;
      residuals[j-offset] = ex*ex + ey*ey;
    }
  }
  // Decide once per shot and per axis. A vertical tilt should not
  // unlock the horizontal centre. Avoid rapidly varying frame weights.
  let anchor, anchorEnd = 0;
  for (let i = begin; i < data.length; i++) {
    if (s.subjectLock && s.move && i >= anchorEnd) {
      let first = i;
      while (first && data[first-1][5] === data[i][5]) first--;
      anchorEnd = i + 1;
      while (anchorEnd < data.length && data[anchorEnd][5] === data[i][5]) anchorEnd++;
      anchor = [1,2].map(axis => {
        let low = Infinity, high = -Infinity, sum = 0;
        for (let j = first; j < anchorEnd; j++) {
          const value = data[j][axis];
          low = Math.min(low, value);
          high = Math.max(high, value);
          sum += value;
        }
        const fade = Math.min(1, Math.max(0, (0.15 - (high-low)) / 0.075));
        return {centre:sum/(anchorEnd-first), weight:fade*fade*(3-2*fade)};
      });
    }
    const [t, x, y, r, , cut] = data[i];
    let velocity = 0,
      velocityWeight = 0,
      measuredWeight = 0,
      motionEnergy = 0,
      dtSum = 0,
      dtSquared = 0,
      dtX = 0,
      dtY = 0,
      dtR = 0,
      localDt = 0,
      localX = 0,
      localY = 0,
      localR = 0,
      X = 0,
      Y = 0,
      R = 0,
      W = 0;
    // Include neighbouring samples even at 24 fps. A fixed 52 ms window
    // leaves the rolling-shutter estimate dominated by a single frame.
    const interval = data[i - 1]?.[5] === cut ? t - data[i - 1][0]
      : data[i + 1]?.[5] === cut ? data[i + 1][0] - t : 0;
    const windowSize = s.profile === 2 ? Math.max(0.052, Math.min(0.125, 3 * interval)) : 0.1;
    for (const dir of [-1, 1])
      for (let j = i + (dir === 1 ? 1 : 0); data[j]; j += dir) {
        const [time, u, v, a] = data[j],
          d = Math.abs(time - t) / radius;
        if (d >= 1 || data[j][5] !== cut) break;
        // A raw single-frame velocity makes rolling-shutter shear oscillate
        // on alternating shakes. Smooth it locally without crossing cuts.
        const dt = Math.abs(time - t);
        if (dt < windowSize) {
          const localWeight = (1 - (dt / windowSize) ** 2) ** 2;
          localDt += localWeight * (time - t);
          // Velocity belongs to the preceding frame pair. A shot's first
          // sample has no measurement, even when the camera is already moving.
          if (j && data[j-1][5] === cut) {
            velocity += data[j][4] * localWeight;
            measuredWeight += localWeight;
          }
          velocityWeight += localWeight;
          localX += localWeight * (u - x);
          localY += localWeight * (v - y);
          localR += localWeight * (a - r);
        }
        const weight = (1 - d * d) ** 2;
        if (residuals && dt < 1.5) motionEnergy += weight * residuals[j-offset];
        dtSum += weight * (time - t);
        dtSquared += weight * (time - t) ** 2;
        dtX += weight * (time - t) * (u - x);
        dtY += weight * (time - t) * (v - y);
        dtR += weight * (time - t) * (a - r);
        X += weight * (u - x);
        Y += weight * (v - y);
        R += weight * (a - r);
        W += weight;
      }
    // Avoid steering the crop with subpixel tracking noise on steady shots.
    // Large excursions retain full correction, including alternating shake.
    const noise = Math.hypot(localX, localY, localR * 0.5) / velocityWeight;
    const blend = 1 / (1 + (noise / 0.002) ** 4) / velocityWeight;
    if (s.profile === 2) {
      // Fit the velocity of the camera across the shot. Preserve a constant
      // pan, but damp small reversals on both axes and in roll.
      const det = W * dtSquared - dtSum * dtSum;
      const steady = 1 / (1 + (motionEnergy / W / 0.0000005) ** 2);
      const fit = (offset, moment, local, damping = 0.26) => {
        const line =
          det > 1e-9 ? (offset * dtSquared - dtSum * moment) / det : 0;
        // Remove high-frequency estimator noise without slowing a linear pan
        // where the short window is asymmetric at the beginning or end.
        const slope = det > 1e-9 ? (W * moment - dtSum * offset) / det : 0;
        return (
          (1 - steady) * (offset / W - 0.1 * blend * local) +
          steady * (line - damping * blend * (local - slope * localDt))
        );
      };
      // Keep less short-window lateral motion on steady shots.
      X = fit(X, dtX, localX, 0.12);
      Y = fit(Y, dtY, localY);
      R = fit(R, dtR, localR);
      const pan = panTarget(data, i, steps, offset);
      if (pan) {
        X += (pan[0] - X) * pan[2];
        Y += (pan[1] - Y) * pan[2];
      }
      W = 1;
      localX = localY = localR = 0;
    }
    const angle = s.rotate ? (smooth ? smooth[i][3] : R / W - blend * localR) : 0;
    const pivotX = data[i][6] ?? 0,
      pivotY = data[i][7] ?? 0;
    // Rotate around the tracked subject rather than moving it in an arc.
    let dx = s.move ? X / W - blend * localX + (angle * pivotY) / aspect : 0;
    let dy = s.move ? Y / W - blend * localY - angle * pivotX * aspect : 0;
    if (smooth) {
      dx = s.move ? smooth[i][1] : 0;
      dy = s.move ? smooth[i][2] : 0;
    }
    if (anchor) {
      dx += (anchor[0].centre - x - dx) * anchor[0].weight;
      dy += (anchor[1].centre - y - dy) * anchor[1].weight;
    }
    const skew = s.rolling && measuredWeight > 0
      ? (-velocity / measuredWeight) * s.readout * 0.001
      : 0;
    targets.push([t,x+dx,y+dy,r+angle,cut,skew,dx,dy,angle]);
  }
  for (let i=path.length; i<data.length; i++) {
    const j=i-begin;
    const [t,x,y,r,,cut]=data[i];
    const [,,,,,skew,rawX,rawY,rawAngle]=targets[j];
    const dx=smoothing && s.move ? smoothTarget(targets,j,1)-x : rawX;
    const dy=smoothing && s.move ? smoothTarget(targets,j,2)-y : rawY;
    const angle=smoothing && s.rotate ? smoothTarget(targets,j,3)-r : rawAngle;
    // Bound both axes after inverse rotation and shear. Leave room for
    // translation before attenuating the motion correction.
    const horizontal = 2 * Math.abs(dx),
      vertical = 2 * Math.abs(dy);
    const extraY = Math.abs(angle) * aspect * (1 + horizontal);
    const extraX =
      (Math.abs(angle) / aspect) * (1 + vertical) +
      Math.abs(skew) * (1 + vertical + extraY);
    const margin = Math.max(horizontal + extraX, vertical + extraY);
    const k = Math.min(1, (1 - 1 / maxZoom) / Math.max(1e-6, margin));
    const crop = 1 / (1 - margin * k);
    path.push([t, dx * k, dy * k, angle * k, skew * k, crop, cut, crop, crop, smooth ? 125 : s.profile === 2 ? 35 : 0]);
  }
  // In Auto, anticipate peaks and relax slowly afterwards. Work in
  // log zoom for a constant relative speed, never crossing a scene cut.
  // A fixed minimum retains the previous locked framing for manual presets.
  // Anticipate sudden jolts and release more slowly to avoid zoom pumping.
  // Manual presets retain their fixed framing.
  const slope = reserve === 1 ? 0.055 : 0;
  const release = reserve === 1 ? 0.038 : 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i], prev = path[i - 1];
    p[8] = p[7];
    if (prev && prev[6] === p[6])
      p[8] = Math.max(p[8], prev[8] * Math.exp(-release * (p[0] - prev[0])));
  }
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i], next = path[i + 1];
    if (next && next[6] === p[6])
      p[8] = Math.max(p[8], next[8] * Math.exp(-slope * (next[0] - p[0])));
    p[5] = Math.max(p[8], s.move || s.rotate || s.rolling ? reserve : 1);
  }
  return path;
}
export function sample(path, t, power = 100) {
  const [time, x, y, a, k, z, , , required = 1, response = 0] = interpolate(path, t);
  // Increase correction quickly, without overshooting the smoothed path.
  // In Cinematic, suppress rapid shake early without forcing extra zoom.
  // Preserve the original response for other profiles and both endpoints.
  const strength = power / 100;
  const gain = 1 - (1 - strength) ** 2 / (1 + response * strength ** 2);
  return [
    time,
    x * gain,
    y * gain,
    a * gain,
    k * gain,
    // Scale the requested crop linearly, with extra room only when necessary.
    Math.max(1 + ((z - 1) * power) / 100, 1 / (1 - (1 - 1 / required) * gain)),
  ];
}
function interpolate(path, t) {
  if (!path.length) return [t, 0, 0, 0, 0, 1];
  let lo = 0,
    hi = path.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (path[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = path[lo],
    b = path[hi];
  if (!b || b[6] !== a[6]) return a;
  const f = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1)));
  return a.map((v, i) => v + (b[i] - v) * f);
}
export function needsFill(p, w, h) {
  const [, x, y, a, k, z] = p;
  // Bound inverse-transformed corners. Most frames are fully covered by the crop.
  const cos = Math.abs(Math.cos(a)),
    sin = Math.abs(Math.sin(a));
  const halfW = w * (0.5 / z + Math.abs(x)),
    halfH = h * (0.5 / z + Math.abs(y));
  const maxY = sin * halfW + cos * halfH;
  return maxY > h / 2 ||
    cos * halfW + sin * halfH + Math.abs((k * w) / h) * maxY > w / 2;
}
export function paint(ctx, src, p, fill) {
  const { width: w, height: h } = ctx.canvas;
  const [, x, y, a, k, z] = p;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const exposed = needsFill(p, w, h);
  if (exposed || z <= 1 || typeof src.draw !== "function") {
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.translate(w / 2, h / 2);
  ctx.scale(z, z);
  ctx.translate(x * w, y * h);
  ctx.rotate(a);
  ctx.transform(1, 0, (k * w) / h, 1, 0, 0);
  ctx.translate(-w / 2, -h / 2);
  if (fill && exposed) {
    const padX = Math.ceil(
        Math.abs(x * w) + Math.abs(a * h) + Math.abs(k * w) + 2,
      ),
      padY = Math.ceil(Math.abs(y * h) + Math.abs(a * w) + 2);
    const sw = src.displayWidth || src.videoWidth || src.width,
      sh = src.displayHeight || src.videoHeight || src.height;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1]) {
        if (!i && !j) continue;
        const region = [
          i > 0 ? sw - 1 : 0,
          j > 0 ? sh - 1 : 0,
          i ? 1 : sw,
          j ? 1 : sh,
          i < 0 ? -padX : i * w,
          j < 0 ? -padY : j * h,
          i ? padX + 1 : w,
          j ? padY + 1 : h,
        ];
        if (typeof src.draw === "function") src.draw(ctx, ...region);
        else ctx.drawImage(src, ...region);
      }
  }
  if (typeof src.draw === "function") src.draw(ctx, 0, 0, w, h);
  else ctx.drawImage(src, 0, 0, w, h);
  ctx.resetTransform();
}

// Register to a persistent central patch instead of integrating small flow
// errors indefinitely. The inter-frame estimate predicts the search position.
export function centerTracker(w, h) {
  // The anchor gradients stay fixed for every refinement until reset.
  // Store only strong points in scan order, reusing the same allocation.
  const left = Math.floor(w * 0.28), top = Math.floor(h * 0.36);
  const cols = Math.ceil((w * 0.72 - left) / 2);
  const rows = Math.ceil((h * 0.64 - top) / 2);
  const points = new Float32Array(cols * rows * 7);
  // Balance the 4x3 anchor regions so one highly textured patch cannot
  // dominate the fit. Keep sparse regions at their original confidence.
  const density = new Uint32Array(12);
  const regions = new Uint8Array(cols * rows);
  const confidence = new Float32Array(cols * rows);
  let used, ox, oy, oa;
  function reset(gray, x, y, r = 0) {
    used = 0;
    density.fill(0);
    for (let j = top; j < h * 0.64; j += 2) {
      for (let k = left; k < w * 0.72; k += 2) {
        const i = j * w + k;
        const gx = (gray[i + 1] - gray[i - 1]) * 0.5;
        const gy = (gray[i + w] - gray[i - w]) * 0.5;
        if (gx * gx + gy * gy < 100) continue;
        const X = k - w / 2, Y = j - h / 2;
        const cell = Math.floor((j - top) * 1.5 / rows) * 4 + Math.floor((k - left) * 2 / cols);
        regions[used / 7] = cell;
        density[cell]++;
        points[used++] = i;
        points[used++] = gray[i];
        points[used++] = X;
        points[used++] = Y;
        points[used++] = gx;
        points[used++] = gy;
        points[used++] = gy * X - gx * Y;
      }
    }
    const cap = Math.max(32, used / 42);
    for (let i = 0; i < used / 7; i++)
      confidence[i] = Math.min(1, Math.sqrt(cap / density[regions[i]]));
    ox = x;
    oy = y;
    oa = r;
    return [x, y, r, 0, 0];
  }
  function follow(gray, x, y, r = 0) {
    const px = (x - ox) * w,
      py = (y - oy) * h;
    let u = px,
      v = py,
      angle = r - oa;
    if (
      Math.abs(u) > w * 0.25 ||
      Math.abs(v) > h * 0.28 ||
      Math.abs(angle) > 0.1
    )
      return reset(gray, x, y, r);
    for (let pass = 0; pass < 5; pass++) {
      let xx = 0,
        xy = 0,
        yy = 0,
        tx = 0,
        ty = 0,
        xr = 0,
        yr = 0,
        rr = 0,
        tr = 0,
        n = 0;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      for (let q = 0; q < used; q += 7) {
        const i = points[q], X = points[q + 2], Y = points[q + 3];
        const gx = points[q + 4], gy = points[q + 5], gr = points[q + 6];
        const du = u + (c - 1) * X - s * Y,
          dv = v + s * X + (c - 1) * Y;
        const ix = Math.floor(du),
          iy = Math.floor(dv),
          fx = du - ix,
          fy = dv - iy,
          m = i + iy * w + ix;
        const b =
          (1 - fy) * ((1 - fx) * gray[m] + fx * gray[m + 1]) +
          fy * ((1 - fx) * gray[m + w] + fx * gray[m + w + 1]);
        const err = points[q + 1] - b,
          weight = confidence[q / 7] / (1 + (err / 20) ** 2);
        n += weight;
        xx += weight * gx * gx;
        xy += weight * gx * gy;
        yy += weight * gy * gy;
        xr += weight * gx * gr;
        yr += weight * gy * gr;
        rr += weight * gr * gr;
        tx += weight * gx * err;
        ty += weight * gy * err;
        tr += weight * gr * err;
      }
      // Eliminate translation before solving for the angular increment.
      const det = xx * yy - xy * xy;
      if (n < 30 || det < 0.005 * (xx + yy) ** 2) return reset(gray, x, y, r);
      const ax = (tx * yy - ty * xy) / det,
        ay = (ty * xx - tx * xy) / det;
      const bx = (xr * yy - yr * xy) / det,
        by = (yr * xx - xr * xy) / det;
      const denom = rr - xr * bx - yr * by;
      const da = denom > rr * 0.05 ? (tr - xr * ax - yr * ay) / denom : 0;
      const dx = ax - bx * da,
        dy = ay - by * da;
      u += c * dx - s * dy;
      v += s * dx + c * dy;
      angle += da;
      if (Math.hypot(u - px, v - py) > 1.6 || Math.abs(angle + oa - r) > 0.018)
        return reset(gray, x, y, r);
      if (dx * dx + dy * dy + da * da * 1000 < 0.000025) break;
    }
    return [ox + u / w, oy + v / h, oa + angle, u / w, v / h];
  }
  return { reset, follow };
}
