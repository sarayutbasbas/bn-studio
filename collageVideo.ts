import { gradedTile } from "./collageGrade";
import type { Grade } from "./videoGrade";
import { movieDimensions } from "./collagePlayback";
import { encode, videoInput } from "./videoExport";
import {
  Input,
  BlobSource,
  ALL_FORMATS,
  VideoSampleSink,
  type VideoSample,
} from "mediabunny";

import type { Timing } from "./CollageOptions";
// The selected video drives timing and audio. Each secondary decoder holds just
// one future frame and its last displayed pixels, including after EOF.
export async function movie(
  files: Map<number, File>,
  grades: (Grade | undefined)[],
  ratio: number,
  signal: AbortSignal,
  progress: (n: number) => void,
  keep: boolean,
  draw: (
    output: HTMLCanvasElement,
    frames: Map<number, OffscreenCanvas>,
    size: number,
    changed: ReadonlySet<number>,
  ) => void,
  size: number,
  mbps: number,
  tileScale: (i: number, w: number, h: number) => number,
  timings: Timing[],
  audio: Grade | undefined,
  hiddenLead: boolean,
) {
  const [width, height] = movieDimensions(ratio, size);
  const sources: Input[] = [],
    frames = new Map<number, OffscreenCanvas>();
  const tiles = new Map<number, ReturnType<typeof gradedTile>>();
  const pending = new Map<number, VideoSample>();
  const readers = new Map<number, AsyncGenerator<VideoSample>>();
  const sinks = new Map<number, VideoSampleSink>();
  const offsets = new Map<number, number>();
  const cycles = new Map<number, number>();
  const [primary, file] = files.entries().next().value;
  try {
    for (const [i, f] of files) {
      signal.throwIfAborted();
      const source =
        i !== primary
          ? await videoInput(f, signal, () => {})
          : new Input({
              source: new BlobSource(f),
              formats: ALL_FORMATS,
            });
      sources.push(source);
      const track = await source.getPrimaryVideoTrack();
      if (!track) throw Error("อ่านวิดีโอไม่ได้ · " + f.name);
      const w = await track.getDisplayWidth(),
        h = await track.getDisplayHeight();
      const k = Math.min(1, size / Math.max(w, h), tileScale(i, w, h));
      const canvas = new OffscreenCanvas(1, 1);
      canvas.width = Math.max(2, 2 * Math.round((w * k) / 2));
      canvas.height = Math.max(2, 2 * Math.round((h * k) / 2));
      if (grades[i] && !(hiddenLead && i === primary))
        tiles.set(i, gradedTile(grades[i], canvas.width, canvas.height));
      frames.set(i, tiles.get(i)?.surface ?? canvas);
      if (i !== primary) {
        const sink = new VideoSampleSink(track),
          offset = await track.getFirstTimestamp();
        sinks.set(i, sink);
        offsets.set(i, offset);
        readers.set(
          i,
          sink.samples(offset + timings[i].start, offset + timings[i].end),
        );
      }
    }
    const base = frames.get(primary)!;
    const changed = new Set<number>();
    function copy(i: number, s: VideoSample) {
      changed.add(i);
      const tile = tiles.get(i);
      if (tile) return tile.render(s);
      const c = frames.get(i)!;
      s.draw(c.getContext("2d")!, 0, 0, c.width, c.height);
    }
    const started = new Set<number>();
    const main = timings[primary];
    return await encode(
      file,
      {
        global: {},
        trim:
          main.start || main.end > 0
            ? { start: main.start, end: main.end }
            : undefined,
        volume: audio?.volume,
        muted: audio?.muted,
        fadeIn: audio?.fadeIn,
        fadeOut: audio?.fadeOut,
      },
      width,
      height,
      [base.width, base.height],
      mbps,
      false,
      signal,
      progress,
      keep,
      async (sample, out) => {
        changed.clear();
        if (!hiddenLead) {
          if (tiles.has(primary) && main.start) {
            const timed = sample.clone();
            try {
              timed.setTimestamp(sample.timestamp + main.start);
              copy(primary, timed);
            } finally {
              timed.close();
            }
          } else copy(primary, sample);
        }
        for (const [i, sink] of sinks) {
          const t = timings[i],
            span = t.end - t.start,
            offset = offsets.get(i)!;
          const cycle =
            t.loop && span > 0 ? Math.floor(sample.timestamp / span) : 0;
          if (cycle !== (cycles.get(i) ?? 0)) {
            cycles.set(i, cycle);
            pending.get(i)?.close();
            pending.delete(i);
            await readers.get(i)?.return(undefined);
            readers.set(i, sink.samples(offset + t.start, offset + t.end));
            started.delete(i);
          }
          const reader = readers.get(i);
          if (!reader) continue;
          const target = offset + t.start + sample.timestamp - cycle * span;
          let latest: VideoSample | undefined;
          try {
            while (true) {
              signal.throwIfAborted();
              const frame = pending.get(i) ?? (await reader.next()).value;
              if (!frame) {
                if (!started.has(i)) throw Error("ไม่พบเฟรมวิดีโอ");
                readers.delete(i);
                break;
              }
              if (started.has(i) && frame.timestamp > target + 0.00001) {
                pending.set(i, frame);
                break;
              }
              pending.delete(i);
              latest?.close();
              latest = frame;
              started.add(i);
            }
            // A faster secondary clip may supply several frames for one
            // primary timestamp. Only the last one can be visible.
            if (latest) copy(i, latest);
          } finally {
            latest?.close();
          }
        }
        if (out.width !== width || out.height !== height) {
          out.width = width;
          out.height = height;
        }
        draw(out, frames, size, changed);
      },
    );
  } finally {
    for (const tile of tiles.values()) tile.dispose();
    for (const f of pending.values()) f.close();
    for (const r of readers.values()) await r.return(undefined).catch(() => {});
    for (const s of sources) s.dispose();
  }
}
