import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  EncodedVideoPacketSource,
  VideoSampleSink,
  VideoSampleSource,
  VideoSample,
  type InputVideoTrack,
  type Output,
  type InputAudioTrack,
  EncodedPacketSink,
  EncodedAudioPacketSource,
} from "mediabunny";

// Give input and cancellation a turn without nested timer clamping.
// One channel for the module, with a FIFO for concurrent conversion jobs.
let channel: MessageChannel | undefined;
const resumes: Array<() => void> = [];
export function yieldExport() {
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => resumes.shift()?.();
  }
  return new Promise<void>((resolve) => {
    resumes.push(resolve);
    channel!.port2.postMessage(0);
  });
}

// Wall-clock waits, not hardware utilization. Decode can overlap encoder
// backpressure, and WebGL submits commands before the GPU finishes them.
export function exportStats() {
  return {
    path: "",
    conversion: 0,
    total: 0,
    remoteTotal: 0,
    decodeWait: 0,
    render: 0,
    encodeWait: 0,
    write: 0,
    verify: 0,
    uploadFrames: 0,
    parallel: false,
    decoder: "",
    encoder: "",
    probe: "",
    resize: "",
    queue: 0,
    retries: 0,
    reason: "",
  };
}
export type ExportStats = ReturnType<typeof exportStats>;

// Leave headroom for the decoder and shader textures. The pump also
// holds the next snapshot while waiting for an encoder slot.
export function queueLimit(width: number, height: number) {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  const low = cores <= 2 || (memory != null && memory <= 2);
  const budget = low
    ? 32
    : cores >= 8 && (memory ?? 4) >= 8
      ? 160
      : cores >= 6
        ? 128
        : 96;
  return Math.max(
    1,
    Math.min(
      low ? 2 : cores >= 8 ? 6 : cores >= 6 ? 5 : 3,
      Math.floor((budget * 1048576) / (width * height * 4)) - 1,
    ),
  );
}

