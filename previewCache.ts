import {cacheMB,proxyEdge} from "./photoMemory";
type Preview = { width: number; height: number; proxy: ImageBitmap };
const bytes = (p: Preview) => p.proxy.width * p.proxy.height * 4;

// Ownership transfers to the editor on take(). Only speculative work is cancellable.
export function previewCache(
  create: () => Worker,
  read: (id: string) => Promise<File>,
) {
  const cache = new Map<string, Preview>();
  const limit = cacheMB * 1024 ** 2;
  let idle: Worker | undefined, expiry: number;
  let ttl: number,
    epoch = 0;
  // Only speculative bitmaps are owned here. A taken bitmap belongs to the editor.
  function expire() {
    clearTimeout(ttl);
    if (cache.size) ttl = window.setTimeout(clear, 60000);
  }
  function release() {
    clearTimeout(expiry);
    idle?.terminate();
    idle = undefined;
  }
  function decode(file: File, signal?: AbortSignal): Promise<Preview> {
    return new Promise((resolve, reject) => {
      const worker = idle ?? create();
      idle = undefined;
      clearTimeout(expiry);
      function stop(error: unknown) {
        signal?.removeEventListener("abort", abort);
        worker.terminate();
        reject(error);
      }
      const abort = () => stop(new DOMException("Cancelled", "AbortError"));
      signal?.addEventListener("abort", abort);
      worker.onerror = (e) => stop(Error(e.message));
      worker.onmessageerror = () => stop(Error("เปิดรูปไม่ได้"));
      worker.onmessage = ({ data }) => {
        if (data.error) return stop(Error(data.error));
        signal?.removeEventListener("abort", abort);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        if (document.hidden || idle) worker.terminate();
        else {
          idle = worker;
          expiry = window.setTimeout(release, 20000);
        }
        resolve(data);
      };
      try {
        worker.postMessage({ file, mode: "open" });
      } catch (e) {
        stop(e);
      }
    });
  }
  function take(id: string) {
    const value = cache.get(id);
    cache.delete(id);
    expire();
    return value;
  }
  function clear() {
    epoch++;
    clearTimeout(ttl);
    release();
    for (const p of cache.values()) p.proxy.close();
    cache.clear();
  }
  async function warm(photos, signal: AbortSignal) {
    const run = ++epoch;
    for (const id of cache.keys())
      if (!photos.some((p) => p.id === id)) take(id)?.proxy.close();
    let remaining = limit;
    for (const p of cache.values()) remaining -= bytes(p);
    for (const { id, width, height } of photos) {
      if (run !== epoch || signal.aborted || document.hidden) return;
      const scale = Math.min(1, proxyEdge(width*height) / Math.max(width, height));
      if (
        !width ||
        !height ||
        cache.has(id) ||
        width * height > (cacheMB>=24?36000000:cacheMB<=10?12000000:24000000) ||
        Math.round(width * scale) * Math.round(height * scale) * 4 > remaining
      )
        continue;
      try {
        const file = await read(id);
        if (run !== epoch || signal.aborted || document.hidden) return;
        const p = await decode(file, signal);
        if (
          run !== epoch ||
          signal.aborted ||
          document.hidden ||
          bytes(p) > remaining
        )
          p.proxy.close();
        else {
          cache.set(id, p);
          expire();
          remaining -= bytes(p);
        }
      } catch {
        /* Foreground open reports any read/decode error. */
      }
    }
  }
  const memory = () =>
    Array.from(cache.values()).reduce((n, p) => n + bytes(p), 0);
  return { take, clear, warm, decode, memory };
}
