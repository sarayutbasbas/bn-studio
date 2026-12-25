import { videoMemory } from "./videoMemory";
import { videoSurface, stripDecoder } from "./videoSurface";
// Decode only a short SDR look-ahead. The foreground video never seeks.
export function idleVideo(file: File) {
  let generation = 0,
    timer = 0,
    active: import("mediabunny").Input | undefined;
  function cancel() {
    generation++;
    clearTimeout(timer);
    active?.dispose();
    active = undefined;
  }
  function queue(
    time: number,
    fps: number,
    w: number,
    h: number,
    valid: () => boolean,
    paint: (image: HTMLCanvasElement, pts: number) => void,
  ) {
    cancel();
    const token = generation;
    const ok = () => token === generation && !document.hidden && valid();
    const count = Math.min(videoMemory.lookAhead,
      Math.floor(videoMemory.frameBytes / (w * h * 4)));
    if (!count || typeof VideoDecoder === "undefined" || !fps) return;
    timer = window.setTimeout(async () => {
      if (!ok()) return;
      let input: import("mediabunny").Input, canvas: HTMLCanvasElement;
      try {
        const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } =
          await import("mediabunny");
        if (!ok()) return;
        input = active = new Input({
          source: new BlobSource(file, videoMemory.read),
          formats: ALL_FORMATS,
        });
        const track = await input.getPrimaryVideoTrack();
        if (
          !track ||
          !ok() ||
          (await track.hasHighDynamicRange()) ||
          (await track.getRotation()) ||
          Math.abs(await track.getFirstTimestamp()) > 0.001 ||
          !ok()
        )
          return;
        canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { alpha: false, ...videoSurface })!;
        const times = Array.from(
          { length: count },
          (_, i) => time + (i + 1.25) / fps,
        );
        for await (const sample of new VideoSampleSink(
          track, stripDecoder,
        ).samplesAtTimestamps(times)) {
          if (!sample) continue;
          try {
            if (!ok()) return;
            if (sample.timestamp <= time) continue;
            sample.draw(ctx, 0, 0, w, h);
            paint(canvas, sample.timestamp);
          } finally {
            sample.close();
          }
          await new Promise<void>((resolve) => window.setTimeout(resolve, 32));
          if (!ok()) return;
        }
      } catch {
        /* Unsupported source or cancellation: leave playback to the native decoder. */
      } finally {
        if (canvas) canvas.width = canvas.height = 0;
        if (active === input) {
          active = undefined;
          input?.dispose();
        }
      }
    }, 850);
  }
  return { queue, cancel };
}
