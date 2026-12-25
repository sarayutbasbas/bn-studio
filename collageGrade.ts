import { pipeline, gradeEdited, videoURL, type Grade } from "./videoGrade";
import { defaults } from "./engine";
import { bounds } from "./geometry";
import type { VideoSample } from "mediabunny";

export function visualGrade(p: { videoGrade?: Grade }, luts: Grade["cube"][]) {
  const g = p.videoGrade;
  if (
    !g ||
    !gradeEdited({
      ...g,
      muted: false,
      volume: 100,
      fadeIn: 0,
      fadeOut: 0,
      speed: undefined,
      trim: undefined,
    })
  )
    return;
  return { ...g, cube: luts.find((l) => l?.name === g.lutName) };
}

// Keep a single renderer per edited tile. The compositor needs a persistent
// copy because a paused or shorter clip may not deliver another frame.
export function gradedTile(g: Grade, width: number, height: number) {
  const canvas = document.createElement("canvas");
  const { w, h } = bounds({ ...defaults, ...g.crop }, { width, height });
  const pipe = pipeline(canvas, width, height, [w, h]);
  const surface = new OffscreenCanvas(w, h);
  const ctx = surface.getContext("2d")!;
  let rendered = false;
  return {
    surface,
    dispose(keepFrame = false) {
      pipe.dispose();
      if (!keepFrame) surface.width = surface.height = 0;
      // This canvas belongs only to this tile, never to a mounted editor.
      canvas.width = canvas.height = 0;
      if (rendered)
        canvas
          .getContext("webgl2")
          ?.getExtension("WEBGL_lose_context")
          ?.loseContext();
    },
    render(frame: HTMLVideoElement | VideoSample) {
      const video = frame instanceof HTMLVideoElement;
      if (!g.stabilization?.power) {
        if (video) pipe.context.drawImage(frame, 0, 0, width, height);
        else frame.draw(pipe.context, 0, 0, width, height);
      }
      pipe.render(g, video ? frame.currentTime : frame.timestamp, true, frame);
      rendered = true;
      ctx.drawImage(canvas, 0, 0, w, h);
    },
  };
}

export async function gradedPoster(
  g: Grade,
  input: File | HTMLVideoElement,
  limit = 480,
) {
  const v = input instanceof File ? document.createElement("video") : input;
  try {
    if (input instanceof File) {
      v.muted = true;
      v.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("อ่านวิดีโอไม่ได้")), 8000);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        v.onerror = () => {
          clearTimeout(timer);
          reject(Error("อ่านวิดีโอไม่ได้"));
        };
        v.onloadeddata = () => {
          if (g.trim?.start) {
            v.onseeked = done;
            v.currentTime = g.trim.start;
          } else done();
        };
        v.src = videoURL(input);
      });
    }
    if (v.readyState < 2) throw Error("ยังไม่มีเฟรม");
    const k = Math.min(1, limit / Math.max(v.videoWidth, v.videoHeight));
    const tile = gradedTile(
      g,
      Math.max(1, Math.round(v.videoWidth * k)),
      Math.max(1, Math.round(v.videoHeight * k)),
    );
    try {
      tile.render(v);
      const { width, height } = tile.surface;
      return {
        aspect: width / height,
        blob: await tile.surface.convertToBlob({
          type: "image/jpeg",
          quality: 0.9,
        }),
      };
    } finally {
      tile.dispose();
    }
  } finally {
    if (input instanceof File) {
      v.onloadeddata = v.onseeked = v.onerror = null;
      URL.revokeObjectURL(v.src);
      v.removeAttribute("src");
      v.load();
    }
  }
}
