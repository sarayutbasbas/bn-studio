import { exportLattice, takeWarm } from "./videoBake";
import {
  recommendResize,
  resizeMonitor,
  chooseResize,
  trackResize,
  finishResize,
} from "./videoResize";
import { gpuRenderer } from "./stabilization/gpu.js";
import { appleMobile, chooseEncoder } from "./videoEncoderProfile";
import {
  yieldExport,
  queueLimit,
  pumpFrames,
  exportStats,
  type ExportStats,
} from "./videoFastExport";
import { safeVideoSurface, videoSurface } from "./videoSurface";
import { estimateBytes, checkSpace } from "./exportProfiles";
import { timing, retimeAudio } from "./videoTiming";
import { nodes, enabled } from "./gradeStack";
import { videoLayout, type VideoBorder } from "./frames";
import {
  Input,
  AudioSample,
  EncodedPacketSink,
  VideoSample,
  BlobSource,
  ALL_FORMATS,
  Conversion,
  canEncodeVideo,
  Output,
  StreamTarget,
  type StreamTargetChunk,
  Mp4OutputFormat,
  WebMOutputFormat,
} from "mediabunny";
import { paint, sample as motionAt } from "./stabilization/motion.js";
import { prepareVideo } from "./stabilization/direct-avc.js";
import { compatible } from "./videoCompatibility";
import { clipGain, pipeline, type Grade } from "./videoGrade";
export async function videoInput(
  file: File,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const read = (source: File) =>
    new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
  let input = read(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (
      track &&
      !(await prepareVideo(track)) &&
      typeof VideoDecoder !== "undefined"
    ) {
      for (const transcode of [false, true]) {
        try {
          const converted = await compatible(file, transcode, signal, progress);
          input.dispose();
          input = read(converted);
          const replacement = await input.getPrimaryVideoTrack();
          if (replacement && (await prepareVideo(replacement))) break;
        } catch {
          signal.throwIfAborted();
        }
      }
    }
  } catch (e) {
    input.dispose();
    throw e;
  }

  return input;
}
// A B-frame can depend on a reference frame beyond the cut. Inspect the
// final GOP in decode order before allowing a packet copy.
async function cleanCut(
  input: Input,
  start: number,
  end: number,
  signal: AbortSignal,
) {
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return false;
    const sink = new EncodedPacketSink(track);
    const first = await sink.getKeyPacket(start, { verifyKeyPackets: true });
    if (!first || Math.abs(first.timestamp - start) > 1e-6) return false;
    const last = await sink.getKeyPacket(end - 1e-6, { metadataOnly: true });
    if (!last) return false;
    let outside = false,
      limit = 0,
      furthest = 0;
    for await (const p of sink.packets(last, undefined, {
      metadataOnly: true,
    })) {
      signal.throwIfAborted();
      if (++limit > 2000) return false;
      if (p.timestamp >= end) {
        if (p.type === "key") break;
        outside = true;
      } else {
        if (outside) return false;
        furthest = Math.max(furthest, p.timestamp + p.duration);
      }
    }
    return Math.abs(furthest - end) < 1e-5;
  } catch {
    return false;
  }
}
// The lock request must not delay export, even if permission is unavailable.
export async function encode(...args: Parameters<typeof convert>) {
  let closed = false,
    lock: WakeLockSentinel | undefined;
  async function acquire() {
    if (document.hidden || !navigator.wakeLock || (lock && !lock.released))
      return;
    try {
      const next = await navigator.wakeLock.request("screen");
      if (closed || (lock && !lock.released)) await next.release();
      else lock = next;
    } catch {
      /* Export also works without a screen lock. */
    }
  }
  args[7].throwIfAborted();
  void acquire();
  document.addEventListener("visibilitychange", acquire);
  try {
    const started = performance.now();
    const output = await convert(...args);
    const verifying = performance.now();
    const signal = args[7];
    signal.throwIfAborted();
    const check = new Input({
      source: new BlobSource(output.file),
      formats: ALL_FORMATS,
    });
    try {
      const track = await check.getPrimaryVideoTrack();
      if (!track || (await track.getCodec()) !== output.codec)
        throw Error("ตรวจสอบชนิดวิดีโอไม่ผ่าน");
      if (
        !args[10] &&
        !args[12]?.ratio &&
        !output.stats.path.startsWith("Smart") &&
        ((await track.getDisplayWidth()) !== args[2] ||
          (await track.getDisplayHeight()) !== args[3])
      )
        throw Error("ความละเอียดหลังส่งออกไม่ตรงกับที่เลือก");
      const [start, end] = await Promise.all([
        track.getFirstTimestamp(),
        track.computeDuration(),
      ]);
      let earliest = start;
      let frames = 0;
      for await (const packet of new EncodedPacketSink(track).packets(
        undefined,
        undefined,
        { metadataOnly: true },
      )) {
        signal.throwIfAborted();
        if (!Number.isFinite(packet.timestamp) || !packet.byteLength)
          throw Error("พบเฟรมวิดีโอไม่สมบูรณ์");
        earliest = Math.min(earliest, packet.timestamp);
        frames++;
      }
      const duration = end - earliest;
      const tolerance = Math.max(0.15, 2 / (args[11] || 24));
      if (
        !frames ||
        !(duration > 0) ||
        Math.abs(duration - output.expected) > tolerance
      )
        throw Error(
          "ระยะเวลาวิดีโอไม่ตรงกับช่วงที่เลือก (" +
            duration.toFixed(2) +
            " / " +
            output.expected.toFixed(2) +
            " วินาที)",
        );
      if (
        args[11] &&
        !args[1].speed &&
        !(args[1].trim?.ranges?.length > 1) &&
        Math.abs(frames - duration * args[11]) > 2
      )
        throw Error("จำนวนเฟรมหลังส่งออกไม่ตรงกับเฟรมเรตที่เลือก");
      output.stats.verify = performance.now() - verifying;
      output.stats.total = performance.now() - started;
      finishResize(output.stats, frames);
      return { file: output.file, frames, duration, stats: output.stats };
    } finally {
      check.dispose();
    }
  } finally {
    closed = true;
    document.removeEventListener("visibilitychange", acquire);
    void lock?.release().catch(() => {});
  }
}

