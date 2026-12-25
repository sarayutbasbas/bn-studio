import { gpuSearch } from "./gpu-search.js";
import { prepareVideo } from "./direct-avc.js";
import { entries, lookup, storeAnalysis, pack, unpack } from "./analysis-cache.js";
import { sceneChanged } from "./scene.js";
import { Input, BlobSource, ALL_FORMATS, VideoSampleSink } from "mediabunny";
import { estimate, centerTracker } from "./motion.js";
// Verify every byte before reusing persistent motion data.
async function signature(file) {
  if (!crypto.subtle || file.size > 512 * 1024 * 1024) return null;
  const parts = [],
    step = 4 * 1024 * 1024;
  // Overlap one file read with hashing. Keep byte coverage and key order
  // identical to existing cache entries, with at most two chunks in flight.
  let bytes = await file.slice(0, step).arrayBuffer();
  for (let i = step; bytes; i += step) {
    const [hash, next] = await Promise.all([
      crypto.subtle.digest("SHA-256", bytes),
      i < file.size ? file.slice(i, i + step).arrayBuffer() : null,
    ]);
    parts.push(new Uint8Array(hash).join(","));
    bytes = next;
  }
  return parts.join(";");
}
onmessage = async ({ data: { file, duration, start, ranges, profile, scrubBudget = 24 * 1024 ** 2 } }) => {
  let input;
  try {
    const eligible = !ranges && !!crypto.subtle && file.size <= 512 * 1024 * 1024;
    const key = eligible ? signature(file).then(key=>key&&profile===4?"smooth1:"+key:key).catch(() => null) : null;
    let cached;
    postMessage({ fresh: true });
    if (eligible) {
      try {
        const index = await entries();
        if (index.some(row => row.size === file.size)) {
          const hash = await key;
          const saved = hash && await lookup(hash);
          if (saved && saved.clip.start === start && saved.clip.duration === duration && saved.clip.key === hash) {
            const stride = Math.max(1, Math.ceil(saved.frames.length * (saved.frames[0]?.rgb.byteLength || 0) * 4 / (3 * scrubBudget)));
            for (let i = 0; i < saved.frames.length; i += stride) {
              const packed = saved.frames[i];
              const tile = unpack(packed);
              postMessage(tile, [tile.scrub.data.buffer]);
            }
            cached = saved.clip;
          }
        }
      } catch { /* Storage may be blocked or unavailable. Analyze locally. */ }
    }
    if (cached) {
      for (const tile of cached.tiles) postMessage(tile);
      postMessage({ batch: cached.rows, times: cached.times, cacheBytes: cached.cacheBytes,
        decodedCount: cached.decodedCount, key:cached.key, done: true, t: duration, restored: true });
      return;
    }
    const frames = [];
    const times = [];
    let decodedCount = 0;
    const rows = [],
      tiles = [];
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    await prepareVideo(track);
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight(),
      detail = Math.max(width, height) >= 3000 ? 4 : 1,
      scale = (240 * detail) / Math.max(width, height);
    const w = Math.round(width * scale),
      h = Math.round(height * scale);
    const sink = new VideoSampleSink(track);
    const small = new OffscreenCanvas(w * 2, h * 2).getContext("2d", {
      alpha: false,
    });
    // Change scale only between pairs. Re-sample the shared boundary frame
    // at the new size so a scale change cannot look like camera movement.
    function level(width, height) {
      const ctx = new OffscreenCanvas(width, height).getContext("2d", {
        alpha: false, willReadFrequently: detail === 1,
      });
      const size = width * height;
      return { width, height, ctx, tracker: centerTracker(width, height),
        buffers: [new Uint8Array(size), new Uint8Array(size)] };
    }
    const maxTiles = Math.max(1, Math.min(360, Math.floor(scrubBudget / (4 * Math.ceil(w/detail) * Math.ceil(h/detail)))));
    const search = gpuSearch();
    const full = level(w, h);
    let active = full, reduced, steady = 0;
    const shift = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1 ? 0 : 8;
    function readFrame({ ctx, width, height, buffers }, previous) {
      ctx.drawImage(small.canvas, 0, 0, width, height);
      const image = ctx.getImageData(0, 0, width, height);
      const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, width * height);
      const gray = previous === buffers[0] ? buffers[1] : buffers[0];
      for (let i = 0; i < gray.length; i++) {
        const rgb = pixels[i] >>> shift;
        gray[i] = ((rgb & 255) + ((rgb >>> 7) & 510) + ((rgb >>> 16) & 255)) >> 2;
      }
      return { image, gray };
    }
    // Keep the timeline cache small even when matching 4K footage.
    const proxy =
      detail > 1
        ? new OffscreenCanvas(
            Math.round(w / detail),
            Math.round(h / detail),
          ).getContext("2d", { willReadFrequently: true })
        : null;
    let prev,
      last = -1,
      cut = 0,
      x = 0,
      y = 0,
      r = 0,
      batch = [],
      nextScrub = 0,
      next = 0;
    async function* selectedFrames() {
      if (!ranges) return yield* sink.samples();
      for (const {from, to} of ranges) {
        prev = null;
        last = -1;
        nextScrub = from;
        next = Math.ceil(from * 16 / duration) * duration / 16;
        yield* sink.samples(from ? start + from : undefined, start + to);
      }
    }
    for await (const frame of selectedFrames()) {
      const t = frame.timestamp - start;
      if (t < -1e-6) {
        frame.close();
        continue;
      }
      if (t >= duration) {
        frame.close();
        break;
      }
      decodedCount++;
      if (times.length < 601) times.push(t);
      try {
        if (t - last < 1 / 65) continue;
        frame.draw(small, 0, 0, w * 2, h * 2);
      } finally {
        frame.close();
      }
      const { image, gray } = readFrame(active, prev);
      const { tracker, width: aw, height: ah } = active;
      let d = prev && estimate(prev, gray, aw, ah, search,profile===4);
      // A local match (e.g. a static overlay) may survive a hard cut.
      if (d && sceneChanged(prev, gray, aw, ah, d)) d = null;
      let pivotX = 0,
        pivotY = 0;
      if (!d) {
        cut++;
        x = y = r = 0;
        tracker.reset(gray, x, y);
      } else {
        [x, y, r, pivotX, pivotY] = profile===4 ? [x+d[0],y+d[1],r+d[2],0,0] : tracker.follow(
          gray,
          x + d[0],
          y + d[1],
          r + d[2],
        );
      }
      batch.push([t, x, y, r, d ? d[0] / (t - last) : 0, cut, pivotX, pivotY]);
      if (rows.length <= 30000) rows.push(batch[batch.length - 1]);
      // Short clips retain every frame up to 60 fps. Bound the cache to
      // 360 small tiles and share the scaled image with the timeline.
      if (t >= nextScrub || t >= next) {
        let preview = image;
        if (proxy) {
          const {width, height} = proxy.canvas;
          proxy.drawImage(active.ctx.canvas, 0, 0, width, height);
          preview = proxy.getImageData(0, 0, width, height);
        }
        if (t >= next) {
          const tile = {thumb: preview, t};
          tiles.push(tile);
          postMessage(tile);
          next += duration / 16;
        }
        if (t >= nextScrub) {
          // The main thread owns scrub frames. Only retain the 16 thumbnails here.
          if (eligible) frames.push(pack(preview, t));
          const shared = tiles.at(-1)?.thumb === preview;
          postMessage({scrub: preview, t}, shared ? [] : [preview.data.buffer]);
          nextScrub = t + Math.max(duration / maxTiles, 1 / 60) - 0.0001;
        }
      }
      if (batch.length >= 8) {
        postMessage({ batch, t });
        batch = [];
      }
      prev = gray;
      if (detail > 1 && Math.min(w, h) >= 256) {
        // Require sustained subpixel motion to downshift. Return immediately
        // on a cut, lost match, or significant translation/rotation.
        const movement = d ? Math.hypot(d[0] * w, d[1] * h, d[2] * 480) : Infinity;
        steady = movement < 0.10 ? steady + 1 : 0;
        let target = active;
        if (active === full && steady >= 30) {
          reduced ??= level(Math.round(w / 2), Math.round(h / 2));
          target = reduced;
        } else if (movement > 0.45) target = full;
        if (active !== target) {
          active = target;
          prev = readFrame(active, null).gray;
          active.tracker.reset(prev, x, y, r);
          steady = 0;
        }
      }
      last = t;
    }
    if (!prev) throw Error("ไม่มีเฟรมวิดีโอ");
    const hash = await key;
    if (hash && rows.length <= 30000) {
      let cacheBytes = times.length * 8;
      for (const tile of tiles) cacheBytes += tile.thumb.data.byteLength;
      for (const row of rows) cacheBytes += row.length * 8;
      cached = { key: hash, size: file.size, start, duration, tiles, rows, times, decodedCount, cacheBytes };
      try { await storeAnalysis(cached, frames); }
      catch { /* A full disk must not prevent editing. */ }
    }
    postMessage({ batch, times, decodedCount, key:hash, cacheBytes: cached?.cacheBytes ?? 0, done: true, t: duration });
  } catch (e) {
    postMessage({ error: e.message });
  } finally {
    input?.dispose();
  }
};
