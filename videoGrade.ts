import { videoMemory } from "./videoMemory";
import { videoSurface, stripDecoder } from "./videoSurface";
import { filmDefaults } from "./filmSettings";
import { previewFrames } from "./previewFrames";
import { atTime, type VideoKey } from "./videoKeys";
import { defaults, renderer, preparePreviewShader } from "./engine";
import { bounds, geometryOf } from "./geometry";
import { createRenderer } from "./stabilization/renderer.js";
import { paint, sample } from "./stabilization/motion.js";
import { nodes, renderNodes, type ColorNode } from "./gradeStack";
export type Grade = ColorNode & {
  lutName?: string;
  cube?: Awaited<ReturnType<typeof import("./Cube").readCube>>;
  lutAmount?: number;
  keys?: VideoKey[];
  speed?: [number, number, number];
  fadeIn?: number;
  fadeOut?: number;
  volume?: number;
  muted?: boolean;
  upstream?: ColorNode[];
  downstream?: ColorNode[];
  trim?: {
    start: number;
    end: number;
    ranges?: { from: number; to: number }[];
  };
  stabilization?: { path: number[][]; power: number; profile?: number; options?: import("./MotionSettings").MotionOptions };
  crop?: Record<string, any>;
};
// Match the preview and encoded sample amplitudes, with finer control near silence.
export function clipGain({
  volume = 100,
  muted = false,
}: Pick<Grade, "volume" | "muted">) {
  return muted ? 0 : (Math.max(0, Math.min(100, volume)) / 100) ** 2;
}
export const hasValues = (values: Record<string, number>) =>
  Object.keys(values).length > 0;
export function dimensions(w: number, h: number, short: number) {
  const scale = Math.min(1, short / Math.min(w, h));
  return [w, h].map((x) => Math.max(2, Math.round((x * scale) / 2) * 2));
}
export const clock = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
export function videoURL(file: File) {
  const type = /\.(mp4|m4v)$/i.test(file.name)
    ? "video/mp4"
    : /\.mov$/i.test(file.name)
      ? "video/quicktime"
      : file.type;
  return URL.createObjectURL(
    type === file.type ? file : file.slice(0, file.size, type),
  );
}

export async function videoCover(video: HTMLVideoElement, limit = 320) {
  const { videoWidth: w, videoHeight: h } = video;
  const k = Math.min(1, limit / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d", videoSurface)!.drawImage(video, 0, 0, c.width, c.height);
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(Error("สร้างภาพตัวอย่างไม่ได้"))),
      "image/jpeg",
      0.82,
    ),
  );
}

// Encode the temporary gallery tile once, in parallel with metadata.
let tile: Promise<Blob> | undefined;
function placeholder() {
  return tile ??= new Promise<Blob>((resolve) => {
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 100;
    const ctx = c.getContext("2d", videoSurface)!;
    ctx.fillStyle = "#22252b";
    ctx.fillRect(0, 0, 160, 100);
    ctx.fillStyle = "#ccc";
    ctx.font = "30px sans-serif";
    ctx.fillText("▶", 68, 62);
    c.toBlob(resolve, "image/jpeg");
  });
}