// Avoid probing a failing GPU configuration on every clip in a queue.
const rejected = new Set<string>();
const probes = new Map<string, Promise<boolean>>();
async function acceleration(
  codec: "avc" | "hevc" | "vp9",
  config: {
    width: number;
    height: number;
    bitrate: number;
    frameRate?: number;
  },
  key: string,
) {
  if (
    typeof VideoEncoder === "undefined" ||
    rejected.has(key) ||
    safeVideoSurface
  )
    return false;
  if (!probes.has(key)) {
    if (probes.size >= 16) probes.clear();
    probes.set(
      key,
      canEncodeVideo(codec, {
        ...config,
        hardwareAcceleration: "prefer-hardware",
      }).catch(() => false),
    );
  }
  return probes.get(key)!;
}

async function convert(
  file: File,
  g: Grade,
  width: number,
  height: number,
  sourceSize: number[],
  mbps: number,
  webm: boolean,
  signal: AbortSignal,
  progress: (n: number) => void,
  keepInfo = true,
  composite?: (sample: VideoSample, canvas: HTMLCanvasElement) => Promise<void>,
  frameRate?: number,
  border?: VideoBorder,
  smart = false,
  autoEncoder = true,
  hevc = false,
): Promise<{
  file: File;
  expected: number;
  codec: string;
  stats: ExportStats;
}> {
  const stats = exportStats();
  const notify = progress;
  let lastUpdate = -Infinity;
  progress = (n) => {
    const now = performance.now();
    if (now - lastUpdate >= 100 || n >= 99) {
      lastUpdate = now;
      notify(n);
    }
  };
  const codec = webm ? "vp9" : hevc ? "hevc" : "avc";
  // Inspect the original packets before asking for a decoder. A compatible
  // AVC or HEVC stream can be remuxed even on a device that cannot decode it.
  signal.throwIfAborted();
  // Only bypass frame-rate conversion for a verified constant cadence.
  // Averages alone would incorrectly treat variable-frame-rate clips as CFR.
  if (frameRate && !composite && !webm && autoEncoder && !g.speed) {
    const check = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });
    try {
      const track = await check.getPrimaryVideoTrack();
      if (track) {
        const pts: number[] = [];
        let ok = true;
        for await (const p of new EncodedPacketSink(track).packets(
          undefined,
          undefined,
          { metadataOnly: true },
        )) {
          signal.throwIfAborted();
          if (
            pts.length >= 18000 ||
            Math.abs(p.duration - 1 / frameRate) > 0.0001
          ) {
            ok = false;
            break;
          }
          pts.push(p.timestamp);
        }
        pts.sort((a, b) => a - b);
        if (
          ok &&
          pts.length > 1 &&
          pts.every((t, i) => Math.abs(t - pts[0] - i / frameRate!) < 0.0001)
        )
          frameRate = undefined;
      }
    } catch {
      signal.throwIfAborted();
    } finally {
      check.dispose();
    }
  }
  let copyVideo = false;
  let input: Input;
  if (
    smart &&
    !composite &&
    !webm &&
    !frameRate &&
    !border?.ratio &&
    !g.speed &&
    !g.crop &&
    !g.stabilization?.power &&
    !g.keys?.length &&
    !g.cube &&
    !nodes(g).some(enabled) &&
    !(g.trim?.ranges?.length > 1) &&
    width === sourceSize[0] &&
    height === sourceSize[1]
  ) {
    const original = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });
    try {
      const track = await original.getPrimaryVideoTrack();
      copyVideo =
        !!track &&
        (await track.getCodec()) === codec &&
        (await track.getDisplayWidth()) === width &&
        (await track.getDisplayHeight()) === height &&
        (!g.trim ||
          (await cleanCut(original, g.trim.start, g.trim.end, signal)));
      if (copyVideo) input = original;
    } catch {
      /* Normal decoding handles unsupported sources. */
    } finally {
      if (!copyVideo) original.dispose();
    }
  }
  if (!input) signal.throwIfAborted();
  input ??= await videoInput(file, signal, progress);
  // Keep compressed output in Blob chunks, including random-access header
  // updates by the muxer. Never allocate a JS buffer the size of the movie.
  let parts: Blob[] = [],
    length = 0;
  const target = new StreamTarget(
    new WritableStream<StreamTargetChunk>({
      write({ position, data }) {
        const start = performance.now();
        signal.throwIfAborted();
        if (position === length) parts.push(new Blob([data]));
        else {
          const prev = new Blob(parts);
          const prefix =
            position > length
              ? [prev, new Uint8Array(position - length)]
              : [prev.slice(0, position)];
          parts = [
            new Blob([...prefix, data, prev.slice(position + data.byteLength)]),
          ];
        }
        length = Math.max(length, position + data.byteLength);
        stats.write += performance.now() - start;
      },
    }),
    { chunked: true, chunkSize: 2 * 1024 * 1024 },
  );
  const output = new Output({
    target,
    format: webm
      ? new WebMOutputFormat()
      : new Mp4OutputFormat({ fastStart: false }),
  });
  const canvas = document.createElement("canvas");
  const [outW, outH, innerW, innerH] = videoLayout(width, height, border);
  const framed = border?.ratio ? document.createElement("canvas") : canvas;
  const matte =
    framed !== canvas
      ? framed.getContext("2d", { alpha: false, ...videoSurface })
      : null;
  if (matte) {
    framed.width = outW;
    framed.height = outH;
    matte.fillStyle = border.color;
    matte.fillRect(0, 0, outW, outH);
    matte.imageSmoothingQuality = "high";
  }
  // Let the converter pass decoded samples straight to the encoder for plain exports.
  const plainColor =
    !composite &&
    !g.crop &&
    !g.keys?.length &&
    !g.cube &&
    !nodes(g).some(enabled) &&
    sourceSize[0] === width &&
    sourceSize[1] === height;
  const direct =
    !g.speed &&
    plainColor &&
    !matte &&
    !g.stabilization?.power &&
    !(g.trim?.ranges?.length > 1);
  // A frame, cut or stabilization alone needs no color shader or GPU readback.
  const plainContext =
    plainColor && !direct && !g.stabilization?.power && !matte
      ? canvas.getContext("2d", { alpha: false, ...videoSurface })
      : null;
  if (plainContext) {
    canvas.width = width;
    canvas.height = height;
  }
  const pipe =
    composite || direct || (plainColor && !g.stabilization?.power)
      ? null
      : pipeline(canvas, sourceSize[0], sourceSize[1], [width, height]);
  let job: Conversion | undefined;
  let hardware = false;
  let fast = false;
  let gpuScale: ReturnType<typeof gpuRenderer> | undefined;
  let scaleCanvas: HTMLCanvasElement | undefined;
  const config = {
    width: outW,
    height: outH,
    bitrate: Math.round(mbps * 1e6),
    frameRate,
  };
  const key = codec + JSON.stringify(config);
  // Small outputs use Canvas motion correction. They can still use the
  // bounded frame queue even though they skip direct WebGL frame upload.
  const smallMotion =
    !!g.stabilization?.power && Math.max(...sourceSize) < 1920;
  const canPipeline =
    autoEncoder &&
    !safeVideoSurface &&
    typeof VideoFrame !== "undefined" &&
    !g.crop &&
    !g.keys?.length &&
    !composite &&
    !!pipe;
  let directUpload = canPipeline && !smallMotion;
  function gradeFrame(sample: VideoSample, timestamp: number) {
    // Pass the original sample to the same stabilization shader used by
    // preview. It handles coded orientation, flipping and output scaling.
    if (directUpload && g.stabilization?.power) {
      try {
        pipe!.render(
          g,
          timestamp,
          true,
          sample,
          0,
          false,
          false,
          0,
          undefined,
          true,
        );
        stats.uploadFrames++;
        return canvas;
      } catch {
        directUpload = false;
        stats.reason = "Motion → Canvas";
      }
    }
    if (directUpload && !sample.rotation && !sample.flip) {
      let vf: VideoFrame | undefined;
      try {
        vf = sample.toVideoFrame();
        if (
          vf.displayWidth === sourceSize[0] &&
          vf.displayHeight === sourceSize[1] &&
          vf.codedWidth === vf.displayWidth &&
          vf.codedHeight === vf.displayHeight &&
          !["smpte2084", "arib-std-b67", "pq", "hlg"].includes(
            String(vf.colorSpace.transfer),
          )
        ) {
          pipe!.render(g, timestamp, true, sample, 0, false, false, 0, vf);
          if (
            stats.uploadFrames ||
            canvas.getContext("webgl2")!.getError() === 0
          ) {
            stats.uploadFrames++;
            return canvas;
          }
        }
      } catch {
        // A decoder may expose a frame format that WebGL cannot import.
      } finally {
        vf?.close();
      }
      stats.reason = "GPU → Canvas";
      directUpload = false;
    }
    if (!g.stabilization?.power)
      sample.draw(pipe!.context, 0, 0, sourceSize[0], sourceSize[1]);
    pipe!.render(g, timestamp, true, sample);
    return canvas;
  }
  const cancel = () => void job?.cancel().catch(() => {});
  try {
    signal.throwIfAborted();
    let frames = 0;
    // Yield only when a run of synchronous work could block progress or cancel.
    let lastYield = performance.now();
    function yieldDue() {
      const now = performance.now();
      if (now - lastYield < 40) return false;
      lastYield = now;
      return true;
    }
    // Map every retained sample to the compact output timeline. The conversion
    // has already shifted both tracks by the beginning of the outer interval.
    const ranges = g.trim?.ranges;
    const cuts = ranges?.length > 1;
    const gain = clipGain(g);
    const timed = !!(g.speed || g.fadeIn || g.fadeOut);
    const sourceTrack = await input.getPrimaryVideoTrack();
    if (!sourceTrack) throw Error("ไม่พบแทร็กวิดีโอ");
    // Packet order follows decoding, not presentation. Scan the reorder
    // window rather than subtracting the first IDR's PTS from the duration.
    const firstPacketTime = await sourceTrack.getFirstTimestamp();
    let firstTime = firstPacketTime;
    if (firstTime > 0) {
      let seen = 0;
      for await (const packet of new EncodedPacketSink(sourceTrack).packets(
        undefined,
        undefined,
        { metadataOnly: true },
      )) {
        firstTime = Math.min(firstTime, packet.timestamp);
        if (firstTime <= 0 || ++seen >= 32) break;
      }
    }
    const seconds = ranges?.length
      ? ranges.reduce((n, r) => n + r.to - r.from, 0)
      : g.trim
        ? g.trim.end - g.trim.start
        : (await sourceTrack.computeDuration()) - firstTime;
    const clock = timing(g, seconds);
    const [tags, accelerated, supported] = await Promise.all([
      keepInfo ? input.getMetadataTags() : undefined,
      !copyVideo && autoEncoder && !composite
        ? acceleration(codec, config, key)
        : false,
      hevc && !copyVideo
        ? canEncodeVideo("hevc", config).catch(() => false)
        : true,
      copyVideo
        ? input
            .computeDuration()
            .then((total) =>
              checkSpace((file.size * seconds) / Math.max(seconds, total)),
            )
        : checkSpace(estimateBytes(clock.duration, mbps)),
    ]);
    if (!supported) throw Error("อุปกรณ์ไม่รองรับ HEVC ที่ค่านี้ โปรดเลือก H.264");
    const created = keepInfo
      ? (tags?.creationTime ?? new Date(file.lastModified))
      : new Date();
    hardware = accelerated;
    let decoderHW = false;
    if (appleMobile && accelerated && codec !== "vp9" && seconds >= 2) {
      const choice = await chooseEncoder(codec, config, signal, seconds > 12);
      hardware = choice.hardware;
      stats.probe = choice.label;
    }
    if (
      autoEncoder &&
      !copyVideo &&
      !composite &&
      !safeVideoSurface &&
      typeof VideoDecoder !== "undefined"
    ) {
      // Conversion shares a hardware preference between decoder and encoder.
      // High-10 AVC, for example, may require software decode on an AVC device.
      const decode = await sourceTrack.getDecoderConfig().catch(() => null);
      if (
        !decode ||
        !(await VideoDecoder.isConfigSupported({
          ...decode,
          hardwareAcceleration: "prefer-hardware",
        })
          .then((r) => r.supported)
          .catch(() => false))
      )
        decoderHW = false;
      else decoderHW = true;
    }
    signal.throwIfAborted();

    function portions(t: number, duration: number) {
      const parts = [];
      let output = 0;
      for (const r of ranges) {
        const a = Math.max(r.from, t),
          b = Math.min(r.to, t + duration);
        if (b - a > 1e-6)
          parts.push({
            timestamp: output + a - r.from,
            duration: b - a,
            offset: a - t,
          });
        if (r.to >= t + duration) break;
        output += r.to - r.from;
      }
      return parts;
    }
    stats.path = copyVideo
      ? "Smart " + (hevc ? "HEVC" : "AVC")
      : hardware
        ? "Prefer HW"
        : "Auto";
    // Resize the decoded sample once into the grading surface. Avoid an
    // intermediate resized VideoFrame and an extra conversion per frame.
    const sw = await sourceTrack.getDisplayWidth(),
      sh = await sourceTrack.getDisplayHeight();
    const scaled =
      width < sw &&
      height < sh &&
      Math.abs(width * sh - height * sw) <= sw + sh;
    const scaledPlain =
      scaled &&
      direct &&
      autoEncoder &&
      !safeVideoSurface &&
      typeof VideoFrame !== "undefined";
    if (scaledPlain) {
      canvas.width = width;
      canvas.height = height;
    }
    const resizeContext = scaledPlain
      ? canvas.getContext("2d", { alpha: false, ...videoSurface })
      : null;
    const adaptive =
      appleMobile &&
      scaled &&
      !copyVideo &&
      !webm &&
      (canPipeline || resizeContext) &&
      width === sourceSize[0] &&
      height === sourceSize[1] &&
      seconds >= 2;
    const motion = g.stabilization?.power ? g.stabilization : undefined;
    const noMotion = motion ? { ...g, stabilization: undefined } : g;
    const active = nodes(g).filter(enabled);
    const simple =
      appleMobile &&
      canPipeline &&
      !g.cube &&
      active.length > 0 &&
      active.length <= 5 &&
      active.every(
        (n) =>
          !n.curves &&
          Object.entries(n.global).every(([k, v]) =>
            k === "nodeOpacity"
              ? v === 100
              : !v || ["exposure", "contrast", "temp", "tint"].includes(k),
          ),
      );
    const corrections = simple
      ? active.map(({ global: v }) => [
          v.exposure || 0,
          v.contrast || 0,
          v.temp || 0,
          v.tint || 0,
        ])
      : [];
    const lattice =
      canPipeline && !simple && !copyVideo && !webm && seconds >= 2
        ? exportLattice(g)
        : null;
    const canFuse = simple || !!lattice;
    const identity = [0, 0, 0, 0, 0, 1];
    function fused(
      frame: VideoSample | HTMLCanvasElement,
      t: number,
      stabilize: boolean,
    ) {
      if (!gpuScale) {
        const warmed = lattice && takeWarm(g);
        scaleCanvas = warmed?.canvas ?? document.createElement("canvas");
        scaleCanvas.width = width;
        scaleCanvas.height = height;
        gpuScale =
          warmed?.gpu ??
          gpuRenderer(
            scaleCanvas,
            true,
            false,
            null,
            false,
            corrections,
            lattice,
          );
        if (!gpuScale) throw Error("WebGL unavailable");
      }
      gpuScale.draw(
        frame,
        stabilize && motion ? motionAt(motion.path, t, motion.power) : identity,
        motion?.options?.fill ?? true,
      );
      return scaleCanvas!;
    }
    let stagedFusion = canFuse;
    let useGPU: boolean | undefined;
    const observe = resizeMonitor(stats);
    const trials = { canvas: [] as number[], gpu: [] as number[] };
    function resizeFrame(sample: VideoSample, t: number, probe = false) {
      if (!probe) observe();
      const staged = () => {
        const ctx = resizeContext || pipe!.context;
        if (motion)
          paint(ctx, sample, motionAt(motion.path, t, motion.power), motion.options?.fill ?? true);
        else sample.draw(ctx, 0, 0, width, height);
        if (plainColor) return ctx.canvas;
        if (stagedFusion) {
          try {
            return fused(ctx.canvas, t, false);
          } catch {
            stagedFusion = false;
          }
        }
        pipe!.render(noMotion, t, true, sample);
        return canvas;
      };
      const directScale = () => {
        if (plainColor || canFuse) return fused(sample, t, true);
        pipe!.render(g, t, true, sample, 0, false, false, 0, undefined, true);
        return canvas;
      };
      if (useGPU === undefined) {
        const routeKey = [
          sw,
          sh,
          width,
          height,
          sample.rotation,
          sample.flip,
          plainColor,
          !!motion,
          !!g.cube,
          nodes(g).length,
          sample.format,
          simple,
          codec,
          frameRate,
          fast,
          !!matte,
          !!g.trim,
          gain,
          timed,
          Math.ceil(mbps / 5),
          seconds > 12,
          navigator.userAgent,
          active.map((n) => Object.keys(n.global).sort().join(",")).join("|"),
        ].join("/");
        const choice = chooseResize(
          routeKey,
          sample,
          staged,
          directScale,
          trials,
          Math.min(width, height),
        );
        if (!choice) return probe ? canvas : staged();
        // Conversion supplies one sample at a time. Keep the initial
        // Canvas route for this job if its first frames were already emitted.
        useGPU = choice.gpu && (probe || !trials.canvas.length);
        if (choice.gpu !== useGPU) {
          // Save only the probe recommendation, not Canvas throughput as GPU data.
          recommendResize(stats, routeKey, choice.gpu);
        } else trackResize(stats, routeKey, useGPU);
        stats.resize = choice.detail;
        stats.path += useGPU ? " · GPU Resize" : " · Canvas Resize";
        if (canFuse && (useGPU || stagedFusion))
          stats.path += lattice ? " · Fused LUT" : " · Fused";
        if (!useGPU && !stagedFusion && gpuScale) {
          gpuScale.dispose();
          gpuScale = undefined;
          if (scaleCanvas) scaleCanvas.width = scaleCanvas.height = 0;
          scaleCanvas = undefined;
        }
      }
      if (probe) return canvas;
      if (useGPU) {
        try {
          const image = directScale();
          stats.uploadFrames++;
          return image;
        } catch {
          useGPU = false;
          stats.reason = "GPU → Canvas";
        }
      }
      return staged();
    }
    if (
      (copyVideo ||
        ((canPipeline || resizeContext) &&
          !webm &&
          !matte &&
          !frameRate &&
          width === sourceSize[0] &&
          height === sourceSize[1] &&
          (scaled || (width === sw && height === sh)) &&
          (scaled ||
            g.stabilization?.power ||
            (!(await sourceTrack.getRotation()) &&
              !(await sourceTrack.getFlip()))))) &&
      (!g.trim ||
        (!copyVideo &&
          !cuts &&
          g.trim.start >= 0 &&
          g.trim.end > g.trim.start)) &&
      !timed &&
      (autoEncoder || (!g.trim && (gain === 0 || gain === 1))) &&
      firstTime === 0
    ) {
      const audio = gain === 0 ? null : await input.getPrimaryAudioTrack();
      const audioCodec = await audio?.getCodec();
      if (
        !audio ||
        (audioCodec &&
          output.format.getSupportedAudioCodecs().includes(audioCodec) &&
          ((await audio.getFirstTimestamp()) === 0 ||
            ((g.trim || gain !== 1) &&
              (await audio.getFirstTimestamp()) < 0)) &&
          ((!g.trim && gain === 1) ||
            audioCodec.startsWith("pcm-") ||
            (audioCodec === "aac" &&
              typeof AudioEncoder !== "undefined" &&
              typeof AudioDecoder !== "undefined")))
      ) {
        fast = true;
        stats.parallel = !copyVideo;
        if (!copyVideo) {
          if (appleMobile) pipe?.captureImmediately();
          if (scaled && !g.stabilization?.power) directUpload = false;
          stats.decoder = decoderHW ? "HW" : "Auto";
          stats.encoder = hardware ? "HW" : "Auto";
          stats.path = (appleMobile ? "iOS " : "") + "Pipeline";
        }
        if (g.trim) stats.path += " · Trim";
        if (audio && gain !== 1) stats.path += " · Gain";
        const resizeMotion =
          (smallMotion || (appleMobile && scaled)) && !copyVideo && motion;
        if (resizeMotion && !adaptive)
          stats.path += scaled ? " · Resize + Motion" : " · Motion";
        output.setMetadataTags({ ...tags, creationTime: created });
        let singlePass = canFuse && !scaled;
        if (singlePass) stats.path += lattice ? " · Fused LUT" : " · Fused";
        await pumpFrames({
          copy: copyVideo,
          trim: g.trim,
          gain,
          track: sourceTrack,
          audio,
          output,
          signal,
          stats,
          duration: seconds,
          progress,
          codec: hevc ? "hevc" : "avc",
          bitrate: config.bitrate,
          hardware,
          decoderHW,
          maxQueue: queueLimit(outW, outH),
          probe: adaptive
            ? (sample) => {
                const start = performance.now();
                resizeFrame(sample, sample.timestamp, true);
                stats.render += performance.now() - start;
                return useGPU !== undefined;
              }
            : undefined,
          render: (sample) => {
            if (adaptive) return resizeFrame(sample, sample.timestamp);
            if (singlePass) {
              try {
                const image = fused(sample, sample.timestamp, true);
                stats.uploadFrames++;
                return image;
              } catch {
                singlePass = false;
                stats.path = stats.path.replace(/ · Fused( LUT)?/, "");
              }
            }
            if (resizeMotion) {
              const ctx = pipe!.context;
              paint(
                ctx,
                sample,
                motionAt(motion.path, sample.timestamp, motion.power),
                motion.options?.fill ?? true,
              );
              if (plainColor) return ctx.canvas;
              pipe!.render(noMotion, sample.timestamp, true, sample);
              return canvas;
            }
            if (plainColor && g.stabilization?.power)
              return pipe!.base(g, sample.timestamp, sample);
            if (!resizeContext) return gradeFrame(sample, sample.timestamp);
            sample.draw(resizeContext, 0, 0, width, height);
            return canvas;
          },
        });
      }
    }
    if (!fast) {
      hardware = hardware && decoderHW;
      if (!copyVideo) {
        stats.path = "Conversion";
        stats.decoder = stats.encoder = hardware ? "HW" : "Auto";
        stats.reason = g.trim
          ? "Trim"
          : timed
            ? "Timing"
            : matte
              ? "Border"
              : !directUpload
                ? "Canvas"
                : frameRate
                  ? "FPS"
                  : "ขนาด ทิศทาง หรือเสียง";
      }
      // Conversion's packet-copy path skips leading pictures in open GOPs.
      // Use its decoder instead if the raw pump cannot preserve the audio.
      if (copyVideo && firstTime < firstPacketTime)
        throw Error("Open GOP requires decoding");
      // For trimmed/retimed or audio-adjusted clips avoid scaling inside
      // Conversion and copying that intermediate frame into the grade pass.
      const directCrop =
        !!g.crop && !motion && !composite && !safeVideoSurface && autoEncoder;
      const directBorder =
        !!matte && plainColor && !motion && !safeVideoSurface && autoEncoder;
      const resizeInProcess =
        (adaptive && !direct && !plainColor) || directCrop || directBorder;
      if (directCrop || directBorder)
        stats.path += directCrop ? " · Direct Crop" : " · Direct Border";
      job = await Conversion.init({
        input,
        output,
        tracks: "primary",
        copy: { boundaryTolerance: 0, shiftTolerance: 0 },
        tags: keepInfo
          ? (tags) => ({
              ...tags,
              creationTime: created,
            })
          : { creationTime: created },
        trim: g.trim ? { start: g.trim.start, end: g.trim.end } : undefined,
        audio:
          gain === 0
            ? { discard: true }
            : cuts || gain !== 1 || timed
              ? {
                  forceTranscode: true,
                  process(s) {
                    const { numberOfChannels, sampleRate } = s;
                    const pieces = cuts
                      ? portions(s.timestamp + g.trim.start, s.duration)
                      : [
                          {
                            timestamp: s.timestamp,
                            duration: s.duration,
                            offset: 0,
                          },
                        ];
                    return pieces.flatMap((part) => {
                      const frameOffset = Math.round(part.offset * sampleRate);
                      const frameCount = !cuts
                        ? s.numberOfFrames
                        : Math.min(
                            s.numberOfFrames,
                            Math.round(
                              (part.offset + part.duration) * sampleRate,
                            ),
                          ) - frameOffset;
                      if (frameCount <= 0) return [];
                      const data = new Float32Array(
                        frameCount * numberOfChannels,
                      );
                      s.copyTo(data, {
                        format: "f32",
                        planeIndex: 0,
                        frameOffset,
                        frameCount,
                      });
                      if (timed) {
                        const adjusted = retimeAudio(
                          clock,
                          data,
                          numberOfChannels,
                          sampleRate,
                          Math.max(0, part.timestamp),
                          gain,
                        );
                        return adjusted.data.length
                          ? [
                              new AudioSample({
                                ...adjusted,
                                format: "f32",
                                sampleRate,
                                numberOfChannels,
                              }),
                            ]
                          : [];
                      }
                      if (gain !== 1)
                        for (let i = 0; i < data.length; i++) data[i] *= gain;
                      return [
                        new AudioSample({
                          data,
                          format: "f32",
                          sampleRate,
                          numberOfChannels,
                          timestamp: Math.max(0, part.timestamp),
                        }),
                      ];
                    });
                  },
                }
              : undefined,
        video: copyVideo
          ? { codec }
          : {
              frameRate,
              width: resizeInProcess ? sw : sourceSize[0],
              height: resizeInProcess ? sh : sourceSize[1],
              processedWidth: outW,
              processedHeight: outH,
              fit: "fill",
              allowTransformationMetadata: false,
              codec: codec,
              bitrate: Math.round(mbps * 1e6),
              hardwareAcceleration: hardware
                ? "prefer-hardware"
                : "no-preference",
              forceTranscode: true,
              process: direct
                ? undefined
                : (sample) => {
                    signal.throwIfAborted();
                    const parts = cuts
                      ? portions(
                          sample.timestamp + g.trim.start,
                          sample.duration,
                        )
                      : g.speed
                        ? [
                            {
                              timestamp: sample.timestamp,
                              duration: sample.duration,
                            },
                          ]
                        : null;
                    if (parts && !parts.length) return null;
                    if (composite) {
                      frames++;
                      return composite(sample, canvas).then(async () => {
                        // Allow the progress meter and cancellation to run during fast encodes.
                        if (yieldDue()) await yieldExport();
                        signal.throwIfAborted();
                        return canvas;
                      });
                    }
                    const timestamp = sample.timestamp + (g.trim?.start ?? 0);
                    const left = Math.floor((outW - innerW) / 2);
                    const top = Math.floor((outH - innerH) / 2);
                    let result = framed;
                    if (plainColor && !g.stabilization?.power) {
                      if (matte) sample.draw(matte, left, top, innerW, innerH);
                      else sample.draw(plainContext, 0, 0, width, height);
                    } else {
                      let image = canvas;
                      if (plainColor) image = pipe.base(g, timestamp, sample);
                      else {
                        const started = performance.now();
                        if (directCrop)
                          pipe!.render(
                            g,
                            timestamp,
                            true,
                            sample,
                            0,
                            false,
                            false,
                            0,
                            undefined,
                            false,
                            true,
                          );
                        else if (resizeInProcess)
                          image = resizeFrame(sample, timestamp);
                        else if (
                          lattice &&
                          stagedFusion &&
                          sample.displayWidth === width &&
                          sample.displayHeight === height
                        ) {
                          try {
                            image = fused(sample, timestamp, true);
                          } catch {
                            stagedFusion = false;
                            gradeFrame(sample, timestamp);
                          }
                        } else gradeFrame(sample, timestamp);
                        stats.render += performance.now() - started;
                      }
                      if (matte)
                        matte.drawImage(image, left, top, innerW, innerH);
                      else result = image;
                    }
                    if (parts) {
                      frames++;
                      return parts.map(
                        ({ timestamp, duration }) =>
                          new VideoSample(result, {
                            timestamp: Math.max(0, clock.output(timestamp)),
                            duration:
                              clock.output(timestamp + duration) -
                              clock.output(timestamp),
                          }),
                      );
                    }
                    frames++;
                    if (yieldDue()) return yieldExport().then(() => result);
                    return result;
                  },
            },
      });
      if (
        !job.isValid ||
        job.discardedTracks.some(
          (d) =>
            d.track.isVideoTrack() ||
            (d.track.isAudioTrack() &&
              !(gain === 0 && d.reason === "discarded_by_user")),
        )
      )
        throw Error("อุปกรณ์นี้ส่งออกภาพหรือเสียงในรูปแบบนี้ไม่ได้ ลองเปลี่ยนชนิดไฟล์");
      signal.throwIfAborted();
      signal.addEventListener("abort", cancel);
      let lastPercent = -1;
      job.onProgress = (n) => {
        const percent = Math.floor(100 * n);
        if (percent !== lastPercent) progress((lastPercent = percent));
      };
      const jobStart = performance.now();
      await job.execute();
      stats.conversion = performance.now() - jobStart;
    }
    signal.throwIfAborted();
    if ((!fast && !direct && !frames) || !length) throw Error("ไม่พบเฟรมวิดีโอ");
    const ext = webm ? "webm" : "mp4";
    return {
      stats,
      expected: clock.duration,
      codec,
      file: new File(parts, "StudioBN-" + Date.now() + "." + ext, {
        type: "video/" + ext,
        lastModified: created.getTime(),
      }),
    };
  } catch (error) {
    signal.throwIfAborted();
    if (hardware && /VideoEncoder|Encoding task failed/i.test(String(error))) {
      if (rejected.size >= 16) rejected.clear();
      rejected.add(key);
    }
    // A driver may accept a configuration but reject the first frame.
    // Retry with the browser default, preserving size, bitrate and frame rate.
    if (
      !signal.aborted &&
      !composite &&
      (fast ||
        copyVideo ||
        (hardware &&
          /encod|decod|codec|unsupported configuration|อุปกรณ์นี้ส่งออก/i.test(
            String(error),
          )))
    ) {
      parts = [];
      return convert(
        file,
        g,
        width,
        height,
        sourceSize,
        mbps,
        webm,
        signal,
        progress,
        keepInfo,
        undefined,
        frameRate,
        border,
        false,
        false,
        hevc,
      ).then((result) => {
        result.stats.retries++;
        result.stats.probe ||= stats.probe;
        result.stats.reason =
          String(error).slice(0, 120) + " · " + result.stats.reason;
        return result;
      });
    }
    // WebKit may accept AVC level 3.0 but reject the first actual frame.
    // At these dimensions 4 Mbps selects level 2.2 without rescaling or retiming.
    // Only retry a seekable source, never a stateful collage reader.
    if (
      !signal.aborted &&
      !composite &&
      !appleMobile &&
      !webm &&
      !hevc &&
      mbps > 4 &&
      mbps <= 10 &&
      Math.ceil(outW / 16) * Math.ceil(outH / 16) <= 1620 &&
      /VideoEncoder|Encoding task failed/i.test(String(error))
    ) {
      return convert(
        file,
        g,
        width,
        height,
        sourceSize,
        4,
        false,
        signal,
        progress,
        keepInfo,
        undefined,
        frameRate,
        border,
        false,
        false,
        hevc,
      ).then((result) => {
        result.stats.retries++;
        result.stats.probe ||= stats.probe;
        result.stats.reason =
          String(error).slice(0, 120) + " · " + result.stats.reason;
        return result;
      });
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    gpuScale?.dispose();
    if (scaleCanvas) scaleCanvas.width = scaleCanvas.height = 0;
    pipe?.dispose();
    canvas.width = canvas.height = 0;
    if (framed !== canvas) framed.width = framed.height = 0;
    parts = [];
    input.dispose();
  }
}
