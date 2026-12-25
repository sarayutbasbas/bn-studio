import React, { useEffect, useRef } from "react";
import { defaults, renderer } from "./engine";

// One shared GPU context. Only schedule visible cards, in small batches.
const queue = new Set<() => void>();
let frame = 0;
function pump() {
  for (let i = 0; i < 2 && queue.size; i++) {
    const task = queue.values().next().value!;
    queue.delete(task);
    task();
  }
  frame = queue.size ? requestAnimationFrame(pump) : 0;
}

let gpu: HTMLCanvasElement, draw: ReturnType<typeof renderer> | undefined;
let sources = new WeakMap<object, HTMLCanvasElement>();
export function clearPresetPreviews() {
  cancelAnimationFrame(frame);
  frame = 0;
  queue.clear();
  draw?.dispose();
  draw = undefined;
  if (gpu) gpu.width = gpu.height = 0;
  sources = new WeakMap();
}
function thumbnail(photo) {
  let source = sources.get(photo);
  if (!source) {
    source = document.createElement("canvas");
    const scale = Math.min(1, 240 / Math.max(photo.width, photo.height));
    source.width = Math.max(1, Math.round(photo.width * scale));
    source.height = Math.max(1, Math.round(photo.height * scale));
    source
      .getContext("2d")!
      .drawImage(photo, 0, 0, source.width, source.height);
    sources.set(photo, source);
  }
  return source;
}

export const PresetPreview = React.memo(
  function PresetPreview({ photo, settings, local, lut, fallback }: any) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
      const el = ref.current!;
      // Keep the previous rendering until its replacement is ready.
      if (!photo) return;
      let ready = false;
      function paint() {
        if (!photo.width) return;
        try {
          if (!draw) {
            gpu = document.createElement("canvas");
            gpu.addEventListener("webglcontextlost", () => {
              draw = undefined;
            });
            draw = renderer(gpu);
          }
          draw(thumbnail(photo), { ...defaults, ...settings, ...local }, lut);
          if (el.width !== gpu.width) el.width = gpu.width;
          if (el.height !== gpu.height) el.height = gpu.height;
          el.getContext("2d")!.drawImage(gpu, 0, 0);
          ready = true;
        } catch {
          // Keep the library thumbnail when WebGL is unavailable.
        }
      }
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && !ready) {
          queue.add(paint);
          if (!frame) frame = requestAnimationFrame(pump);
        } else queue.delete(paint);
      });
      observer.observe(el);
      return () => {
        observer.disconnect();
        queue.delete(paint);
      };
    }, [photo, settings, local, lut]);
    return (
      <canvas
        key={photo ? "preview" : "fallback"}
        width={1}
        height={1}
        ref={ref}
        aria-hidden="true"
        style={{
          backgroundImage: 'url("' + fallback + '")',
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      />
    );
  },
  (prev, next) =>
    prev.photo === next.photo &&
    prev.settings === next.settings &&
    prev.lut === next.lut &&
    // An autosave rotates the library blob URL, not the source pixels.
    (!!next.photo || prev.fallback === next.fallback) &&
    Object.keys({ ...prev.local, ...next.local }).every(
      (key) =>
        key.startsWith("preset") ||
        key === "appliedPreset" ||
        prev.local[key] === next.local[key],
    ),
);