// Reading container metadata does not require decoding a frame. Keep a valid
// clip even if iOS suspends the offscreen player before loadeddata.
export async function videoThumb(file: File, limit = 320, opening = false) {
  const video = document.createElement("video");
  const url = videoURL(file);
  video.muted = true;
  video.playsInline = true;
  // For a single import the editor decoder supplies the cover on loadeddata.
  video.preload = opening ? "metadata" : "auto";
  let input: import("mediabunny").Input | undefined,
    closed = false,
    timer: number;
  const dimensions = (width: number, height: number, duration: number) => {
    if (!(width > 0 && height > 0 && duration > 0 && Number.isFinite(duration)))
      throw Error("อ่านข้อมูลวิดีโอไม่ได้");
    return { width, height, duration };
  };
  const native = new Promise<ReturnType<typeof dimensions>>(
    (resolve, reject) => {
      video.onloadedmetadata = () => {
        try {
          resolve(
            dimensions(video.videoWidth, video.videoHeight, video.duration),
          );
        } catch (e) {
          reject(e);
        }
      };
      video.onerror = () => reject(Error("อุปกรณ์นี้อ่านวิดีโอรูปแบบนี้ไม่ได้"));
    },
  );
  const cover = new Promise<Blob | null>((resolve) => {
    if (opening) return resolve(null);
    video.onloadeddata = () =>
      videoCover(video, limit).then(resolve, () => resolve(null));
    video.addEventListener("error", () => resolve(null), { once: true });
  });
  const container = async () => {
    if (closed) throw Error();
    const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } =
      await import("mediabunny");
    if (closed) throw Error();
    input = new Input({ source: new BlobSource(file, videoMemory.read), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("ไม่พบแทร็กวิดีโอ");
    const [w, h, seconds] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.getDurationFromMetadata(),
    ]);
    const info = dimensions(w, h, seconds || (await track.computeDuration()));
    return { info, track, VideoSampleSink };
  };
  try {
    video.src = url;
    video.load();
    if (opening) void placeholder();
    // Give the native metadata reader a head start. Avoid a second parser
    // and loading the demuxer bundle on the common single-file path.
    const parsed = opening
      ? new Promise<void>(resolve => setTimeout(resolve, 100)).then(container)
      : container();
    const metadata = Promise.any([native, parsed.then((v) => v.info)]).catch(
      () => {
        throw Error("อ่านข้อมูลคลิปไม่ได้ กรุณาตรวจสอบไฟล์วิดีโอ");
      },
    );
    const info = await Promise.race([
      metadata,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(Error("อ่านข้อมูลวิดีโอไม่สำเร็จ โปรดตรวจสอบว่าไฟล์ดาวน์โหลดลงเครื่องครบแล้ว")), 15000);
      }),
    ]);
    clearTimeout(timer);
    const fallback = async () => {
      const { track, VideoSampleSink } = await parsed;
      if (closed || !(await track.canDecode())) return null;
      const frame = await new VideoSampleSink(track, stripDecoder).getSample(
        await track.getFirstTimestamp(),
      );
      if (!frame) return null;
      try {
        const k = Math.min(1, limit / Math.max(info.width, info.height));
        const c = new OffscreenCanvas(
          Math.max(1, Math.round(info.width * k)),
          Math.max(1, Math.round(info.height * k)),
        );
        frame.draw(c.getContext("2d", videoSurface)!, 0, 0, c.width, c.height);
        return await c.convertToBlob({ type: "image/jpeg", quality: 0.82 });
      } finally {
        frame.close();
      }
    };
    const thumb = opening
      ? null
      : ((await Promise.race([
          cover,
          new Promise<null>((resolve) => {
            timer = window.setTimeout(() => resolve(null), 450);
          }),
        ])) ??
        (await Promise.race([
          Promise.any([
            fallback().then((b) => {
              if (!b) throw Error();
              return b;
            }),
            cover.then((b) => {
              if (!b) throw Error();
              return b;
            }),
          ]).catch(() => null),
          new Promise<null>((resolve) => {
            clearTimeout(timer);
            timer = window.setTimeout(() => resolve(null), 1200);
          }),
        ])));
    if (thumb) return { ...info, thumb, video: true, needsCover: false };
    return {
      ...info,
      thumb: await placeholder(),
      video: true,
      needsCover: true,
    };
  } finally {
    closed = true;
    clearTimeout(timer);
    video.onloadedmetadata = video.onloadeddata = video.onerror = null;
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
    input?.dispose();
  }
}
export const gradeEdited = (g: Grade) =>
  !!(
    g.speed ||
    g.fadeIn ||
    g.fadeOut ||
    g.lutName ||
    g.keys?.length ||
    g.muted ||
    (g.volume ?? 100) !== 100 ||
    g.name ||
    g.upstream?.length ||
    g.downstream?.length ||
    g.curves ||
    g.trim ||
    g.crop ||
    g.stabilization?.power ||
    hasValues(g.global)
  );
export function cropSettings(a) {
  if (
    !a.rotation &&
    !a.ratio &&
    a.crop === 100 &&
    a.x === 50 &&
    a.y === 50 &&
    !a.angle &&
    !a.mirror &&
    !a.tiltH &&
    !a.tiltV &&
    !a.projection &&
    !a.stretch &&
    !a.scaleDelta &&
    !a.shiftX &&
    !a.shiftY &&
    !a.distortion
  )
    return undefined;
  const {
    tiltH,
    tiltV,
    projection,
    stretch,
    scaleDelta,
    shiftX,
    shiftY,
    distortion,
  } = a;
  return {
    ...geometryOf(a),
    tiltH,
    tiltV,
    projection,
    stretch,
    scaleDelta,
    shiftX,
    shiftY,
    distortion,
  };
}
// Grade edits replace immutable settings. Renaming, selecting or changing
// audio leaves the ordered pixel inputs intact, including any keyframes.
function sameVisuals(a: Grade, b: Grade) {
  if (
    a.crop !== b.crop ||
    a.stabilization !== b.stabilization ||
    a.keys !== b.keys ||
    a.cube !== b.cube ||
    a.lutAmount !== b.lutAmount
  )
    return false;
  if (a.upstream === b.upstream && a.downstream === b.downstream)
    return (
      a.global === b.global &&
      a.disabled === b.disabled &&
      a.curves === b.curves
    );
  const left = nodes(a),
    right = nodes(b);
  return (
    left.length === right.length &&
    left.every(
      (n, i) =>
        n.global === right[i].global &&
        n.curves === right[i].curves &&
        n.disabled === right[i].disabled,
    )
  );
}

