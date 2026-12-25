import { videoMemory } from "./videoMemory";
import { videoSurface, stripDecoder } from "./videoSurface";
import { ValueEditor } from "./EditorUX";
import { Waveform } from "./VideoExtras";
import React, { useEffect, useRef, useState } from "react";
import { videoURL } from "./videoGrade";

import { selectRanges, retainedTime } from "./stabilization/trim.js";
export type Span = { from: number; to: number };
export const lengthOf = (rs: Span[]) =>
  rs.reduce((sum, r) => sum + r.to - r.from, 0);
// The strip uses elapsed time after cuts. Decoding and rendering use source time.
export function timeline(rs: Span[]) {
  const total = lengthOf(rs);
  function elapsed(t: number) {
    let n = 0;
    for (const r of rs) {
      if (t <= r.from) break;
      n += Math.min(t, r.to) - r.from;
      if (t <= r.to) break;
    }
    return n;
  }
  function source(t: number, end = false) {
    let offset = 0;
    for (const r of rs) {
      const next = offset + (r.to - r.from);
      if (t < next - 1e-7 || (end && t <= next + 1e-7))
        return Math.min(r.to, r.from + Math.max(0, t - offset));
      offset = next;
    }
    return rs.at(-1).to;
  }
  return { total, elapsed, source };
}
export function VideoTrim({
  ready,
  cover,
  needle,
  expanded,
  playButton,
  readout,
  file,
  wave = false,
  gain,
  clockMap,
  audioStart,
  total: originalDuration,
  ranges: original,
  track,
  frameRate,
  draft: selection,
  change: update,
  apply: commit,
  cancel,
  position: current,
  jump: go,
  markers,
  onMarker,
  toggleKey,
  startTrim,
}) {
  const { total, elapsed, source } = track;
  const ranges = [{ from: 0, to: total }];
  const [editEdge, typeEdge] = useState<"start" | "end" | null>(null);
  const position = elapsed(current);
  const draft = selection && {
    from: elapsed(selection.from),
    to: elapsed(selection.to),
  };
  function jump(t: number) {
    go(source(t));
  }
  function change(span: Span) {
    update({ from: source(span.from), to: source(span.to, true) });
  }
  function apply(parts: Span[]) {
    const result = parts.flatMap((r) =>
      selectRanges(original, source(r.from), source(r.to, true), false),
    );
    if (result.length) commit(result);
  }
  const strip = needle,
    film = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; t: number }>(null);
  const [fps, rate] = useState(30);
  const [active, highlight] = useState(false);
  useEffect(() => {
    if (!active) return;
    function dismiss(e: Event) {
      if (e.type === "focusin" && e.target instanceof HTMLDialogElement) return;
      if (!strip.current?.contains(e.target as Node)) highlight(false);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
    };
  }, [active]);
  const first = 0,
    last = total;
  const { from, to } = draft ?? { from: first, to: last };
  const kept = selectRanges(ranges, from, to, false);
  const visible = markers.filter((k) =>
    original.some((r) => r.from <= k.time && k.time <= r.to),
  );
  const hit = visible.find((k) => Math.abs(k.time - current) < 0.001);
  const [aspect, setAspect] = useState(0);
  React.useLayoutEffect(() => {
    const el = strip.current;
    function measure() {
      if (el.clientHeight && el.clientWidth)
        setAspect(Math.round((el.clientWidth / el.clientHeight) * 100) / 100);
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  const step = Math.min(1 / fps, last - first);
  useEffect(() => {
    if (!ready || !aspect) return;
    const canvas = film.current,
      ctx = canvas.getContext("2d", videoSurface);
    const heavy = file.size >= 96 * 1024 * 1024;
    const count = Math.max(1, Math.min(heavy ? 8 : 24, Math.ceil(aspect)));
    canvas.width = Math.round(aspect * 80);
    const tileWidth = canvas.width / count;
    canvas.height = 80;
    const times = Array.from({ length: count }, (_, j) =>
      source((total * (j + 0.5)) / count),
    );
    const missing = new Set(times.keys());
    const controller = new AbortController();
    let native: HTMLVideoElement;
    function tile(
      i: number,
      w: number,
      h: number,
      draw: (x: number, y: number, w: number, h: number) => void,
    ) {
      const scale = Math.max(tileWidth / w, 80 / h);
      w *= scale;
      h *= scale;
      ctx.save();
      try {
        ctx.beginPath();
        ctx.rect(
          Math.round(i * tileWidth),
          0,
          Math.round((i + 1) * tileWidth) - Math.round(i * tileWidth),
          80,
        );
        ctx.clip();
        draw(i * tileWidth + (tileWidth - w) / 2, (80 - h) / 2, w, h);
        missing.delete(i);
      } finally {
        ctx.restore();
      }
    }
    function release() {
      if (!native) return;
      URL.revokeObjectURL(native.src);
      native.removeAttribute("src");
      native.load();
      native = null;
    }
    async function fallback() {
      if (dead || !missing.size) return;
      native = document.createElement("video");
      native.playsInline = true;
      native.muted = true;
      native.preload = "auto";
      function wait(event: string) {
        return new Promise<void>((resolve, reject) => {
          const v = native,
            signal = controller.signal;
          const timer = setTimeout(error, 5000);
          function cleanup() {
            clearTimeout(timer);
            v.removeEventListener(event, ok);
            v.removeEventListener("error", error);
            signal.removeEventListener("abort", error);
          }
          function error() {
            cleanup();
            reject(Error("frame unavailable"));
          }
          function ok() {
            cleanup();
            resolve();
          }
          v.addEventListener(event, ok);
          v.addEventListener("error", error);
          signal.addEventListener("abort", error);
        });
      }
      native.src = videoURL(file);
      await wait("loadedmetadata");
      for (const i of missing) {
        if (dead) return;
        native.currentTime = times[i];
        await wait("seeked");
        if (dead) return;
        tile(i, native.videoWidth, native.videoHeight, (...rect) =>
          ctx.drawImage(native, ...rect),
        );
      }
    }
    let dead = false,
      input;
    async function load() {
      const {
        Input,
        BlobSource,
        ALL_FORMATS,
        VideoSampleSink,
        EncodedPacketSink,
      } = await import("mediabunny");
      if (dead) return;
      input = new Input({ source: new BlobSource(file, videoMemory.read), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode()) || dead) return;
      const stats = await track.computePacketStats(60);
      if (dead) return;
      if (
        Number.isFinite(stats.averagePacketRate) &&
        stats.averagePacketRate > 0
      ) {
        rate(stats.averagePacketRate);
        frameRate.current = stats.averagePacketRate;
      }
      // Seek to indexed sync frames for the strip instead of decoding long GOPs
      // alongside the editor. Only thumbnail times change, never trim coordinates.
      if (heavy) {
        const packets = new EncodedPacketSink(track);
        for (let i = 0; i < times.length; i++) {
          if (dead) return;
          const key = await packets
            .getKeyPacket(times[i], { metadataOnly: true })
            .catch(() => null);
          if (
            key &&
            ranges.some((r) => key.timestamp >= r.from && times[i] <= r.to) &&
            times[i] - key.timestamp < total / count
          )
            times[i] = key.timestamp;
        }
      }
      const sink = new VideoSampleSink(track, stripDecoder);
      let i = 0;
      for await (const frame of sink.samplesAtTimestamps(times)) {
        try {
          if (dead) return;
          if (frame)
            tile(i, frame.displayWidth, frame.displayHeight, (...rect) =>
              frame.draw(ctx, ...rect),
            );
          i++;
        } finally {
          frame?.close();
        }
      }
    }
    const timer = window.setTimeout(
      () =>
        load()
          .catch(() => {})
          .finally(() => input?.dispose())
          .then(fallback)
          .catch(() => {})
          .finally(release),
      heavy ? 450 : 0,
    );
    return () => {
      clearTimeout(timer);
      dead = true;
      controller.abort();
      release();
      input?.dispose();
    };
  }, [file, track, aspect, ready]);
  function move(right: boolean, t: number) {
    const at = t >= total ? total : Math.round(t * fps) / fps;
    const a = right ? from : Math.max(first, Math.min(to - step, at)),
      b = right ? Math.min(last, Math.max(from + step, at)) : to;
    const rs = selectRanges(ranges, a, b, false);
    change({ from: a, to: b });
    if (rs.length) jump(retainedTime(rs, right ? b : a, step, right));
  }
  const percent = (t: number) => (100 * t) / total + "%";
  const scrub = useRef<{
    id: number;
    start: number;
    marker?: number;
    rect: DOMRect;
    queued: number;
    latest: number;
  } | null>(null);
  useEffect(() => () => cancelAnimationFrame(scrub.current?.queued ?? 0), []);
  function seek(x: number, rect: DOMRect) {
    const t = ((x - rect.left) / rect.width) * total;
    if (kept.length)
      jump(retainedTime(kept, Math.max(from, Math.min(to, t)), step));
  }
  return (
    <div className="veTrim" data-expanded={expanded}>
      <div className="vePlay">
        {readout}
        {playButton}
        <div
          className="veFilm"
          data-selected={active || expanded}
          onKeyDown={(e) => {
            if (e.key === "Escape") highlight(false);
          }}

          ref={strip}
          style={{ "--position": percent(position) } as React.CSSProperties}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const marker = (e.target as HTMLElement).closest<HTMLElement>(
              ".veMarker",
            )?.dataset.time;
            scrub.current = {
              id: e.pointerId,
              start: e.clientX,
              latest: e.clientX,
              rect,
              marker: marker === undefined ? undefined : Number(marker),
              queued: 0,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            if (!expanded) highlight(true);
            if (marker === undefined) seek(e.clientX, rect);
          }}
          onPointerMove={(e) => {
            const d = scrub.current;
            if (!d || d.id !== e.pointerId) return;
            if (d.marker !== undefined && Math.abs(e.clientX - d.start) < 4)
              return;
            d.marker = undefined;
            d.latest = e.clientX;
            if (!d.queued)
              d.queued = requestAnimationFrame(() => {
                d.queued = 0;
                seek(d.latest, d.rect);
              });
          }}
          onPointerUp={(e) => {
            const d = scrub.current;
            if (!d || d.id !== e.pointerId) return;
            cancelAnimationFrame(d.queued);
            scrub.current = null;
            if (d.marker !== undefined) onMarker(d.marker);
            else if (d.queued || e.clientX !== d.latest)
              seek(e.clientX, d.rect);
          }}
          onLostPointerCapture={(e) => {
            if (scrub.current?.id !== e.pointerId) return;
            cancelAnimationFrame(scrub.current.queued);
            scrub.current = null;
          }}
        >
          <canvas
            ref={film}
            style={
              cover
                ? {
                    backgroundImage: "url(" + cover + ")",
                    backgroundSize: "auto 100%",
                  }
                : undefined
            }
          />
          {wave && (
            <Waveform
              {...{ gain, clockMap, audioStart }}
              file={file}
              total={originalDuration}
              track={track}
            />
          )}
          <input
            onKeyDown={(e) => {
              if (!expanded && ["Enter", " "].includes(e.key)) {
                e.preventDefault();
                highlight(true);
              }
            }}
            type="range"
            aria-label="ตำแหน่งวิดีโอ"
            min={0}
            max={total}
            step={step}
            value={position}
            disabled={!kept.length}
            onChange={(e) =>
              jump(
                retainedTime(
                  kept,
                  +e.target.value,
                  step,
                  +e.target.value < position,
                ),
              )
            }
          />
          {!expanded &&
            visible.map((k) => (
              <button
                key={k.time}
                className="veMarker"
                aria-label={"คีย์เฟรม " + elapsed(k.time).toFixed(2)}
                aria-pressed={k === hit && active}
                style={{ left: percent(elapsed(k.time)) }}
                data-time={k.time}
                onClick={(e) => {
                  if (e.detail) return;
                  highlight(true);
                  onMarker(k.time);
                }}
              />
            ))}
          {!expanded && active && (
            <button
              className="keyBubble"
              aria-label={hit ? "ลบคีย์เฟรม" : "เพิ่มคีย์เฟรม"}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => toggleKey(hit)}
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                stroke="currentColor"
                strokeWidth="1.8"
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d="M10.4 2.8Q12 .2 13.6 2.8L18.1 10.4Q19 12 18.1 13.6L13.6 21.2Q12 23.8 10.4 21.2L5.9 13.6Q5 12 5.9 10.4Z M9 12h6" />
                {!hit && <path d="M12 9v6" />}
              </svg>
              คีย์เฟรม
            </button>
          )}
          {selectRanges([{ from: 0, to: total }], from, to, true).map((r) => (
            <i
              key={r.from}
              style={{ left: percent(r.from), width: percent(r.to - r.from) }}
            />
          ))}
          <span style={{ left: "var(--cursor-x)" }} />
          <div
            className="veBounds"
            style={{ left: percent(from), right: percent(total - to) }}
          >
            {[false, true].map((right) => {
              const t = right ? to : from;
              return (
                <button
                  key={+right}
                  role="slider"
                  aria-label={right ? "จุดสิ้นสุด" : "จุดเริ่มต้น"}
                  aria-valuemin={right ? from + step : first}
                  aria-valuemax={right ? last : to - step}
                  aria-valuenow={t}
                  onDoubleClick={() => {
                    if (expanded) move(right, right ? last : first);
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!e.isPrimary) return;
                    highlight(false);
                    drag.current = {
                      id: e.pointerId,
                      x: e.clientX,
                      t: expanded
                        ? t
                        : right
                          ? total + original[0].from
                          : original[0].from,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (!expanded) startTrim();
                  }}
                  onLostPointerCapture={() => (drag.current = null)}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (d?.id === e.pointerId)
                      move(
                        right,
                        d.t +
                          ((e.clientX - d.x) * total) /
                            strip.current.clientWidth,
                      );
                  }}
                  onKeyDown={(e) => {
                    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                      e.preventDefault();
                      if (!expanded) {
                        startTrim();
                        return;
                      }
                      move(right, t + (e.key === "ArrowRight" ? step : -step));
                    }
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
      {expanded && (
        <div className="trimConfirm">
          <button onClick={cancel}>ยกเลิก</button>
          <div className="uxTrimTimes">
            <button aria-label="พิมพ์จุดเริ่มต้น" onClick={() => typeEdge("start")}>
              {from.toFixed(2)}
            </button>
            –
            <button aria-label="พิมพ์จุดสิ้นสุด" onClick={() => typeEdge("end")}>
              {to.toFixed(2)}
            </button>
          </div>
          {editEdge && (
            <ValueEditor
              label={editEdge === "start" ? "จุดเริ่มต้น (วินาที)" : "จุดสิ้นสุด (วินาที)"}
              min={+(editEdge === "start" ? first : from + step).toFixed(2)}
              max={+(editEdge === "end" ? last : to - step).toFixed(2)}
              step={0.01}
              value={+(editEdge === "start" ? from : to).toFixed(2)}
              set={(v) => move(editEdge === "end", v)}
              reset={() =>
                move(editEdge === "end", editEdge === "end" ? last : first)
              }
              end={() => {}}
              close={() => typeEdge(null)}
            />
          )}
          <button disabled={!kept.length} onClick={() => apply(kept)}>
            เสร็จสิ้น
          </button>
        </div>
      )}
    </div>
  );
}
