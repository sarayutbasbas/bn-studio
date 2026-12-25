import { videoMemory } from "./videoMemory";
import React, { useState, useRef, useEffect } from "react";
import {
  AudioSampleSink,
  VideoSampleSink,
  Input,
  BlobSource,
  ALL_FORMATS,
} from "mediabunny";
import { Range } from "./VideoStudio";
import { pipeline } from "./videoGrade";
import { videoInput } from "./videoExport";

export function Fades({ g, set, duration }) {
  return (
    <>
      {["fadeIn", "fadeOut"].map((name, i) => (
        <Range
          key={name}
          label={i ? "เฟดออก (วินาที)" : "เฟดเข้า (วินาที)"}
          min={0}
          max={Math.max(
            g[name] || 0,
            0.1,
            Math.min(30, Math.floor(duration * 10) / 10),
          )}
          step={0.1}
          value={g[name] || 0}
          change={(v) => set((old) => ({ ...old, [name]: v }))}
        />
      ))}
    </>
  );
}

// Decode once, holding only the peak envelope and the current audio packet.
export function Waveform({ file, track, total, gain, clockMap, audioStart }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, store] = useState<Float32Array>();
  useEffect(() => {
    let stop = false;
    const input = new Input({
      source: new BlobSource(file, videoMemory.read),
      formats: ALL_FORMATS,
    });
    async function read() {
      const audio = await input.getPrimaryAudioTrack();
      if (!audio || stop || !(await audio.canDecode())) return;
      const data = new Float32Array(
        Math.max(2048, Math.min(180000, Math.ceil(total * 120))),
      );
      let yielded = performance.now(),
        last = 0,
        buf = new Float32Array(0);
      for await (const s of new AudioSampleSink(audio).samples()) {
        try {
          if (stop) return;
          const n = s.numberOfFrames;
          if (buf.length < n) buf = new Float32Array(n);
          for (let c = 0; c < s.numberOfChannels; c++) {
            s.copyTo(buf, { planeIndex: c, format: "f32-planar" });
            for (let i = 0; i < n; i++) {
              const ix = Math.floor(
                ((s.timestamp + i / s.sampleRate) * data.length) / total,
              );
              if (Math.abs(buf[i]) > data[ix]) data[ix] = Math.abs(buf[i]);
            }
          }
          if (performance.now() - last > 350) {
            last = performance.now();
            store(data.slice());
          }
          if (performance.now() - yielded > 16) {
            yielded = performance.now();
            await new Promise((r) => setTimeout(r, 0));
          }
        } finally {
          s.close();
        }
      }
      if (!stop) store(data);
    }
    read()
      .catch(() => {})
      .finally(() => input.dispose());
    return () => {
      stop = true;
      input.dispose();
    };
  }, [file, total]);
  const bins = React.useMemo(() => {
    if (!peaks) return null;
    const bins = new Float32Array(480);
    for (let i = 0; i < peaks.length; i++) {
      const t = (i * total) / peaks.length,
        at = track.elapsed(t);
      if (Math.abs(track.source(at) - t) > 0.00001) continue;
      const j = Math.floor((at / track.total) * 480);
      bins[j] = Math.max(bins[j], peaks[i]);
    }
    return bins;
  }, [peaks, track, total]);
  useEffect(() => {
    if (!bins) return;
    const ctx = ref.current.getContext("2d");
    ctx.clearRect(0, 0, 960, 40);
    ctx.fillStyle = "#10151bd9";
    ctx.fillRect(0, 0, 960, 40);
    ctx.fillStyle = "#8cdeff";
    bins.forEach((v, i) => {
      const t = ((i + 0.5) * track.total) / bins.length - audioStart;
      const level = gain * clockMap.envelope(clockMap.output(t));
      const h = Math.sqrt(v * level) * 20;
      ctx.fillRect(i * 2, 20 - h, 2, 2 * h);
    });
  }, [bins, gain, clockMap, track, audioStart]);
  return peaks ? (
    <canvas
      ref={ref}
      width={960}
      height={40}
      className="veWave"
      aria-label="คลื่นเสียง"
    />
  ) : null;
}

// Snapshot at source resolution, independent of the preview quality.
export async function captureFrame({ file, g, video, photo, cw, ch, signal }) {
  const v = video.current;
  v.pause();
  const time = v.currentTime;
  const canvas = document.createElement("canvas");
  const pipe = pipeline(canvas, photo.width, photo.height, [cw, ch]);
  try {
    const input = await videoInput(file, signal, () => {});
    try {
      const track = await input.getPrimaryVideoTrack();
      const sample = await new VideoSampleSink(track).getSample(
        Math.min(time, Math.max(0, photo.duration - 0.001)),
      );
      if (!sample) throw Error("ไม่พบเฟรม");
      try {
        signal.throwIfAborted();
        if (!g.stabilization?.power)
          sample.draw(pipe.context, 0, 0, photo.width, photo.height);
        pipe.render(g, time, true, sample);
        const bitmap = await createImageBitmap(canvas);
        return {
          id: photo.id,
          name:
            photo.name.replace(/\.[^.]+$/, "") +
            "-" +
            Math.round(time * 1000) +
            "ms.png",
          captured: photo.captured ?? file.lastModified,
          bitmap,
          ratio: g.crop?.ratio ?? 0,
        };
      } finally {
        sample.close();
      }
    } finally {
      input.dispose();
    }
  } finally {
    pipe.dispose();
  }
}