export function pipeline(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  output?: number[],
  sourceSize = Math.max(width, height),
) {
  let draw: ReturnType<typeof renderer>;
  function buffer() {
    return document.createElement("canvas").getContext("2d", { alpha: false, ...videoSurface })!;
  }
  let context = buffer();
  let crop = buffer();
  // Each pipeline holds only its latest transform. Adaptive preview may
  // change source dimensions without changing the immutable crop settings.
  let transform: { settings: Grade["crop"]; width: number; height: number;
    ow: number; oh: number; matrix: DOMMatrix } | undefined;
  let motion: CanvasRenderingContext2D;
  let source = context.canvas;
  source.width = width;
  source.height = height;
  let playback: CanvasRenderingContext2D;
  let stable: ReturnType<typeof createRenderer>;
  function base(g: Grade, time: number, frame: any = source, limit = 0) {
    previous = undefined; // Direct playback and crop previews may reuse this surface.
    const m = g.stabilization;
    // Apply the same pose directly into a small reusable surface. Avoid a
    // full video texture upload and a second GPU context during reduced-resolution playback.
    if (
      !output &&
      limit &&
      (limit < Math.max(width, height) ||
        (m?.power && frame.paused === false && limit <= 1280)) &&
      frame !== source
    ) {
      const ratio = limit / Math.max(width, height);
      const w = Math.max(1, Math.round(width * ratio)),
        h = Math.max(1, Math.round(height * ratio));
      // The texture cache uses canvas identity to detect geometry changes.
      if (
        !playback ||
        playback.canvas.width !== w ||
        playback.canvas.height !== h
      ) {
        release(playback);
        playback = buffer();
        playback.canvas.width = w;
        playback.canvas.height = h;
      }
      if (m?.power) paint(playback, frame, sample(m.path, time, m.power), m.options?.fill ?? true);
      else playback.drawImage(frame, 0, 0, w, h);
      return playback.canvas;
    }
    if (!m?.power) return source;
    const opts = { sourceSize, preview: !output, preserve: true };
    stable ??= createRenderer(width, height, opts);
    const pose = sample(m.path, time, m.power);
    try {
      stable.draw(frame, pose, m.options?.fill ?? true, undefined);
    } catch (error) {
      if (!stable.failed) throw error;
      stable.dispose();
      stable = createRenderer(width, height, { ...opts, cpuOnly: true });
      stable.draw(frame, pose, m.options?.fill ?? true, undefined);
    }
    return stable.canvas as HTMLCanvasElement;
  }
  // Color changes on a paused frame do not invalidate the source geometry.
  let lastCrop: Grade["crop"], lastMotion: Grade["stabilization"];
  let previous: HTMLCanvasElement | undefined;
  let renderedMotion = false;
  let alias: Grade;
  let recipe: Grade, passes: any[];
  let scenes: {index:number,variants:{start:number,pass:any}[]}[]=[];
  // Reuse only immutable passes. Crop and animated values are written to
  // private copies, never to an upstream pass or an undo snapshot.
  const plans = new WeakMap<ColorNode["global"], any>();
  function plan(node: ColorNode) {
    const curves = node.curves ?? defaults.curves;
    const prior = plans.get(node.global);
    if (prior?.curves === curves) return prior;
    const pass = {
      ...defaults,
      ...filmDefaults,
      ...node.global,
      proCurves: Object.keys(node.global).some(
        (k) => k.startsWith("proK") && node.global[k],
      ),
      curves,
      masks: [],
      fullBlur:
        ((node.global.fullBlur ?? 0) * (node.global.nodeOpacity ?? 100)) / 100,
    };
    plans.set(node.global, pass);
    return pass;
  }
  let cache: ReturnType<typeof previewFrames>;
  let rendered: Grade,
    renderedTime = -1,
    renderedLimit = -1;
  function release(ctx?: CanvasRenderingContext2D) {
    if (ctx) ctx.canvas.width = ctx.canvas.height = 0;
  }
  function render(
    g: Grade,
    time: number,
    refresh = true,
    frame?: any,
    previewLimit = 0,
    cacheSeek = false,
    playbackCache = false,
    sourceLimit = previewLimit,
    upload?: VideoFrame,
    sharedMotion = false,
    directCrop = false,
  ) {
    if (
      !output &&
      recipe &&
      recipe !== g &&
      (alias === g || sameVisuals(recipe, g))
    ) {
      alias = g;
      g = recipe;
    }
    // Only completed seeks with a stable recipe qualify. Comparison also
    // needs the ungraded surface, so it bypasses this shortcut.
    if (
      (cacheSeek || playbackCache) &&
      cache?.restore(g, time, previewLimit, playbackCache)
    ) {
      previous = undefined;
      rendered = undefined;
      return;
    }
    refresh =
      refresh ||
      !!output ||
      !previous ||
      lastCrop !== g.crop ||
      lastMotion !== g.stabilization;
    // The WebGL drawing buffer is preserved. Repeated pause, compare and
    // slider events can request exactly the same graded frame.
    if (
      !refresh &&
      rendered === g &&
      renderedTime === time &&
      renderedLimit === previewLimit
    )
      return renderedMotion ? motion.canvas : previous!;
    rendered = undefined;
    const pose = output && sharedMotion
      ? g.stabilization?.power
        ? sample(g.stabilization.path, time, g.stabilization.power)
        : [time, 0, 0, 0, 0, 1]
      : undefined;
    let image = pose ? source : refresh ? base(g, time, frame, sourceLimit) : previous!;
    if (
      refresh &&
      !output &&
      frame &&
      image === source &&
      !g.stabilization?.power
    )
      context.drawImage(frame, 0, 0, width, height);
    const recipeBefore = recipe;
    if (recipe !== g) {
      cache?.clear();
      const active = renderNodes(g);
      if (!active.length || g.keys?.length || g.cube)
        active.push({ global: {} });
      passes = active.map((node, i) => {
        const pass = plan(node);
        return (i === 0 && g.crop) ||
          (i === active.length - 1 && (g.keys?.length || g.cube))
          ? { ...pass }
          : pass;
      });
      if (g.cube) passes[passes.length - 1].intensity = g.lutAmount ?? 100;
      scenes=[];
      passes.forEach((base,index)=>{
        if(base.cm12!==2 || !base.cm200)return;
        const variants=[{start:0,pass:base}];
        for(let i=0;i<Math.min(11,base.cm200);i++){
          variants.push({start:base["cm"+(201+i*100)],pass:null});
        }
        scenes.push({index,variants});
      });
      alias = undefined;
      recipe = g;
    }
    for(const {index,variants} of scenes){
      let i=variants.length-1;
      while(i>0 && variants[i].start>time)i--;
      // Sliders often change the recipe every frame. Only unpack scenes
      // actually visited with this recipe, retaining them for reverse seeks.
      if(!variants[i].pass){
        const base=variants[0].pass,pass={...base},offset=201+(i-1)*100;
        for(let k=13;k<=99;k++)pass["cm"+k]=base["cm"+(offset+k-12)];
        pass.anchor0=pass.cm13;
        variants[i].pass=pass;
      }
      passes[index]=variants[i].pass;
    }
    const a = passes[0];
    if (g.crop && refresh) {
      if (!transform || transform.settings !== g.crop ||
          transform.width !== image.width || transform.height !== image.height) {
        const { w, h, matrix } = bounds({ ...defaults, ...g.crop }, image);
        const [ow, oh] = output ?? [w, h];
        transform = {
          settings: g.crop, width: image.width, height: image.height, ow, oh,
          matrix: ow === w && oh === h ? matrix :
            new DOMMatrix().scale(ow / w, oh / h).multiply(matrix),
        };
      }
      const { ow, oh, matrix } = transform;
      if (crop.canvas.width !== ow || crop.canvas.height !== oh) {
        release(crop);
        crop = buffer();
        crop.canvas.width = ow;
        crop.canvas.height = oh;
      }
      crop.setTransform(matrix);
      if (directCrop) {
        crop.imageSmoothingQuality="high";
        frame.draw(crop,0,0,image.width,image.height);
      }
      else crop.drawImage(image, 0, 0);
      image = crop.canvas;
    }
    if (g.crop) {
      for (const key of [
        "tiltH",
        "tiltV",
        "projection",
        "stretch",
        "scaleDelta",
        "shiftX",
        "shiftY",
        "distortion",
      ])
        a[key] = g.crop[key] ?? defaults[key];
    }
    previous = image;
    if (g.keys?.length) {
      const { zoom, x, y, exposure, temp, sat } = atTime(g.keys, time);
      Object.assign(passes[passes.length - 1], { exposure, temp, sat });
      if (zoom > 100) {
        const { width: w, height: h } = image,
          z = 100 / zoom;
        if (
          !motion ||
          motion.canvas.width !== w ||
          motion.canvas.height !== h
        ) {
          release(motion);
          motion = buffer();
          motion.canvas.width = w;
          motion.canvas.height = h;
        }
        motion.drawImage(
          image,
          (w * (1 - z) * (100 + x)) / 200,
          (h * (1 - z) * (100 + y)) / 200,
          w * z,
          h * z,
          0,
          0,
          w,
          h,
        );
        image = motion.canvas;
      }
    }
    refresh ||= image !== previous || !!recipeBefore?.keys?.length;
    lastCrop = g.crop;
    lastMotion = g.stabilization;
    draw ??= renderer(canvas, true, immediate);
    // Use media time, so a paused frame retains its grain on redraw.
    const framePasses = passes.some((p) => p.grain && p.grainMotion)
      ? passes.map((p, i) =>
          p.grain && p.grainMotion
            ? {
                ...p,
                grainFrame: (Math.floor(time * 24 + 1e-5) % 4096) + i * 41,
              }
            : p,
        )
      : passes;

    draw(
      image,
      framePasses[0],
      g.cube,
      -1,
      refresh,
      -1,
      previewLimit,
      undefined,
      -1,
      framePasses,
      -1,
      undefined,
      !output && (!frame || frame.paused === true),
      upload,
      pose ? { pose, source: frame, fill:g.stabilization?.options?.fill ?? true } : undefined,
    );
    if (cacheSeek || playbackCache) {
      cache ??= previewFrames(canvas.getContext("webgl2")!);
      cache.save(g, time, previewLimit, undefined, undefined, undefined, playbackCache);
    }
    renderedMotion = image !== previous;
    rendered = g;
    renderedTime = time;
    renderedLimit = previewLimit;
    return image;
  }
  let discardProgram: (() => void) | undefined;
  let immediate=false;
  return {
    // Only when the caller snapshots the canvas before yielding to the browser.
    preparePreview() {
      if (!output && !draw && !discardProgram) discardProgram = preparePreviewShader(canvas);
    },
    captureImmediately(){immediate=true},
    get context() {
      return context;
    },
    warmFrame(g: Grade, img: HTMLCanvasElement, pts: number) {
      if (
        output ||
        !draw ||
        !recipe ||
        !sameVisuals(recipe, g) ||
        g.keys?.length ||
        g.crop ||
        g.stabilization?.power ||
        scenes.length || passes.some((p) => p.grainMotion)
      )
        return;
      const { width: w, height: h } = img;
      const edge = Math.max(w, h);
      cache ??= previewFrames(canvas.getContext("webgl2")!);
      cache.save(recipe, pts, edge, w, h, (fb) => {
        draw(
          img,
          passes[0],
          g.cube,
          -1,
          true,
          -1,
          edge,
          undefined,
          -1,
          passes,
          -1,
          { width: w, height: h, fb },
        );
      });
    },
    releasePreviewCache(visible?: ChildNode | null) {
      // A direct stabilization surface may itself be the displayed frame.
      if (!output && stable && stable.canvas !== visible) {
        stable.dispose();
        stable = undefined;
      }
      cache?.clear();
      draw?.releaseVideoCache();
      previous = undefined;
      rendered = undefined;
      if (playback?.canvas !== visible) release(playback);
      release(motion);
      release(crop);
    },
    resizePreview(w: number, h: number) {
      // Replace the input canvas so the renderer reallocates its source texture,
      // but retain the linked WebGL program and the live video decoder.
      if (output || (w === width && h === height)) return;
      stable?.dispose();
      stable = undefined;
      previous = undefined;
      draw?.releaseVideoCache();
      release(playback);
      release(motion);
      release(crop);
      source.width = source.height = 0;
      context = buffer();
      source = context.canvas;
      source.width = width = w;
      source.height = height = h;
    },
    render,
    base,
    dispose: () => {
      discardProgram?.();
      stable?.dispose();
      cache?.clear();
      draw?.dispose();
      for (const ctx of [context, crop, playback, motion]) release(ctx);
      previous = undefined;
      rendered = recipe = undefined;
      scenes=[]; passes = [];
    },
  };
}
