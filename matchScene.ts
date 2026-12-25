export type SceneMap = { alpha: Uint8ClampedArray; w: number; h: number };
export function captureMatch(
  image: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
) {
  const canvas = document.createElement("canvas");
  const w =
    image instanceof HTMLVideoElement
      ? image.videoWidth
      : image instanceof HTMLImageElement
        ? image.naturalWidth
        : image.width;
  const h =
    image instanceof HTMLVideoElement
      ? image.videoHeight
      : image instanceof HTMLImageElement
        ? image.naturalHeight
        : image.height;
  if (!w || !h) throw Error("ยังไม่มีภาพ");
  const scale = Math.min(1, 512 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// Run sequentially to bound WASM memory. No model or frame is needed during playback.
export async function matchScenes(
  images: HTMLCanvasElement[],
  signal: AbortSignal,
) {
  const worker = new Worker(new URL("./segment.ts", import.meta.url), {
    type: "module",
  });
  try {
    const maps: SceneMap[] = [];
    for (const image of images) {
      signal.throwIfAborted();
      const bitmap = await createImageBitmap(image);
      if (signal.aborted) {
        bitmap.close();
        signal.throwIfAborted();
      }
      maps.push(
        await new Promise<SceneMap>((resolve, reject) => {
          const abort = () => finish();
          const timer = setTimeout(abort, 15000);
          function finish(map?: SceneMap) {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            if (map?.alpha) resolve(map);
            else reject(Error("scene"));
          }
          signal.addEventListener("abort", abort, { once: true });
          worker.onerror = abort;
          worker.onmessage = ({ data }) => finish(data);
          worker.postMessage({ image: bitmap, kind: "match" }, [bitmap]);
        }),
      );
    }
    return maps;
  } finally {
    worker.terminate();
  }
}
