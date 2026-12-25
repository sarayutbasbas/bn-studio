import { bounds } from "./geometry";
// Only the first adjustable patch has a stable input. Later strokes can
// sample its output, so they must be replayed after every adjustment.
const prepared = new WeakMap<OffscreenCanvas,{
  spot:any; apply:(spot:any)=>void;
}>();
// Work only on the rectangle covered by each stroke.
export function retouch(ctx, img, a, stableInput?:OffscreenCanvas) {
  const current = bounds(a, img);
  for (const s of a.spots || []) {
    const input=stableInput;
    stableInput=undefined;
    const saved=input && prepared.get(input);
    const old=saved?.spot;
    if(saved && old.path===s.path && old.to===s.to && old.from===s.from &&
       old.frame===s.frame && old.radius===s.radius && old.mode===s.mode){
      saved.apply(s);
      continue;
    }
    const base = s.frame ? bounds(s.frame, img) : current;
    const map = current.matrix.multiply(base.matrix.inverse());
    const toPixel = ([x, y]) =>
      map.transformPoint({ x: x * base.w, y: y * base.h });
    const points = (s.path || [s.to]).map(toPixel),
      origin = toPixel(s.from || s.to);
    const r = Math.max(
      1,
      Math.round(
        (s.radius * Math.min(base.w, base.h) * Math.hypot(map.a, map.b)) / 200,
      ),
    );
    const pad = Math.ceil(r * 1.4) + 2;
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const x = Math.max(0, Math.floor(Math.min(...xs)) - pad),
      y = Math.max(0, Math.floor(Math.min(...ys)) - pad);
    const w = Math.min(current.w, Math.ceil(Math.max(...xs)) + pad) - x,
      h = Math.min(current.h, Math.ceil(Math.max(...ys)) + pad) - y;
    if (w <= 0 || h <= 0) continue;
    const patch = new OffscreenCanvas(w, h),
      c = patch.getContext("2d", { willReadFrequently: true })!;
    c.strokeStyle = "white";
    c.lineJoin = c.lineCap = "round";
    c.lineWidth = 2 * r;
    c.beginPath();
    for (const p of points) c.lineTo(p.x - x, p.y - y);
    c.lineTo(points.at(-1).x - x + 0.01, points.at(-1).y - y);
    c.stroke();
    const mask = c.getImageData(0, 0, w, h).data;
    const target = ctx.getImageData(x, y, w, h),
      data = target.data;
    const dx = Math.round(origin.x - points[0].x),
      dy = Math.round(origin.y - points[0].y);
    const src =
      s.mode === "remove" ? null : ctx.getImageData(x + dx, y + dy, w, h).data;
    // Propagate the boundary inwards by distance, averaging known neighbours.
    const dist = new Int32Array(w * h),
      queue = new Int32Array(w * h);
    let end = 0;
    const delta = [0, 0, 0];
    let samples = 0;
    for (let i = 0; i < dist.length; i++) {
      if (!mask[4 * i + 3]) continue;
      dist[i] = -1;
      if (
        (i % w && !mask[(i - 1) * 4 + 3]) ||
        (i % w < w - 1 && !mask[(i + 1) * 4 + 3]) ||
        (i >= w && !mask[(i - w) * 4 + 3]) ||
        (i < dist.length - w && !mask[(i + w) * 4 + 3])
      ) {
        queue[end++] = i;
        dist[i] = 1;
        if (src && src[i * 4 + 3]) {
          samples++;
          for (let k = 0; k < 3; k++)
            delta[k] += data[i * 4 + k] - src[i * 4 + k];
        }
      }
    }
    const sum=[0,0,0];
    const offsets=[-1,1,-w,w];
    const feather=Math.max(1,r*(s.soft??55)/100);
    const opacity=(s.strength??100)/100;
    for (let j = 0; j < end; j++) {
      const i=queue[j];
      let n=0;
      sum[0]=sum[1]=sum[2]=0;
      for (let dir=0;dir<4;dir++) {
        const t=i+offsets[dir];
        if (t < 0 || t >= dist.length || Math.abs((t % w) - (i % w)) > 1)
          continue;
        if (dist[t] === -1) {
          dist[t] = dist[i] + 1;
          queue[end++] = t;
        }
        if (dist[t] >= dist[i]) continue;
        n++;
        if (!src) for (let k = 0; k < 3; k++) sum[k] += data[t * 4 + k];
      }
      // Healing and cloning sample a fixed source, independent of edge softness.
      if(src)continue;
      const weight=Math.min(1,dist[i]/feather)*opacity;
      for(let k=0;k<3;k++){
        const t=i*4+k;
        data[t]+=(sum[k]/(n||1)-data[t])*weight;
      }
    }
    if(src){
      const original=input ? data.slice() : data;
      const correction=delta.map(v=>s.mode==="heal" ? v/(samples||1) : 0);
      function apply(spot){
        const feather=Math.max(1,r*(spot.soft??55)/100);
        const opacity=(spot.strength??100)/100;
        for(let j=0;j<end;j++){
          const i=queue[j], offset=i*4;
          if(!src[offset+3])continue;
          const weight=Math.min(1,dist[i]/feather)*opacity;
          for(let k=0;k<3;k++){
            const t=offset+k;
            data[t]=original[t]+(src[t]+correction[k]-original[t])*weight;
          }
        }
        ctx.putImageData(target,x,y);
      }
      if(input)prepared.set(input,{spot:s,apply});
      apply(s);
      continue;
    }
    ctx.putImageData(target, x, y);
  }
}
