import { gradedTile } from "./collageGrade";
import type { Grade } from "./videoGrade";
import { useLayoutEffect, useRef, useState } from "react";
import type { Timing } from "./CollageOptions";
import { clipGain, videoURL } from "./videoGrade";

export function movieDimensions(ratio: number, edge: number) {
  return [Math.min(1, ratio), Math.min(1, 1 / ratio)].map((k) =>
    Math.max(2, 2 * Math.round((edge * k) / 2)),
  );
}

// Keep decoders and the last displayed pixels alive across edits and pauses.
// Only the lead clip schedules composition, never React state per frame.
export function useCollagePlayback<
  T extends { video?: boolean; videoGrade?: Grade },
>(
  picked: T[],
  hd: boolean,
  enabled: boolean,
  suspended: boolean,
  original: (item: T) => Promise<File>,
  fail: (message: string) => void,
  grades: (Grade | undefined)[],
  leader: number,
  timings: Timing[],
  hidden: Set<number>,
  fit: (index: number, width: number, height: number) => number,
) {
  const visibility = [...hidden].join(",");
  const [playing, setPlaying] = useState(false);
  const versions = useRef(new WeakMap<OffscreenCanvas, number>());
  const frames = useRef(new Map<number, OffscreenCanvas>());
  const render = useRef<() => void>(() => {});
  const releasePreview = useRef<() => void>(() => {});
  const control = useRef<(run: boolean) => void>(() => {});
  const high = useRef(hd);
  const fitRef = useRef(fit);
  useLayoutEffect(() => {
    fitRef.current = fit;
  }, [fit]);
  const resizePreview = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    high.current = hd;
    resizePreview.current();
  }, [hd]);
  const running = useRef(false);
  useLayoutEffect(() => {
    frames.current.clear();
    if (!enabled) {
      setPlaying(false);
      return;
    }
    const clips = new Map<number, HTMLVideoElement>();
    let closed = false,
      ready = false,
      serial = 0,
      callback = 0,
      raf = 0;
    let lead: HTMLVideoElement;
    const stop = () => {
      serial++;
      if (callback) lead.cancelVideoFrameCallback(callback);
      cancelAnimationFrame(raf);
      callback = raf = 0;
      for (const v of clips.values()) v.pause();
    };
    function error() {
      if (closed) return;
      stop();
      setPlaying(false);
      fail("เล่นตัวอย่างวิดีโอไม่ได้ กรุณาตรวจสอบไฟล์");
    }
    function schedule() {
      if (lead.requestVideoFrameCallback)
        callback = lead.requestVideoFrameCallback(update);
      else raf = requestAnimationFrame(update);
    }
    let last = -1;
    let resize = false;
    let healthy = 0;
    let budget = 1,
      late = 0,
      samples = 0,
      windowStart = 0;
    // Reduce only decoded preview copies under sustained load. The stage,
    // placement coordinates and export resolution stay fixed.
    function observe(start: number, interval: number) {
      if (interval <= 0 || interval > 0.15) return;
      if (!samples) windowStart = start;
      samples++;
      if (performance.now() - start > interval * 800) late++;
      if (samples >= 8 && start - windowStart > 500) {
        healthy = late === 0 ? healthy + 1 : 0;
        if (healthy >= 3 && budget < 1) {
          budget = Math.min(1, budget + 0.1);
          healthy = 0;
          resize = true;
        } else if (late > samples * 0.3 && budget > 0.55) {
          budget = Math.max(0.55, budget * 0.8);
          resize = true;
        }
        samples = late = 0;
      }
    }
    const tiles = new Map<number, ReturnType<typeof gradedTile>>();
    const dimensions = new Map<number, [number, number]>();
    // Export creates separate full-resolution pipelines. Retain only the
    // last composited pixels so cancelling export can resume at the same time.
    releasePreview.current = () => {
      stop();
      for (const [i, tile] of tiles) {
        tile.dispose(true);
        dimensions.delete(i);
      }
      tiles.clear();
    };
    const presented = new Map<number, number>();
    function copyFrames(time: number, sync: boolean, only?: number) {
      for (const [i, v] of clips) {
        if (hidden.has(i) || (only !== undefined && only !== i)) continue;
        if (v.seeking || v.readyState < 2) continue;
        const t = timings[i],
          span = t.end - t.start;
        const done = i !== leader && !t.loop && time >= span;
        const target =
          t.start +
          (t.loop && span > 0
            ? time % span
            : Math.min(time, Math.max(0, span - 0.001)));
        if (sync && v !== lead) {
          if (done && !v.paused) v.pause();
          if (
            (done &&
              presented.get(i) !== -1 &&
              Math.abs(target - v.currentTime) > 0.002) ||
            (!done &&
              (Math.abs(target - v.currentTime) > 0.15 ||
                v.currentTime >= t.end))
          ) {
            if (done) presented.delete(i);
            v.currentTime = target;
            if (!done && v.paused) v.play().catch(() => {});
            continue;
          }
          if (!done && v.paused) v.play().catch(() => {});
        }
        if (!resize && done && presented.get(i) === -1) continue;
        let surface = frames.current.get(i);
        const w = v.videoWidth,
          h = v.videoHeight;
        const cap = Math.min(
          high.current ? 1080 : 640,
          (high.current ? 1600 : 720) / Math.sqrt(clips.size),
        );
        const scale = Math.min(
          1,
          budget * Math.min(cap / Math.max(w, h), fitRef.current(i, w, h)),
        );
        const width = Math.max(1, Math.round(w * scale)),
          height = Math.max(1, Math.round(h * scale));
        const prior = dimensions.get(i);
        // Hysteresis prevents reallocating GPU buffers for every pinch event.
        const rebuild =
          !surface ||
          !prior ||
          (resize && (width !== prior[0] || height !== prior[1])) ||
          width > prior[0] * 1.15 ||
          width < prior[0] * 0.75;
        const delivered =
          v !== lead ? v.getVideoPlaybackQuality?.().totalVideoFrames : 0;
        if (!rebuild && delivered && presented.get(i) === delivered) continue;
        if (done) presented.set(i, -1);
        else if (delivered) presented.set(i, delivered);
        if (rebuild) {
          dimensions.set(i, [width, height]);
          if (surface) surface.width = surface.height = 0;

          tiles.get(i)?.dispose();
          tiles.delete(i);
          if (grades[i]) {
            const tile = gradedTile(grades[i], width, height);
            tiles.set(i, tile);
            surface = tile.surface;
          } else surface = new OffscreenCanvas(width, height);
          frames.current.set(i, surface);
        }
        versions.current.set(surface, (versions.current.get(surface) ?? 0) + 1);
        const tile = tiles.get(i);
        if (tile) {
          tile.render(v);
          continue;
        }
        surface
          .getContext("2d")!
          .drawImage(v, 0, 0, surface.width, surface.height);
      }
      resize = false;
    }
    resizePreview.current = () => {
      budget = 1;
      healthy = 0;
      samples = late = 0;
      resize = true;
      if (ready && frames.current.size) {
        try {
          copyFrames(
            Math.max(0, lead.currentTime - timings[leader].start),
            false,
          );
        } catch {
          error();
        }
      }
    };
    function update() {
      callback = raf = 0;
      if (closed || !running.current || lead.ended) return;
      if (!lead.seeking && lead.currentTime >= timings[leader].end) {
        run(true);
        return;
      }
      const time = Math.max(0, lead.currentTime - timings[leader].start);
      if (
        lead.seeking ||
        lead.readyState < 2 ||
        Math.abs(time - last) < 1 / 75
      ) {
        schedule();
        return;
      }
      const interval = last < 0 ? 0 : time - last;
      const start = performance.now();
      last = time;
      try {
        copyFrames(time, true);
        render.current();
        observe(start, interval);
        schedule();
      } catch {
        error();
      }
    }
    function run(on: boolean) {
      if (!ready || closed) return;
      stop();
      if (!on) return;
      const id = serial;
      lead.muted = !!picked[leader].videoGrade?.muted;
      if (
        lead.ended ||
        lead.currentTime >= timings[leader].end ||
        lead.currentTime < timings[leader].start
      ) {
        for (const [i, v] of clips) v.currentTime = timings[i].start;
        presented.clear();
        last = -1;
      }
      Promise.all(
        [...clips.entries()]
          .filter(
            ([i, v]) => !v.ended && (i === leader || presented.get(i) !== -1),
          )
          .map(async ([i, v]) => {
            try {
              await v.play();
            } catch (e) {
              if (id !== serial || closed) return;
              if (v.muted || i !== leader || e.name !== "NotAllowedError")
                throw e;
              v.muted = true;
              await v.play();
            }
          }),
      )
        .then(() => {
          if (!closed && id === serial) schedule();
        })
        .catch(() => {
          if (id === serial) error();
        });
    }
    control.current = run;
    let redraw = 0;
    function redrawPaused() {
      redraw = 0;
      if (!closed && !running.current) render.current();
    }
    const videos = picked.flatMap((p, i) =>
      p.video && (!hidden.has(i) || i === leader) ? [{ p, i }] : [],
    );
    Promise.all(videos.map(({ p }) => original(p)))
      .then((files) => {
        if (closed) return;
        files.forEach((file, k) => {
          const v = document.createElement("video");
          const i = videos[k].i;
          v.muted = i !== leader || !!picked[i].videoGrade?.muted;
          if (!v.muted)
            try {
              v.volume = clipGain(picked[i].videoGrade ?? {});
            } catch {}
          const refresh = () => {
            if (
              closed ||
              running.current ||
              !ready ||
              v.seeking ||
              v.readyState < 2
            )
              return;
            try {
              copyFrames(0, false, i);
              if (!redraw) redraw = requestAnimationFrame(redrawPaused);
            } catch {
              error();
            }
          };
          v.onloadeddata = v.onseeked = refresh;
          v.playsInline = true;
          v.preload = "auto";
          clips.set(videos[k].i, v);
          v.src = videoURL(file);
          if (timings[i].start) v.currentTime = timings[i].start;
        });
        lead = clips.get(leader)!;
        lead.onended = () => {
          if (running.current) run(true);
        };
        ready = true;
        run(running.current);
      })
      .catch(error);
    return () => {
      closed = true;
      cancelAnimationFrame(redraw);
      releasePreview.current = () => {};
      resizePreview.current = () => {};
      stop();
      control.current = () => {};
      for (const v of clips.values()) {
        v.onloadeddata = v.onseeked = v.onended = null;
        URL.revokeObjectURL(v.src);
        v.removeAttribute("src");
        v.load();
      }
      for (const tile of tiles.values()) tile.dispose();
      for (const surface of frames.current.values())
        surface.width = surface.height = 0;
      tiles.clear();
      clips.clear();
      frames.current.clear();
    };
  }, [enabled, picked, grades, leader, timings, visibility]);
  useLayoutEffect(() => {
    function sync() {
      running.current = enabled && playing && !suspended && !document.hidden;
      control.current(running.current);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [enabled, playing, suspended]);
  return { playing, setPlaying, frames, versions, render, releasePreview };
}
