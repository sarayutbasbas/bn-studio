import {photoMeter} from "./photoPerf";
import {combineComponents,enabled} from "./gradeStack";
import {filmDefaults} from "./filmSettings";
import {matchFit,matchCube,matchSize} from "./colorMatch";
import { gpuRenderer } from "./stabilization/gpu.js";
import { maskRadius } from "./BrushGlass";
import { blurSettings } from "./blurSettings";
import { warpBatches } from "./Liquify";
import {faceHair} from "./faceEdits";
import { shapeDefaults } from "./cropShape";
import { surfaceDefaults, surface, collections, variants } from "./surfaces";
import { bounds, drawBase, landmarks, geometryOf } from "./geometry";
import { retouch } from "./retouch";
import fragment from "./grade.frag?raw";
// Reuse CPU LUT bytes across node thumbnails, viewer and export contexts.
// Five 33³ RGBA cubes use less than 0.7 MiB. GPU textures stay context-local.
const matchBytes=new Map<string,Uint8Array>();
function cachedMatch(key:string,m:any){
  let bytes=matchBytes.get(key);
  if(bytes) matchBytes.delete(key);
  else {
    bytes=matchCube(matchFit(m));
    if(matchBytes.size>=5)matchBytes.delete(matchBytes.keys().next().value);
  }
  matchBytes.set(key,bytes);
  return bytes;
}
export const defaults: any = {
  ...surfaceDefaults,
  ...shapeDefaults,
  surfaceId: 0,
  blend: 50,
  midpoint: 50,
  feather: 70,
  nodeOpacity: 100,
  grainSize: 25,
  roughness: 50,
  glowRange: 50,
  spread: 50,
  intensity: 100,
  crop: 100,
  x: 50,
  y: 50,
  rotation: 0,
  masks: [],
  curves: Array.from({ length: 4 }, () => [
    [0, 0],
    [255, 255],
  ]),
};
export function curve(points, x) {
  let j = points.findIndex((p) => p[0] >= x);
  if (j <= 0) return points[j === 0 ? 0 : points.length - 1][1];
  let [a, b] = points[j - 1],
    [c, d] = points[j];
  return b + ((d - b) * (x - a)) / (c - a);
}
// Two separable box passes with replicated edges, including on WebKit without canvas filters.
function featherAlpha(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  radius: number,
) {
  const pixels = ctx.getImageData(0, 0, w, h);
  const data = pixels.data;
  const temp = new Uint8Array(w * h);
  const r = Math.ceil(radius);
  const edge = radius - r + 1;
  const weight = 2 * radius + 1;
  function pass(horizontal: boolean) {
    const length = horizontal ? w : h;
    const stride = horizontal ? 1 : w;
    for (let line = 0; line < (horizontal ? h : w); line++) {
      const start = horizontal ? line * w : line;
      const read = (i: number) => {
        const index = start + Math.min(length - 1, Math.max(0, i)) * stride;
        return horizontal ? data[4 * index + 3] : temp[index];
      };
      let sum = 0;
      for (let i = 1 - r; i < r; i++) sum += read(i);
      for (let i = 0; i < length; i++) {
        const next = read(i + r);
        const value = Math.round((sum + edge * (read(i - r) + next)) / weight);
        const index = start + i * stride;
        if (horizontal) temp[index] = value;
        else data[4 * index + 3] = value;
        sum += next - read(i - r + 1);
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    pass(true);
    pass(false);
  }
  ctx.putImageData(pixels, 0, 0);
}
export function maskCanvas(m, w, h, a, img, reuse?: OffscreenCanvas, skip = 0) {
  const out = reuse ?? new OffscreenCanvas(w, h),
    ctx = out.getContext("2d")!;
  let opening: Path2D | undefined;
  if (m.ai?.contours) {
    ctx.save();
    ctx.setTransform(bounds(a, img).matrix);
    ctx.scale(img.width, img.height);
    ctx.beginPath();
    const [outer, inner] = m.ai.contours;
    if (m.ai.refinedLips || (outer?.length === 20 && inner?.length === 20)) {
      opening = new Path2D();
      const [start, ...points] = inner;
      opening.moveTo(start[0], start[1]);
      for (const [x, y] of points) opening.lineTo(x, y);
      opening.closePath();
    }
    for (const [first, ...rest] of opening ? [outer] : m.ai.contours) {
      ctx.moveTo(first[0], first[1]);
      for (const [x, y] of rest) ctx.lineTo(x, y);
      ctx.closePath();
    }
    ctx.fill("evenodd");
    ctx.restore();
  } else if (m.ai) {
    const { alpha, w: mw, h: mh } = m.ai;
    const source = new OffscreenCanvas(mw, mh),
      b = source.getContext("2d")!;
    const pixels = b.createImageData(mw, mh);
    for (let i = 0; i < alpha.length; i++) pixels.data[4 * i + 3] = alpha[i];
    b.putImageData(pixels, 0, 0);
    ctx.save();
    ctx.setTransform(bounds(a, img).matrix);
    const [x, y, rw, rh] = m.ai.region ?? [0, 0, 1, 1];
    ctx.drawImage(
      source,
      x * img.width,
      y * img.height,
      rw * img.width,
      rh * img.height,
    );
    ctx.restore();
  }
  if (m.ai && m.autoFeather > 0) {
    // Scale relative to the original image or detected feature, independent of crop.
    const outline = m.ai.contours?.[0];
    let span = m.ai.span
      ? m.ai.span * img.width
      : Math.min(img.width, img.height);
    if (outline) {
      const xs = outline.map(([x]) => x * img.width);
      const ys = outline.map(([, y]) => y * img.height);
      span = Math.min(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
      );
    }
    featherAlpha(
      ctx,
      w,
      h,
      span * (outline || m.ai.span ? 0.15 : 0.035) * (m.autoFeather / 100) ** 2,
    );
  }
  // Cut out the mouth after feathering, before manual brush corrections.
  if (opening) {
    ctx.save();
    ctx.setTransform(bounds(a, img).matrix);
    ctx.scale(img.width, img.height);
    if (m.ai.refinedLips && m.autoFeather > 0) {
      // Keep the feather inside the visible outer lip.
      ctx.globalCompositeOperation = "destination-in";
      ctx.fill();
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.fill(opening);
    ctx.restore();
  }
  for (const s of m.strokes) {
    ctx.save();
    const base = s.frame ? bounds(s.frame, img) : bounds(a, img);
    const mapping = bounds(a, img).matrix.multiply(base.matrix.inverse());
    ctx.setTransform(mapping);
    let [[x, y], end] = s.points;
    x *= base.w;
    y *= base.h;
    ctx.globalCompositeOperation =
      s.erase && !m.corrections ? "destination-out" : "source-over";
    ctx.globalAlpha = s.flow / 100;
    let soft = 1 - s.soft / 100;
    if (s.kind === "brush") {
      let r = Math.max(1, maskRadius(s.radius, base.w, base.h));
      // Beauty selections use one continuous path, independent of input frequency.
      if (m.corrections && s.screenSize) {
        const start = Math.max(0, skip - 1);
        const sx = s.points[start][0] * base.w,
          sy = s.points[start][1] * base.h;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        let moved = false;
        for (let i = start + 1; i < s.points.length; i++) {
          const px = s.points[i][0] * base.w,
            py = s.points[i][1] * base.h;
          if (px !== sx || py !== sy) moved = true;
          ctx.lineTo(px, py);
        }
        ctx.fillStyle = ctx.strokeStyle = s.erase ? "black" : "white";
        if (moved) {
          ctx.lineWidth = 2 * r;
          ctx.lineCap = ctx.lineJoin = "round";
          ctx.stroke();
        } else if (!skip) {
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, 2 * Math.PI);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      let a = x,
        b = y;
      if (skip) {
        a = s.points[skip - 1][0] * base.w;
        b = s.points[skip - 1][1] * base.h;
      }
      for (let iPoint = skip; iPoint < s.points.length; iPoint++) {
        let [u, v] = s.points[iPoint];
        u *= base.w;
        v *= base.h;
        let n = Math.ceil(Math.hypot(a - u, b - v) / (r * 0.24)) || 1;
        for (let i = 1; i <= n; i++) {
          let cx = a + ((u - a) * i) / n,
            cy = b + ((v - b) * i) / n;
          let f = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          const erase = m.corrections && s.erase;
          f.addColorStop(soft, erase ? "black" : "white");
          f.addColorStop(1, erase ? "#00000000" : "#ffffff00");
          ctx.fillStyle = f;
          ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
        a = u;
        b = v;
      }
    } else if (end) {
      let u = end[0] * base.w,
        v = end[1] * base.h;
      ctx.save();
      let f;
      if (s.kind === "linear") {
        f = ctx.createLinearGradient(x, y, u, v);
      } else {
        ctx.translate(x, y);
        ctx.rotate(s.rotation || 0);
        ctx.scale(Math.max(1, Math.abs(u - x)), Math.max(1, Math.abs(v - y)));
        f = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      }
      f.addColorStop(soft, "white");
      f.addColorStop(1, "transparent");
      ctx.fillStyle = f;
      ctx.setTransform(mapping);
      if (s.kind === "radial") {
        ctx.translate(x, y);
        ctx.rotate(s.rotation || 0);
        ctx.scale(Math.max(1, Math.abs(u - x)), Math.max(1, Math.abs(v - y)));
        ctx.fillRect(-1, -1, 2, 2);
      } else {
        // The gradient stays anchored to its original frame, but its coverage
        // extends across the entire current crop, including newly exposed edges.
        ctx.resetTransform();
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.setTransform(mapping);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  return out;
}
const pendingPrograms = new WeakMap<WebGL2RenderingContext, WebGLProgram>();
function graphicsContext(canvas: HTMLCanvasElement, immediate: boolean) {
  const gl: WebGL2RenderingContext = canvas.getContext("webgl2", {
    preserveDrawingBuffer: !immediate,
    powerPreference: immediate ? "high-performance" : "default",
    antialias: false,
    alpha: true,
    premultipliedAlpha: false,
  });
  if (!gl) throw Error("ต้องเปิด WebGL 2 เพื่อใช้งาน");
  return gl;
}
function linkGrade(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  function shader(type, source) {
    let s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);

    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  shader(
    gl.VERTEX_SHADER,
    `#version 300 es
out vec2 uv;uniform float flip;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(p.x,mix(p.y,1.-p.y,flip));gl_Position=vec4(p*2.-1.,0.,1.);}`,
  );
  shader(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  return program;
}
// Cinematic tones share a program. Defer the blocking status query until first use.
export function preparePreviewShader(canvas: HTMLCanvasElement) {
  const gl = graphicsContext(canvas, false);
  if (gl.isContextLost() || pendingPrograms.has(gl)) return;
  gl.getExtension("KHR_parallel_shader_compile");
  const program = linkGrade(gl);
  pendingPrograms.set(gl, program);
  gl.flush();
  return () => {
    if (pendingPrograms.get(gl) === program) {
      pendingPrograms.delete(gl);
      gl.deleteProgram(program);
    }
  };
}
export function renderer(canvas, interactive = false, immediate = false) {
  const gl = graphicsContext(canvas, immediate);
  const maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const pending = pendingPrograms.get(gl);
  pendingPrograms.delete(gl);
  const program = pending && gl.isProgram(pending) ? pending : linkGrade(gl);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program)!);
  gl.useProgram(program);
  // std140 vec4 arrays have a 16-byte stride. Only update changed ranges.
  const offsets={faceBoxes:0,ambientField:10,eyeData:20,chinData:60,faceLevels:70,warpDabs:73,filmA:121};
  let photoFilmActive=false;
  const videoColor=new Float32Array(56);
  const vectors=gl.createBuffer();
  const block=gl.getUniformBlockIndex(program,"EditVectors");
  gl.uniformBlockBinding(program,block,0);
  gl.bindBuffer(gl.UNIFORM_BUFFER,vectors);
  gl.bufferData(gl.UNIFORM_BUFFER,gl.getActiveUniformBlockParameter(program,block,gl.UNIFORM_BLOCK_DATA_SIZE),gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,vectors);
  function writeVectors(name:keyof typeof offsets,data:Float32Array){
    if(data.length)gl.bufferSubData(gl.UNIFORM_BUFFER,offsets[name]*16,data instanceof Float32Array ? data : new Float32Array(data));
  }
  const locations = new Map();
  function loc(k) {
    if (!locations.has(k)) locations.set(k, gl.getUniformLocation(program, k));
    return locations.get(k);
  }
  let textures = Array.from({ length: 18 }, () => gl.createTexture());
  const T = gl.TEXTURE_2D,
    D = gl.TEXTURE_3D,
    F = gl.FRAMEBUFFER;
  // Render motion correction straight into the grade input. Keep this
  // framebuffer local to this export, never read it back via another canvas.
  let motionPass: ReturnType<typeof gpuRenderer> | undefined;
  let motionTarget: WebGLFramebuffer | undefined;
  function correctMotion(source:import("mediabunny").VideoSample,pose:number[],fill:boolean) {
    gl.activeTexture(gl.TEXTURE0);
    try {
      if(!motionPass){
        motionPass=gpuRenderer(canvas,true,false,gl);
        if(!motionPass)throw Error("Motion shader unavailable");
        motionTarget=gl.createFramebuffer();
        if(!motionTarget)throw Error("Motion framebuffer unavailable");
        bind(0);
        gl.texImage2D(T,0,gl.RGBA,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.bindFramebuffer(F,motionTarget);
        gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,textures[0],0);
        if(gl.checkFramebufferStatus(F)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Motion framebuffer incomplete");
      }
      gl.bindFramebuffer(F,motionTarget);
      motionPass.draw(source,pose,fill);
    } finally {
      gl.bindFramebuffer(F,null);
      gl.useProgram(program);
      bind(0);
    }
  }
  const configured=new WeakSet<WebGLTexture>();
  function bind(unit, index = unit, t: number = T) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(t, textures[index]);
    if(!configured.has(textures[index])){
      gl.texParameteri(t, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(t, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      configured.add(textures[index]);
    }
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  ["photo", "curves", "cube", "mask"].forEach((k, i) =>
    gl.uniform1i(loc(k), i),
  );
  gl.uniform1i(loc("depthTex"), 6);
  gl.uniform1i(loc("hairTex"), 7);
  gl.uniform1i(loc("surfaceTex"), 8);
  gl.uniform1i(loc("skinBase"), 9);
  gl.uniform1i(loc("skinPaint"), 10);
  gl.uniform1i(loc("lipPaint"), 12);
  gl.uniform1i(loc("hairPaint"), 13);
  gl.uniform1i(loc("flashSkin"), 14);
  bind(14);
  gl.texImage2D(T, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
  gl.uniform1i(loc("focusOrMaterial"), 15);
  bind(15);
  gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  // Texture index 5 belongs to the render targets. Unit 5 samples a separate mask.
  gl.uniform1i(loc("lightPaint"),5);
  bind(5,16);
  gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  // Unit 15 is free during the lens pass. Keep a separate texture from
  // the material map used later by flash without requiring a 17th sampler.
  let lastFocusStrokes,lastFocusKey;
  let lastLightStrokes, lastLightKey;
  const faceAtlas=gl.createTexture();
  gl.uniform1i(loc("faceAtlas"),4);
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(T,faceAtlas);
  gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  let lastAtlas, lastLevels=null;
  let lastFlashSkin, lastMaterial;
  let lastLip, lastHairPaint;
  const painting = new Map<number, any>();
  let lastOutline, lastStrokes, skinGeometry, skinImage;
  // Keep one previous face on the GPU for quick A/B switches (max 16 MiB).
  let spareFace: { texture: WebGLTexture; outline: unknown } | undefined;
  gl.uniform1i(loc("surfaceMask"), 11);
  let lastErasure;
  let lastSurface = -1;
  let lastHair, lastContactMask;
  let lastDepth = undefined,
    mipReady = false;
  let frame = gl.createFramebuffer(),
    last,
    geometry = "",
    lastLut;
  let uniforms = Array.from(
    { length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) },
    (_, i) => gl.getActiveUniform(program, i)!,
  ).filter((u) => u.type === gl.FLOAT);
  // Reuse the cube sampler. An imported LUT is always a separate final video pass.
  const matches = new Map<string,WebGLTexture>();
  const matchKeys = new WeakMap<object,string>();
  let boundMatch: WebGLTexture | undefined;
  function releaseMatches(){
    if(boundMatch) bind(2,2,D);
    boundMatch=undefined;
    for(const texture of matches.values()) gl.deleteTexture(texture);
    matches.clear();
  }
  function bindMatch(m:any){
    let key=matchKeys.get(m);
    if(!key){
      key=matchFit(m).join(",");
      matchKeys.set(m,key);
    }
    let texture=matches.get(key);
    if(!texture){
      // Keep recently seen scenes hot across scrubbing and slider changes.
      if(matches.size>=5){
        const oldest=matches.keys().next().value;
        gl.deleteTexture(matches.get(oldest)!);
        matches.delete(oldest);
      }
      texture=gl.createTexture();
      if(!texture) throw Error("หน่วยความจำไม่พอสำหรับจับคู่สี");
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(D,texture);
      gl.texParameteri(D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
        gl.texParameteri(D,axis,gl.CLAMP_TO_EDGE);
      gl.texImage3D(D,0,gl.RGBA8,matchSize,matchSize,matchSize,0,gl.RGBA,gl.UNSIGNED_BYTE,cachedMatch(key,m));
      matches.set(key,texture);
    }else if(boundMatch!==texture){
      matches.delete(key);matches.set(key,texture);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(D,texture);
    }
    boundMatch=texture;
  }
  const targetSizes = ["", ""];
  // These bindings and uniform values belong to this program/context only.
  const previousFloats = new Float64Array(uniforms.length).fill(NaN);
  let lastCurves, lastSpots, spotsKey = "";
  // With one visible mask layer, ping-pong target 0 retains the complete
  // pre-flash image. Never reuse it across geometry, LUT or scale changes.
  let flashBase: {img:any;lut:any;key:string;w:number;h:number;mixPreview:number;
    fields:Record<string,unknown>} | undefined;
  const cachedMasks = new Map<number, any>();
  let prefix: { img: any; base: string; spots: any[]; canvas: OffscreenCanvas } | undefined;
  let dragTexture:OffscreenCanvas | undefined;
  const dragPrefixes = new WeakMap<OffscreenCanvas, {base:string; spots:any[]; canvas:OffscreenCanvas}>();
  const dragFrames = new WeakMap<OffscreenCanvas,OffscreenCanvas>();
  // Cache only inputs that remain identical across passes on this context.
  const blankMasks=new WeakSet<WebGLTexture>();
  const palettes=[["mixer",8],["grade",4]].map(([name,count])=>({
    location:loc(name+"[0]"),
    keys:Array.from({length:Number(count)*3},(_,i)=>String(name)+i),
    values:new Float32Array(Number(count)*3).fill(NaN)
  }));
  let faceInputs:unknown[]=[];
  let depthFrame="";
  let warpFrame="", lastWarps, batches:Float32Array[]=[];
  const curveTables = new WeakMap<object,Uint8ClampedArray>();
  function bindColor(a) {
    // Identity curves only clamp RGB. Keep the last non-identity table resident
    // across adjacent video nodes, initializing the sampler on first use.
    if (lastCurves !== a.curves && (!lastCurves || a.curves !== defaults.curves)) {
      let data = curveTables.get(a.curves);
      if (!data) {
        data = new Uint8ClampedArray(1024);
        for (let i = 0; i < 256; i++) {
          const input = curve(a.curves[0], i);
          for (let j = 0; j < 3; j++)
            data[i * 4 + j] = curve(a.curves[j + 1], input);
        }
        curveTables.set(a.curves,data);
      }
      bind(1);
      const pixels = new Uint8Array(data.buffer);
      if (lastCurves) gl.texSubImage2D(T,0,0,0,256,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      else gl.texImage2D(T,0,gl.RGBA,256,1,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      lastCurves = a.curves;
    }
    bindPalette(a);
  }
  function bindPalette(a){
    for(const {location,keys,values} of palettes){
      let changed=false;
      for(let i=0;i<keys.length;i++){
        const value=Math.fround(a[keys[i]] || 0);
        if(values[i]!==value){values[i]=value;changed=true}
      }
      if(changed)gl.uniform3fv(location,values);
    }
  }
  // The two ping-pong targets still contain the last two intermediate
  // grades. Reuse only a contiguous unchanged prefix of this exact frame.
  // A single extra target holds an early prefix that the two alternating
  // targets would overwrite. Allocate only during repeated editing, never export.
  let checkpoint: WebGLTexture | undefined;
  let checkpointEnd = 0;
  let checkpointWidth = 0, checkpointHeight = 0;
  function clearCheckpoint(){
    if(checkpoint) gl.deleteTexture(checkpoint);
    checkpoint=undefined;
    checkpointEnd=0;
  }
  let videoHistory: {passes:any[], w:number, h:number, img:any, lut:any, fast:boolean};
  const display = canvas;
  const meter=photoMeter(gl);
  const render = (
    img,
    a,
    lut?,
    active = -1,
    refresh = false,
    mixPreview = -1,
    previewLimit = 0,
    previewPixels?: OffscreenCanvas,
    adjustingSpot = -1,
    videoPasses?: any[],
    mixerMask = -1,
    destination?: {width:number;height:number;fb:WebGLFramebuffer},
    pausedPreview = false,
    upload?: VideoFrame,
    motionInput?:{pose:number[];fill:boolean;source:import("mediabunny").VideoSample},
  ) => {
    // An idle pass has its own final attachment. Never resize or clear the displayed frame.
    const canvas = destination ?? display;
    const panel=interactive && !videoPasses && typeof document!=="undefined" && document.getElementById("photoMeter");
    const timing=panel?meter.sample(panel):null;
    const prior=videoHistory;
    videoHistory=undefined;
    if(previewPixels) refresh=true;
    else dragTexture=undefined;
    const previousBase=flashBase;
    flashBase=undefined; // an interrupted render must never become a cache hit
    if(last && last!==img){
      // Discard references to the previous photo even when the new one has no AI layers.
      painting.clear();
      cachedMasks.clear();
      lastLevels=null;
      lastFocusKey=undefined;
      lastLightKey=lastLightStrokes=lastAtlas=lastFlashSkin=lastMaterial=undefined;
      if(spareFace){gl.deleteTexture(spareFace.texture);spareFace=undefined;}
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(T,faceAtlas);
      gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      for(const unit of [3,14,15]){
        bind(unit);
        gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
      for(let i=0;i<2;i++)if(targetSizes[i]){
        bind(0,4+i);
        gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        targetSizes[i]="";
      }
    }
    let { rotation, crop, x, y, ratio, mirror } = a;
    if (adjustingSpot < 0 && a.spots !== lastSpots) {
      spotsKey = JSON.stringify(a.spots) ?? "";
      lastSpots = a.spots;
    }
    const base = [
      rotation,
      crop,
      x,
      y,
      ratio,
      mirror,
      a.angle,
      a.freeAngle,
      a.expand,
      a.fill,
    ].join();
    const frameKey=base+":"+img.width+"x"+img.height;
    const key = base + (adjustingSpot >= 0 ? ":spotDrag" : "," + spotsKey + (previewPixels ? ":flashDrag" : ""));
    if (prefix && (prefix.img !== img || prefix.base !== base || !a.spots?.length))
      prefix = undefined;
    if (last !== img || geometry !== key || refresh) mipReady = false;
    if (last !== img || geometry !== key || previewPixels) {
      const { w, h } = bounds(a, img);
      if (Math.max(w, h) > maxTextureSize)
        throw Error("ภาพใหญ่เกินขีดจำกัด GPU");
      if (destination && (w!==destination.width || h!==destination.height)) throw Error("Invalid cache geometry");
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      if (!destination && (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h))
        throw Error("หน่วยความจำไม่พอสำหรับภาพนี้");
      gl.viewport(0, 0, w, h);
      let source = previewPixels ?? img;
      if (
        a.angle ||
        a.expand ||
        rotation ||
        mirror ||
        ratio ||
        crop !== 100 ||
        a.spots?.length
      ) {
        if (previewPixels) {
          // Reuse the transformed preview for this gesture only. Retouch paths
          // are normalized and can be replayed at the same reduced resolution.
          const size = bounds(a, previewPixels);
          let frame = dragFrames.get(previewPixels);
          if (!frame || frame.width !== size.w || frame.height !== size.h) {
            frame = new OffscreenCanvas(size.w, size.h);
            dragFrames.set(previewPixels, frame);
          }
          const ctx = frame.getContext("2d", {willReadFrequently: !!a.spots?.length})!;
          ctx.clearRect(0, 0, size.w, size.h);
          // Earlier strokes are immutable during the drag. Later strokes can
          // sample the modified region, so replay those in their original order.
          if (adjustingSpot > 0) {
            let cached = dragPrefixes.get(previewPixels);
            if (!cached || cached.base !== base || cached.spots.length !== adjustingSpot ||
                !cached.spots.every((s,i)=>a.spots[i]===s)) {
              const canvas = new OffscreenCanvas(size.w,size.h);
              const prior = canvas.getContext("2d",{willReadFrequently:true})!;
              const spots = a.spots.slice(0,adjustingSpot);
              drawBase(prior,previewPixels,a);
              retouch(prior,previewPixels,{...a,spots});
              cached = {base,spots,canvas};
              dragPrefixes.set(previewPixels,cached);
            }
            ctx.drawImage(cached.canvas,0,0);
            retouch(ctx,previewPixels,{...a,spots:a.spots.slice(adjustingSpot)},cached.canvas);
          } else {
            drawBase(ctx, previewPixels, a);
            if (a.spots?.length) retouch(ctx, previewPixels, a, adjustingSpot===0 ? previewPixels : undefined);
          }
          source = frame;
        } else {
          source = new OffscreenCanvas(w, h);
          let c = source.getContext("2d", {
            willReadFrequently: !!a.spots?.length,
          });
          // Retain the completed strokes while the final stroke changes.
          if (interactive && a.spots?.length && w * h <= 2048 ** 2) {
            const spots = a.spots.slice(0, -1);
            if (!prefix || prefix.spots.length > spots.length ||
                !prefix.spots.every((s, i) => spots[i] === s)) {
              const buffer = new OffscreenCanvas(w, h);
              drawBase(buffer.getContext("2d", { willReadFrequently: true })!, img, a);
              prefix = { img, base, spots: [], canvas: buffer };
            }
            if (spots.length > prefix.spots.length) {
              retouch(prefix.canvas.getContext("2d")!, img, {
                ...a, spots: spots.slice(prefix.spots.length),
              });
              prefix.spots = spots;
            }
            c.drawImage(prefix.canvas, 0, 0);
            retouch(c, img, { ...a, spots: a.spots.slice(-1) });
          } else {
            drawBase(c, img, a);
            retouch(c, img, a);
          }
        }
      }
      bind(0);
      if(motionInput) correctMotion(motionInput.source,motionInput.pose,motionInput.fill);
      else if(previewPixels && dragTexture===source){
        gl.texSubImage2D(T,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);
      }else{
        gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,upload ?? source);
        dragTexture=previewPixels ? source : undefined;
      }
      last = img;
      geometry = key;
    } else if (refresh) {
      bind(0);
      if(motionInput) correctMotion(motionInput.source,motionInput.pose,motionInput.fill);
      else if (videoPasses) gl.texSubImage2D(T,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,upload ?? img);
      else gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    }
    const id =
      Number.isInteger(a.surfaceId) &&
      a.surfaceId > 0 &&
      a.surfaceId <= collections.length * variants
        ? a.surfaceId
        : 0;
    const flare = (id > 16 && id <= 24) || (id > 80 && id <= 104) || id > 112;
    if (id !== lastSurface) {
      bind(8);
      if (id) {
        // Fixed coordinates keep the pattern identical across crops and export.
        const layer = flare
          ? surface(id, 800, 1000, true)
          : surface(id, 1200, 1500);
        gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
        gl.generateMipmap(T);
        gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else
        gl.texImage2D(
          T,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array(4),
        );
      lastSurface = id;
    }
    const depth = a.lensDepth ?? null;
    if (lastDepth !== depth) {
      bind(6);
      const w = depth?.w || 1,
        h = depth?.h || 1;
      const pixels = new Uint8Array(w * h * 2);
      const s = depth?.subject;
      for (let i = 0; i < w * h; i++) {
        pixels[2 * i] = depth?.alpha[i] || 0;
        if (s)
          pixels[2 * i + 1] =
            s.alpha[
              Math.floor((Math.floor(i / w) * s.h) / h) * s.w +
                Math.floor(((i % w) * s.w) / w)
            ];
      }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(T, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, pixels);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      lastDepth = depth;
    }
    if(lastLevels!==a.lampLevels){
      const levels=new Float32Array(12).fill(1);
      for(let i=0;i<10;i++) levels[i]=(a.lampLevels?.[i] ?? 100)*.01;
      writeVectors("faceLevels",levels);
      lastLevels=a.lampLevels;
    }
    const atlas=a.lightFaces;
    if(atlas?.h && atlas!==lastAtlas){
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(T,faceAtlas);
      gl.texImage2D(T,0,gl.RGBA,atlas.w,atlas.h,0,gl.RGBA,gl.UNSIGNED_BYTE,atlas.pixels);
      writeVectors("faceBoxes",atlas.boxes);
      writeVectors("chinData",atlas.contacts ?? new Float32Array(40));
      writeVectors("ambientField",atlas.ambient ?? new Float32Array(40));
      writeVectors("eyeData",atlas.eyes ?? new Float32Array(160));
      lastAtlas=atlas;
    }
    const { blur, blurPower } = blurSettings(a);
    const hair = a.hairMask ?? null;
    if (depthFrame!==frameKey && (hair || a.masks.some(m => m.flashPower) || a.lampPower || a.fillPower || a.rimPower || a.lightOverlay || (depth && blur))) {
      const { matrix, w, h } = bounds(a, img);
      const m = matrix.inverse().scale(w, h);
      gl.uniformMatrix3fv(loc("depthUV"), false, [
        m.a / img.width,
        m.b / img.height,
        0,
        m.c / img.width,
        m.d / img.height,
        0,
        m.e / img.width,
        m.f / img.height,
        1,
      ]);
      depthFrame=frameKey;
    }

    const n = lut?.n || 1;
    if (lastLut !== (lut ?? null)) {
      gl.uniform3fv(loc("lutLow"), lut?.low ?? [0,0,0]);
      gl.uniform3fv(loc("lutHigh"), lut?.high ?? [1,1,1]);
      bind(2, 2, D);
      boundMatch=undefined;
      gl.texImage3D(
        D,
        0,
        gl.RGBA,
        n,
        n,
        n,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        lut?.data || new Uint8Array(4),
      );
      lastLut = lut ?? null;
    }
    // Sample the detected contour in source coordinates and brush corrections
    // in display coordinates so the cursor stays aligned after face reshaping.
    const skinScale = Math.min(
      1,
      (previewLimit || (a.skinOverlay ? 1024 : 2048)) / Math.max(canvas.width, canvas.height),
    );
    const skinImg = {
      width: img.width * skinScale,
      height: img.height * skinScale,
    };
    if (!previewLimit) painting.clear();
    // Append only unseen samples of the same immutable brush gesture.
    let patch: number[] | undefined;
    function paintMask(unit, layer, w, h, frameImg) {
      patch=undefined;
      const list = layer.strokes,
        stroke = list.at(-1);
      if (!previewLimit || stroke?.kind !== "brush")
        return maskCanvas(layer, w, h, a, frameImg);
      const prev = painting.get(unit);
      const extend =
        prev &&
        prev.img === img &&
        prev.key === key &&
        prev.canvas.width === w &&
        prev.canvas.height === h &&
        prev.ai === layer.ai &&
        prev.feather === layer.autoFeather &&
        prev.list.length === list.length &&
        list.every(
          (item, i) => i === list.length - 1 || item === prev.list[i],
        ) &&
        prev.stroke.points[0] === stroke.points[0] &&
        prev.stroke.points.length <= stroke.points.length;
      // Include the last point of the previous segment and the full soft edge.
      // Only extend a texture that still contains this exact gesture.
      if (extend && unit===3 && !layer.corrections) {
        const base=bounds(stroke.frame || a,frameImg);
        const matrix=bounds(a,frameImg).matrix.multiply(base.matrix.inverse());
        const r=Math.max(1,maskRadius(stroke.radius,base.w,base.h));
        const dx=r*(Math.abs(matrix.a)+Math.abs(matrix.c))+2;
        const dy=r*(Math.abs(matrix.b)+Math.abs(matrix.d))+2;
        let left=w,top=h,right=0,bottom=0;
        for(let j=prev.stroke.points.length-1;j<stroke.points.length;j++){
          const [u,v]=stroke.points[j];
          const x=matrix.a*u*base.w+matrix.c*v*base.h+matrix.e;
          const y=matrix.b*u*base.w+matrix.d*v*base.h+matrix.f;
          left=Math.min(left,x-dx);right=Math.max(right,x+dx);
          top=Math.min(top,y-dy);bottom=Math.max(bottom,y+dy);
        }
        const x=Math.max(0,Math.floor(left)),y=Math.max(0,Math.floor(top));
        const pw=Math.min(w,Math.ceil(right))-x,ph=Math.min(h,Math.ceil(bottom))-y;
        if(pw>0 && ph>0 && pw*ph<w*h*.6)patch=[x,y,pw,ph];
      }
      const canvas = extend
        ? maskCanvas(
            { corrections: layer.corrections, strokes: [stroke] },
            w,
            h,
            a,
            frameImg,
            prev.canvas,
            prev.stroke.points.length,
          )
        : maskCanvas(layer, w, h, a, frameImg);
      painting.set(unit, {
        img,
        key,
        canvas,
        list,
        stroke,
        ai: layer.ai,
        feather: layer.autoFeather,
      });
      return canvas;
    }
    function uploadSkin(unit, layer) {
      const index=unit===5?16:unit===15?17:unit;
      const texture=textures[index];
      bind(unit,index);
      if(!layer && blankMasks.has(texture))return;
      if(layer)blankMasks.delete(texture);
      else blankMasks.add(texture);
      if (layer) {
        const mask = paintMask(
          unit,
          layer,
          Math.max(1, Math.round(canvas.width * skinScale)),
          Math.max(1, Math.round(canvas.height * skinScale)),
          skinImg,
        );
        // Interpolate added and erased coverage without transparent RGB fringes.
        if (layer.corrections)
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        try {
          gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
        } finally {
          if (layer.corrections)
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }
      } else
        gl.texImage2D(
          T,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array(4),
        );
    }
    const lightKey = key + ":" + skinScale;
    if (lastLightStrokes !== a.lampStrokes || lastLightKey !== lightKey) {
      uploadSkin(5, a.lampStrokes?.length ? {strokes:a.lampStrokes, corrections:true} : null);
      lastLightStrokes = a.lampStrokes;
      lastLightKey = lightKey;
    }
    const focusPaint=!!(depth && blur && a.focusStrokes?.length);
    if(focusPaint && (lastFocusStrokes!==a.focusStrokes || lastFocusKey!==lightKey)){
      uploadSkin(15,{strokes:a.focusStrokes,corrections:true});
      lastFocusStrokes=a.focusStrokes;
      lastFocusKey=lightKey;
    }else if(!focusPaint && lastFocusStrokes){
      uploadSkin(15,null);
      lastFocusStrokes=undefined;
      painting.delete(15);
    }
    const contactMask = a.hairMask;
    function bindFace(a) {
      const inputs=[frameKey,a.portrait,a.lipColor,a.toneColor,a.irisColor,a.hairColor];
      if(inputs.some((value,i)=>value!==faceInputs[i])){
        landmarks(gl, loc, a, img);
        faceInputs=inputs;
      }
      const hair = faceHair(a.hairMask, a.portrait, img);
      if (lastHair !== hair || lastContactMask !== contactMask) {
        bind(7);
        // RG follows the selected beauty face, BA covers all heads and necks.
        const source=contactMask ?? hair;
        const pixels=new Uint8Array((source?.alpha.length || 1)*4);
        if(source) for(let i=0;i<source.alpha.length;i++){
          pixels[4*i]=hair?.alpha[i] ?? 0;
          pixels[4*i+1]=hair?.skin?.[i] ?? 0;
          pixels[4*i+2]=source.alpha[i];
          pixels[4*i+3]=source.body?.[i] ?? 0;
        }
        lastContactMask=contactMask;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(
          T,
          0,
          gl.RGBA8,
          source?.w || 1,
          source?.h || 1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        lastHair = hair;
      }
      const headMask = a.portrait?.headMask;
      const outline = a.portrait?.outline;
      const strokes = a.skinEdits?.[a.portrait?.index ?? 0];
      const skinKey = lightKey + ":" + !!a.skinOverlay;
      const refreshSkin = skinGeometry !== skinKey || skinImage !== img;
      const faceKey = headMask ?? outline;
      if (refreshSkin && spareFace) {
        gl.deleteTexture(spareFace.texture);
        spareFace = undefined;
      }
      if (refreshSkin || lastOutline !== faceKey) {
        const hit = !!spareFace && spareFace.outline === faceKey;
        if (interactive && !refreshSkin && lastOutline && faceKey) {
          const replacement = spareFace?.texture ?? gl.createTexture();
          if (replacement) {
            spareFace = { texture: textures[9], outline: lastOutline };
            textures[9] = replacement;
          }
        }
        if (hit) bind(9);
        else uploadSkin(
          9,
          headMask
            ? { ai: headMask, autoFeather: 14, strokes: [] }
            : outline?.length
              ? { ai: { contours: [outline] }, autoFeather: 32, strokes: [] }
              : null,
        );
        lastOutline = faceKey;
      }
      if (refreshSkin || lastStrokes !== strokes) {
        uploadSkin(10, strokes?.length ? { corrections: true, strokes } : null);
        lastStrokes = strokes;
      }
      if (refreshSkin || lastErasure !== a.surfaceStrokes) {
        uploadSkin(
          11,
          a.surfaceStrokes?.length ? { strokes: a.surfaceStrokes } : null,
        );
        lastErasure = a.surfaceStrokes;
      }
      const lipStrokes = a.skinEdits?.["lip" + (a.portrait?.index ?? 0)],
        hairStrokes = a.skinEdits?.["hair" + (a.portrait?.index ?? 0)] ?? a.skinEdits?.hair;
      if (refreshSkin || lastLip !== lipStrokes) {
        uploadSkin(
          12,
          lipStrokes?.length ? { corrections: true, strokes: lipStrokes } : null,
        );
        lastLip = lipStrokes;
      }
      if (refreshSkin || lastHairPaint !== hairStrokes) {
        uploadSkin(
          13,
          hairStrokes?.length
            ? { corrections: true, strokes: hairStrokes }
            : null,
        );
        lastHairPaint = hairStrokes;
      }
      skinGeometry = skinKey;
      skinImage = img;
      return headMask ? 2 : +!!outline?.length;
    }
    // Composite additional faces before global colour, lens and mask passes.
    const people: any[] = [];
    let primary = a;
    const profiles = Object.entries(a.otherFaces ?? {});
    if (profiles.length && a.portrait?.faces) {
      // Each stored profile includes all controls, even unset ones. Keep a
      // stable draw order when only the selected face changes.
      // Older portraits were saved before the per-face light and skin controls.
      const fields = [...new Set([...profiles.flatMap(([,v])=>Object.keys(v)),
        "poreSmooth","shineCut","evenSkin","eyeClarity","underEye","faceFill","faceSide","faceUp"])];
      const emptyProfile=Object.fromEntries(fields.map(k=>[k,undefined]));
      const settings = Object.fromEntries(fields.map(k => [k, a[k]]));
      if (a.skinOverlay || fields.some(k => !k.endsWith("Color") && a[k]))
        profiles.push([String(a.portrait.index), settings]);
      if (!a.skinOverlay) profiles.sort(([i],[j]) => Number(i)-Number(j));
      for (const [id, profile] of profiles) {
        const index = Number(id);
        const face = a.portrait.faces[index];
        if (face) people.push({
          ...geometryOf(a), ...emptyProfile, ...profile as object, portrait:{...face, index, faces:a.portrait.faces},
          hairMask:a.hairMask, skinEdits:a.skinEdits,
        });
      }
      if (people.length) primary = { ...a, ...people.pop() };
    }
    // Only pay for an intermediate texture when stacking both blur modes.
    const stacked = !!(blur && blurPower && a.blurFilter);
    if (stacked) people.push({blur:blurPower, blurFilter:a.blurFilter, blurAngle:a.blurAngle});
    primary = {...primary, blur:blur || blurPower, blurFilter:blur ? 0 : a.blurFilter};
    const mainPass = people.length;
    const passes = [...people, primary, ...a.masks.filter((m) => !m.hidden && !(a.aiFlash && a.aiAmount && m.flashPower!=null))];
    // Warp the composited photo so masks and makeup move with the face.
    const normalPasses=passes.length;
    if(lastWarps!==a.warps || warpFrame!==frameKey){
      batches=warpBatches(a.warps,a,img).map(batch=>new Float32Array(batch));
      lastWarps=a.warps;
      warpFrame=frameKey;
    }
    for(const batch of batches)passes.push({warpCount:batch.length/8});
    // Apply uniform blur to the completed photo, including local edits and warps.
    const fullBlurPass = passes.length;
    if (a.fullBlur > 0) passes.push({ blur: a.fullBlur });
    // Chain video grades through the existing two GPU targets, without readbacks.
    const serialStart = passes.length;
    if (!videoPasses && a.photoNodes) {
      for (const node of combineComponents(a.photoNodes.filter(enabled))) {
        if(node.disabled || node.global.nodeOpacity===0 || !Object.keys(node.global).length)continue;
        passes.push({...defaults,...filmDefaults,...node.global,
          proCurves:Object.keys(node.global).some(k=>k.startsWith("proK") && node.global[k])});
      }
    }
    // The primary photo pass must never inherit uniforms or the LUT of a prior node.
    if(photoFilmActive){
      videoColor.fill(0);
      writeVectors("filmA",videoColor);
      gl.uniform4f(loc("filmControls"),0,0,0,0);
      gl.uniform4f(loc("matchAnchors"),0,0,0,0);
      if(boundMatch){bind(2,2,D);boundMatch=undefined;}
      photoFilmActive=false;
    }
    if (videoPasses) for (let j=1;j<videoPasses.length;j++) {
      const node=videoPasses[j];
      passes.push(node);
      if (node.fullBlur>0) passes.push({blur:node.fullBlur});
    }
    bindColor(a);
    // Keep the original texture and canvas geometry. Shade fewer pixels while
    // dragging, then scale the final pass on the GPU without a CPU readback.
    const scale = previewLimit
      ? Math.min(1, previewLimit / Math.max(canvas.width, canvas.height))
      : 1;
    const fast = scale < 1;
    const w = Math.max(1, Math.round(canvas.width * scale));
    const h = Math.max(1, Math.round(canvas.height * scale));
    const maskImg = fast
      ? {
          width: Math.max(1, Math.round(img.width * scale)),
          height: Math.max(1, Math.round(img.height * scale)),
        }
      : img;
    gl.viewport(0, 0, w, h);
    // Extra textures share sampler 3 and a 16 MiB preview budget.
    const extra = interactive ? Math.min(3, Math.max(0, normalPasses - mainPass - 2),
      Math.floor(16 * 1024 ** 2 / (4 * w * h))) : 0;
    while (textures.length > 18 + extra) {
      cachedMasks.delete(textures.length - 1);
      gl.deleteTexture(textures.pop());
    }
    while (textures.length < 18 + extra) textures.push(gl.createTexture());
    if (normalPasses === mainPass + 1 && cachedMasks.size) {
      if(cachedMasks.has(3)){
        bind(3);
        gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
      cachedMasks.clear();
      painting.delete(3);
    }
    const cacheBase=interactive && !refresh && mainPass===0 &&
      passes.length===2 && normalPasses===2 && !videoPasses && mixerMask<0;
    let nextBase:typeof previousBase;
    let reuseBase=false;
    if(cacheBase){
      const {masks,...fields}=primary;
      const prev=previousBase;
      reuseBase=!!prev && prev.img===img && prev.lut===lut && prev.key===key &&
        prev.w===w && prev.h===h && prev.mixPreview===mixPreview &&
        Object.keys(prev.fields).length===Object.keys(fields).length &&
        Object.keys(fields).every(k=>Object.is(fields[k],prev.fields[k]));
      nextBase=reuseBase?prev:{img,lut,key,w,h,mixPreview,fields};
    }
    let resumeAt=0;
    const serialOnly=videoPasses && previewLimit && passes.length===videoPasses.length &&
      serialStart===1 && !videoPasses.some(p=>p.fullBlur);
    function reservePrefix(end:number) {
      // Immutable WebGL storage must match the current viewport, even when
      // the same node ends the prefix at both drag and settled resolutions.
      if(end===checkpointEnd && (!end || (checkpointWidth===w && checkpointHeight===h)))return;
      clearCheckpoint();
      if(!end || w*h*4>8*1024**2)return;
      checkpoint=gl.createTexture();
      if(!checkpoint)return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(T,checkpoint);
      gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texStorage2D(T,1,gl.RGBA8,w,h);
      checkpointWidth=w;
      checkpointHeight=h;
      checkpointEnd=end;
    }
    if(serialOnly && !refresh && prior && prior.img===img && prior.lut===lut &&
       prior.w===w && prior.h===h && prior.fast===fast){
      // Only intermediate passes can be reused. The final image is flipped for display.
      while(resumeAt<Math.min(passes.length,prior.passes.length)-1){
        const before=prior.passes[resumeAt], after=videoPasses[resumeAt];
        if(before!==after && (Object.keys(before).length!==Object.keys(after).length ||
          Object.keys(before).some(k=>k!=="masks" && !Object.is(before[k],after[k]))))break;
        resumeAt++;
      }
      if(resumeAt < checkpointEnd) clearCheckpoint();
      if(resumeAt<prior.passes.length-(fast?1:2)){
        if(resumeAt!==checkpointEnd){
          reservePrefix(resumeAt);
          resumeAt=0;
        }
      }
    }else{
      // Keep the prefix just beyond the two ping-pong targets during a paused edit.
      reservePrefix(serialOnly && pausedPreview ? Math.max(0,passes.length-(fast?2:3)) : 0);
    }
    passes.forEach((m, i) => {
      if(i<resumeAt)return;
      if(i===0 && reuseBase)return;
      let final = i === passes.length - 1;
      const serial = i >= serialStart;
      const uniformBlur = serial ? !!m.blur : i === fullBlurPass;
      if (serial && !uniformBlur) bindColor(m);
      const layer = serial ? 0 : i - mainPass;
      const localMask = layer > 0 && i < normalPasses;
      if (localMask) bindPalette(m);
      const previewChannel = (!serial || videoPasses) && (mixerMask < 0 ? layer === 0 : localMask && m === a.masks[mixerMask])
        ? mixPreview : -1;
      const hasSkinOutline = (!serial || videoPasses) && layer <= 0 ? bindFace(m) : 0;
      if(layer===0 && focusPaint)bind(15,17);
      if(i>=normalPasses && i<fullBlurPass){
        writeVectors("warpDabs",batches[i-normalPasses]);
      }else if (layer > 0 && i !== fullBlurPass) {
        if (m.flashPower) {
          const guide=m.ai?.guide ?? m.ai?.skin;
          if (lastFlashSkin!==guide) {
            const fmt=m.ai?.guide ? gl.RGBA : gl.RED;
            bind(14);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(T,0,m.ai?.guide ? gl.RGBA : gl.R8,guide?m.ai.w:1,guide?m.ai.h:1,
              0,fmt,gl.UNSIGNED_BYTE,guide ?? new Uint8Array(1));
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
            lastFlashSkin=guide;
          }
          bind(15);
          const map=m.ai?.material;
          if(map && map!==lastMaterial){
            bind(15);
            gl.texImage2D(T,0,gl.RGBA,map.w,map.h,0,gl.RGBA,gl.UNSIGNED_BYTE,map.rgba);
            lastMaterial=map;
          }
        }
        const slot = layer <= extra ? 17 + layer : 3;
        bind(3, slot);
        // A static mask is normalized in UVs. Reuse its full resolution during
        // slider interaction, retaining separate fast paths for brush strokes.
        const cachedMask = cachedMasks.get(slot);
        if (
          !cachedMask ||
          cachedMask.img !== img ||
          cachedMask.key !== key ||
          (cachedMask.scale !== scale && cachedMask.scale !== 1) ||
          cachedMask.strokes !== m.strokes ||
          cachedMask.ai !== m.ai ||
          cachedMask.feather !== m.autoFeather
        ) {
          const priorPaint=painting.get(3);
          const painted=paintMask(3,m,w,h,maskImg);
          if(cachedMask?.width===painted.width && cachedMask.height===painted.height){
            if(patch && cachedMask.strokes===priorPaint?.list && cachedMask.img===img && cachedMask.key===key){
              const [x,y,pw,ph]=patch;
              gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,x);
              gl.pixelStorei(gl.UNPACK_SKIP_ROWS,y);
              try {
                gl.texSubImage2D(T,0,x,y,pw,ph,gl.RGBA,gl.UNSIGNED_BYTE,painted);
              } finally {
                gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,0);
                gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);
              }
            }else gl.texSubImage2D(T,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,painted);
          }else{
            gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,painted);
          }
          cachedMasks.set(slot, {
            width:painted.width,height:painted.height,
            img, key, scale, strokes: m.strokes, ai: m.ai, feather: m.autoFeather,
          });
        }
      }
      const offscreen = !final || fast;
      gl.bindFramebuffer(F, offscreen ? frame : destination?.fb ?? null);
      if (offscreen) {
        const slot = i % 2;
        bind(0, 4 + slot);
        const size = w + "x" + h;
        if (targetSizes[slot] !== size) {
          gl.texImage2D(
            T,
            0,
            gl.RGBA,
            w,
            h,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null,
          );
          targetSizes[slot] = size;
        }
        gl.framebufferTexture2D(
          F,
          gl.COLOR_ATTACHMENT0,
          T,
          i+1===checkpointEnd ? checkpoint : textures[4 + (i % 2)],
          0,
        );
      }
      if(checkpoint && i===checkpointEnd){
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(T,checkpoint);
      }else bind(0, i ? 4 + ((i - 1) % 2) : 0);
      if (uniformBlur || (layer === 0 && blur && depth)) {
        if (i || !mipReady) {
          gl.generateMipmap(T);
          if (!i) mipReady = true;
        }
        gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else if (i) {
        gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      gl.uniform2f(loc("gradeFlags"), +(previewChannel >= 0 || palettes[0].values.some(v=>v!==0)), +(m.curves != null && m.curves !== defaults.curves));
      if(videoPasses || serial){
        photoFilmActive=!videoPasses;
        // std140: two film vectors, four selection/transform vectors and eight curve knots.
        videoColor.set([m.matchLight,m.matchColor,m.skinRange,m.rollStart,m.haloRadius,m.haloThreshold,m.grainFrame||0,m.grainMotion||0,
          m.proInput||0,m.proGamut||0,m.proOutput||0,m.proRange||0,
          (m.proHue||0)/360,(m.proSat||0)/100,(m.proLight||0)/100,0,
          (m.proHueWidth??30)/360,(m.proSatWidth??35)/100,(m.proLightWidth??35)/100,0,
          m.proShift||0,m.proBoost||0,m.proLift||0,m.proMaskPreview?2:+(!!m.proPicked && !!(m.proShift||m.proBoost||m.proLift))]);
        if(m.proCurves){
          for(let k=0;k<32;k++)videoColor[24+k]=m["proK"+k]||0;
          videoColor[15]=1;
        }
        writeVectors("filmA",videoColor);
        gl.uniform4f(loc("filmControls"), (m.halation||0)/100,(m.rolloff||0)/100,
          (m.protectSkin||0)/100,1-(m.nodeOpacity??100)/100);
        const fitted=m.cm12===2 && m.matchStrength>0;
        if(m.matchStrength){
          gl.uniform3f(loc("matchMix"),(m.cm106??100)*.01,(m.cm107??100)*.01,(m.cm108??100)*.01);
          gl.uniform3f(loc("matchLevels"),(m.cm109??100)*.01,(m.cm110??100)*.01,(m.cm111??100)*.01);
        }
        if(fitted){
          bindMatch(i === mainPass ? a : m);
          gl.uniform4f(loc("matchGuard"), m.cm100 ? m.cm101*.01 : -1,
            (m.cm102||0)*.01,(m.cm103||0)*.01,(m.cm104||0)*.01);
        }
        else if(boundMatch){bind(2,2,D);boundMatch=undefined;}
        gl.uniform4f(loc("matchAnchors"),fitted ? -matchSize : m.anchor0||0,m.anchor1||0,m.anchor2||0,(m.matchStrength||0)/100);
        if(!fitted && m.matchStrength) for(let j=0;j<3;j++){
          const k=j*4;
          gl.uniform4f(loc("matchZone["+j+"]"),m["cm"+k],m["cm"+(k+1)],m["cm"+(k+2)],m["cm"+(k+3)]);
        }
      }
      let values = {
        faceCount:serial && !videoPasses ? 0 : (atlas?.boxes.length ?? 0)/4,
        hasDepth: +!!depth,
        hasFocusPaint:+focusPaint,
        ...m,
        hasCloth: +!!m.ai?.hasCloth,
        useMaterial: +!!m.ai?.material,
        flashPortrait: m.flashPortrait ?? 0,
        flashMeter: m.ai?.faceLight ?? .52,
        flashCast: m.ai?.cast ?? .15,
        hasSkinOutline,
        surfaceAspect: canvas.width / canvas.height,
        useSurface: serial && !videoPasses ? 0 : flare ? 3 : +!!id,
        flip: +final,
        localPass: uniformBlur ? -3 : stacked && layer === -1 ? -2 : Math.sign(layer),
        size: (videoPasses ? !final : serial) ? 1 : n,
        mixPreview: previewChannel,
        overlay: +(layer > 0 && m === a.masks[active]),
      };
      uniforms.forEach((u, index) => {
        const value = Number(values[u.name] ?? defaults[u.name] ?? 0);
        if (previousFloats[index] === value) return;
        gl.uniform1f(loc(u.name), value);
        previousFloats[index] = value;
      });
      const stop=timing?.begin(serial?"โหนด "+(1+i-serialStart):localMask?"มาสก์ "+layer:
        uniformBlur?"เบลอ":layer<0?"ใบหน้า "+(i+1):"ภาพหลัก · เอฟเฟกต์รวม");
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      stop?.();
    });
    if (fast) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(
        0,
        0,
        w,
        h,
        0,
        0,
        canvas.width,
        canvas.height,
        gl.COLOR_BUFFER_BIT,
        gl.LINEAR,
      );
      gl.bindFramebuffer(F, null);
    }
    timing?.finish(w,h);
    // Avoid synchronous driver queries during a gesture. The final full
    // preview and every export still check for errors.
    if ((!interactive || !previewLimit) && gl.getError()) throw Error("เรนเดอร์ไม่สำเร็จ ลองใช้ภาพขนาดเล็กลง");
    if(serialOnly && !destination)videoHistory={passes:videoPasses,w,h,img,lut,fast};
    flashBase=nextBase;
  };
  return Object.assign(render, {
    releaseVideoCache(){
      releaseMatches();
      // Free the uploaded video as well. Invalidate identity so the next upload allocates storage.
      if(videoHistory || interactive){
        bind(0);
        gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        last=undefined;
      }
      // Drop the two scratch surfaces without disturbing the visible buffer
      // or recompiling shaders when the editor returns to the foreground.
      for(let slot=0;slot<2;slot++){
        if(!targetSizes[slot])continue;
        bind(0,4+slot);
        gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        targetSizes[slot]="";
      }
      clearCheckpoint();
      videoHistory=undefined;
    },
    dispose() {
      meter.clear();
      releaseMatches();
      clearCheckpoint();
      videoHistory=undefined;
      flashBase=undefined;
      painting.clear();
      cachedMasks.clear();
      prefix = undefined;
      if (spareFace) gl.deleteTexture(spareFace.texture);
      textures.forEach(t => gl.deleteTexture(t));
      gl.deleteTexture(faceAtlas);
      gl.deleteBuffer(vectors);
      motionPass?.dispose();
      if(motionTarget)gl.deleteFramebuffer(motionTarget);
      gl.deleteFramebuffer(frame);
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  });
}