export async function pumpFrames(options: {
  track: InputVideoTrack;
  audio: InputAudioTrack | null;
  output: Output;
  signal: AbortSignal;
  codec: "avc" | "hevc";
  bitrate: number;
  hardware: boolean;
  decoderHW: boolean;
  maxQueue: number;
  trim?: { start: number; end: number };
  gain: number;
  probe?: (sample: VideoSample) => boolean;
  copy: boolean;
  stats: ExportStats;
  duration: number;
  progress: (value: number) => void;
  render: (sample: VideoSample) => HTMLCanvasElement;
}) {
  const { track, audio, output, signal, stats, render } = options;
  const hardwareAcceleration = options.hardware
    ? "prefer-hardware"
    : "no-preference";
  const video = options.copy
    ? new EncodedVideoPacketSource(options.codec)
    : new VideoSampleSource({
        codec: options.codec,
        bitrate: options.bitrate,
        hardwareAcceleration,
      });
  const { trim, gain } = options;
  const startTime = trim?.start ?? 0,
    endTime = trim?.end;
  const audioCodec = await audio?.getCodec();
  const sound = audioCodec
    ? trim || gain !== 1
      ? new AudioSampleSource({ codec: audioCodec, bitrate: 192000 })
      : new EncodedAudioPacketSource(audioCodec)
    : null;
  if (audio && !sound) throw Error("Missing audio codec");
  output.addVideoTrack(
    video,
    options.copy
      ? { transformationMatrix: await track.getTransformationMatrix() }
      : {},
  );
  if (sound) output.addAudioTrack(sound);
  const cancel = () => void output.cancel().catch(() => {});
  signal.throwIfAborted();
  await output.start();
  signal.addEventListener("abort", cancel);
  const tasks: Promise<void>[] = [];
  let failed = false;
  try {
    signal.throwIfAborted();
    tasks.push(
      (async () => {
        if (!sound || !audio) return;
        if (sound instanceof AudioSampleSource) {
          // Clip at sample boundaries, including partial packets at either end.
          const sink = new AudioSampleSink(audio);
          let written = 0;
          for await (const s of sink.samples(startTime, endTime)) {
            try {
              if (failed) return;
              signal.throwIfAborted();
              const { sampleRate, numberOfChannels } = s;
              const offset = Math.round((s.timestamp - startTime) * sampleRate);
              const frameOffset = Math.max(0, -offset);
              const frameCount =
                Math.min(
                  s.numberOfFrames,
                  Math.round(options.duration * sampleRate) - offset,
                ) - frameOffset;
              if (frameCount <= 0) continue;
              const data = new Float32Array(frameCount * numberOfChannels);
              s.copyTo(data, {
                format: "f32",
                planeIndex: 0,
                frameOffset,
                frameCount,
              });
              if (gain !== 1)
                for (let i = 0; i < data.length; i++) data[i] *= gain;
              const sample = new AudioSample({
                data,
                format: "f32",
                numberOfChannels,
                sampleRate,
                timestamp: (offset + frameOffset) / sampleRate,
              });
              try {
                await sound.add(sample);
                written += frameCount;
              } finally {
                sample.close();
              }
            } finally {
              s.close();
            }
          }
          if (!written) throw Error("No audio samples in selection");
          sound.close();
          return;
        }
        const decoderConfig = await audio.getDecoderConfig();
        if (!decoderConfig) throw Error("Audio configuration missing");
        let first = true;
        for await (const packet of new EncodedPacketSink(audio).packets()) {
          if (failed) return;
          signal.throwIfAborted();
          await sound.add(packet, first ? { decoderConfig } : undefined);
          first = false;
        }
        sound.close();
      })(),
    );
    tasks.push(
      (async () => {
        if (video instanceof EncodedVideoPacketSource) {
          // Preserve leading B frames with PTS earlier than the first IDR.
          const decoderConfig = await track.getDecoderConfig();
          if (!decoderConfig) throw Error("Video configuration missing");
          let first = true,
            percent = -1;
          for await (const packet of new EncodedPacketSink(track).packets()) {
            if (failed) return;
            signal.throwIfAborted();
            await video.add(packet, first ? { decoderConfig } : undefined);
            first = false;
            const value = Math.min(
              99,
              Math.floor((100 * packet.timestamp) / options.duration),
            );
            if (value > percent) options.progress((percent = value));
          }
          video.close();
          return;
        }
        const sink = new VideoSampleSink(track, {
          hardwareAcceleration: options.decoderHW
            ? "prefer-hardware"
            : "no-preference",
        });
        let lastPercent = -1,
          lastYield = performance.now(),
          last = -Infinity;
        let waiting = lastYield;
        // Keep adds ordered. Allow a small backlog only when the encoder
        // has room, reducing retained GPU surfaces under sustained pressure.
        const queue: Promise<void>[] = [];
        // Start with one frame of overlap on larger devices, then use
        // observed backpressure to avoid retaining slow GPU surfaces.
        let depth =
          navigator.hardwareConcurrency >= 6
            ? Math.min(2, options.maxQueue)
            : 1;
        let average = 0,
          observations = 0;
        // Monitor end-to-end throughput, not device temperature. Reduce
        // retained surfaces on sustained slowdown and ramp up on recovery.
        let limit = options.maxQueue;
        let windowStart = 0,
          baseline = 0,
          windowFrames = 0,
          slower = 0;
        const drain = async () => {
          const t = performance.now();
          if (!windowStart) windowStart = t;
          if (++windowFrames >= 24) {
            const elapsed = t - windowStart;
            if (!baseline || elapsed < baseline) baseline = elapsed;
            slower = elapsed > baseline * 1.35 ? slower + 1 : 0;
            if (slower >= 2) {
              limit = Math.max(1, limit - 1);
              depth = Math.min(depth, limit);
              slower = 0;
            } else if (elapsed < baseline * 1.1)
              limit = Math.min(options.maxQueue, limit + 1);
            windowFrames = 0;
            windowStart = t;
          }
          while (queue.length >= depth) await queue.shift();
          const ms = performance.now() - t;
          stats.encodeWait += ms;
          average += (ms - average) * 0.25;
          if (ms > 32 || ++observations >= 12) {
            if (ms > 32 || average > 12) depth = Math.max(1, depth - 1);
            else if (average > 0.7) depth = Math.min(limit, depth + 1);
            else depth = Math.max(1, depth - 1);
            observations = 0;
          }
        };
        // Keep the first two samples only until the third measurement.
        // Feed the same decoded frames back in order, without seeking.
        async function* measured() {
          const held: VideoSample[] = [];
          let probe = options.probe;
          try {
            for await (const sample of sink.samples(startTime, endTime)) {
              if (probe) {
                held.push(sample);
                signal.throwIfAborted();
                const start = performance.now();
                const ready = probe(sample);
                waiting += performance.now() - start;
                if (!ready && held.length < 3) continue;
                probe = undefined;
                while (held.length) yield held.shift()!;
              } else yield sample;
            }
            while (held.length) yield held.shift()!;
          } finally {
            for (const frame of held) frame.close();
          }
        }
        try {
          for await (const sample of options.probe
            ? measured()
            : sink.samples(startTime, endTime)) {
            stats.decodeWait += performance.now() - waiting;
            let snapshot: VideoSample;
            try {
              if (failed) return;
              signal.throwIfAborted();
              const timestamp = Math.max(0, sample.timestamp - startTime);
              const duration = trim
                ? Math.min(trim.end, sample.timestamp + sample.duration) -
                  Math.max(startTime, sample.timestamp)
                : sample.duration;
              if (duration <= 1e-7 && trim) continue;
              if (timestamp <= last || duration <= 0)
                throw Error("Invalid sample timing");
              last = timestamp;
              const t = performance.now();
              snapshot = new VideoSample(render(sample), {
                timestamp,
                duration,
              });
              stats.render += performance.now() - t;
            } finally {
              sample.close();
            }
            try {
              await drain();
              signal.throwIfAborted();
              const pending = (queue[queue.length - 1] ?? Promise.resolve())
                .then(() => {
                  signal.throwIfAborted();
                  return video.add(snapshot);
                })
                .finally(() => snapshot.close());
              queue.push(pending);
              stats.queue = Math.max(stats.queue, queue.length);
              // Observe early errors while waiting for the next decoder sample.
              void pending.catch(() => {});
            } catch (error) {
              snapshot.close();
              throw error;
            }
            const percent = Math.min(
              99,
              Math.floor((last * 100) / options.duration),
            );
            if (percent !== lastPercent)
              options.progress((lastPercent = percent));
            if (performance.now() - lastYield > 40) {
              await yieldExport();
              lastYield = performance.now();
            }
            waiting = performance.now();
          }
        } finally {
          await queue[queue.length - 1];
        }
        video.close();
      })(),
    );
    await Promise.all(tasks);
    signal.throwIfAborted();
    const t = performance.now();
    await output.finalize();
    stats.encodeWait += performance.now() - t;
    options.progress(100);
  } catch (error) {
    failed = true;
    cancel();
    await Promise.allSettled(tasks);
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
