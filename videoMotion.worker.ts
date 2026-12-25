import { gpuSearch } from "./stabilization/gpu-search.js";
import { defaults as motionDefaults } from "./stabilization/settings.js";
import { sceneChanged } from "./stabilization/scene.js";
import { estimate, centerTracker, pathFor } from "./stabilization/motion.js";
import { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } from "mediabunny";

// WebKit may expose the codec only to a native video element. Request one
// reduced frame at a time in presentation order, leaving matching in this worker.
async function* nativeFrames(track, w, h, start, duration, ranges, reset) {
  const times: number[] = [];
  for await (const packet of new EncodedPacketSink(track).packets(
    undefined,
    undefined,
    { metadataOnly: true },
  ))
    times.push(packet.timestamp);
  times.sort((a, b) => a - b);
  let last = -1,
    rangeIndex = 0;
  for (const timestamp of times) {
    const t = timestamp - start;
    if (t < 0 || t >= duration || t - last < 1 / 65) continue;
    if (ranges) {
      while (rangeIndex < ranges.length && t >= ranges[rangeIndex].to) {
        rangeIndex++;
        reset();
      }
      if (rangeIndex === ranges.length) break;
      if (t < ranges[rangeIndex].from) continue;
    }
    last = t;
    const image = await new Promise<ImageData>((resolve, reject) => {
      self.onmessage = ({ data }) =>
        data.image ? resolve(data.image) : reject(Error("อ่านเฟรมไม่ได้"));
      self.postMessage({
        request: Math.min(t + 0.001, (t + duration) / 2),
        w,
        h,
      });
    });
    yield {
      timestamp,
      draw(ctx, x, y, ...size: number[]) {
        ctx.putImageData(image, x, y);
      },
      close() {},
    };
  }
}

// StabilizingBN 1.0.82 analysis loop, without the separate timeline cache.
self.onmessage = async ({
  data: { file, duration, start, ranges, options, profile = motionDefaults.profile },
}) => {
  let input;
  try {
    const rows: number[][] = [];
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("ไม่พบวิดีโอ");
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight(),
      detail = Math.max(width, height) >= 3000 ? 4 : 1,
      scale = (240 * detail) / Math.max(width, height);
    const w = Math.round(width * scale),
      h = Math.round(height * scale);

    const small = new OffscreenCanvas(w * 2, h * 2).getContext("2d", {
      alpha: false,
    });
    // Change scale only between pairs. Re-sample the shared boundary frame
    // at the new size so a scale change cannot look like camera movement.
    function level(width, height) {
      const ctx = new OffscreenCanvas(width, height).getContext("2d", {
        alpha: false,
        willReadFrequently: detail === 1,
      });
      const size = width * height;
      return {
        width,
        height,
        ctx,
        tracker: centerTracker(width, height),
        buffers: [new Uint8Array(size), new Uint8Array(size)],
      };
    }
    const search = gpuSearch();
    const full = level(w, h);
    let active = full,
      reduced,
      steady = 0;
    const shift = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1 ? 0 : 8;
    function readFrame({ ctx, width, height, buffers }, previous) {
      ctx.drawImage(small.canvas, 0, 0, width, height);
      const image = ctx.getImageData(0, 0, width, height);
      const pixels = new Uint32Array(
        image.data.buffer,
        image.data.byteOffset,
        width * height,
      );
      const gray = previous === buffers[0] ? buffers[1] : buffers[0];
      for (let i = 0; i < gray.length; i++) {
        const rgb = pixels[i] >>> shift;
        gray[i] =
          ((rgb & 255) + ((rgb >>> 7) & 510) + ((rgb >>> 16) & 255)) >> 2;
      }
      return { image, gray };
    }
    let prev,
      last = -1,
      cut = 0,
      x = 0,
      y = 0,
      r = 0,
      progress = -1;
    async function* selectedFrames() {
      return yield* nativeFrames(
        track,
        w * 2,
        h * 2,
        start,
        duration,
        ranges,
        () => {
          prev = null;
          last = -1;
        },
      );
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

      try {
        if (t - last < 1 / 65) continue;
        frame.draw(small, 0, 0, w * 2, h * 2);
      } finally {
        frame.close();
      }
      const { gray } = readFrame(active, prev);
      const { tracker, width: aw, height: ah } = active;
      let d = prev && estimate(prev, gray, aw, ah, search, profile === 4);
      // A local match (e.g. a static overlay) may survive a hard cut.
      if (d && sceneChanged(prev, gray, aw, ah, d)) d = null;
      let pivotX = 0,
        pivotY = 0;
      if (!d) {
        cut++;
        x = y = r = 0;
        tracker.reset(gray, x, y);
      } else {
        [x, y, r, pivotX, pivotY] =
          profile === 4
            ? [x + d[0], y + d[1], r + d[2], 0, 0]
            : tracker.follow(gray, x + d[0], y + d[1], r + d[2]);
      }
      rows.push([t, x, y, r, d ? d[0] / (t - last) : 0, cut, pivotX, pivotY]);
      const n = Math.min(99, Math.floor((t * 100) / duration));
      if (n > progress || rows.length % 60 === 0)
        self.postMessage({ progress: (progress = n) });
      prev = gray;
      if (detail > 1 && Math.min(w, h) >= 256) {
        // Require sustained subpixel motion to downshift. Return immediately
        // on a cut, lost match, or significant translation/rotation.
        const movement = d
          ? Math.hypot(d[0] * w, d[1] * h, d[2] * 480)
          : Infinity;
        steady = movement < 0.1 ? steady + 1 : 0;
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
    if (rows.length < 2) throw Error("คลิปสั้นเกินไป");
    const path = pathFor(
      rows,
      { ...motionDefaults, ...options, profile, power: 100 },
      width / height,
    );
    self.postMessage({ path });
  } catch (e) {
    self.postMessage({ error: e.message });
  } finally {
    input?.dispose();
  }
};
