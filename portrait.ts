import { refineEdges } from "./MaskEdges";
import {
  FilesetResolver,
  FaceLandmarker,
  ImageSegmenter,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";
import {lightingJob} from "./lightingJob";
const meshCache=new WeakMap<ImageBitmap,any[]>();
const classCache=new WeakMap<ImageBitmap,any>();
export function resetDetection(image:ImageBitmap){
  meshCache.delete(image);
  classCache.delete(image);
}
export async function locate(
  image: ImageBitmap,
  signal?: AbortSignal,
  faceOnly = false,
  includeSkin = true,
  forLight = false,
) {
  const wasm = await FilesetResolver.forVisionTasks("/vision");
  signal?.throwIfAborted();
  const c = document.createElement("canvas"),
    k = Math.min(1, 1024 / Math.max(image.width, image.height));
  c.width = Math.round(image.width * k);
  c.height = Math.round(image.height * k);
  c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
  const found = meshCache.get(image) ?? [];
  if(!meshCache.has(image)){
  const face = await FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/face.task" },
    numFaces: 10,
    minFaceDetectionConfidence: 0.4,
  });

  try {
    signal?.throwIfAborted();
    found.push(...face.detect(c).faceLandmarks);
    // Overlapping square windows give smaller faces more detector pixels.
    const tile = document.createElement("canvas");
    const side = Math.round(Math.min(c.width, c.height) * 0.68);
    tile.width = tile.height = side;
    const distance = (a, b) =>
      Math.hypot((a.x - b.x) * c.width, (a.y - b.y) * c.height);
    const span = (f) => distance(f[10], f[152]);
    if (side >= 96)
      for (const x of [0, (c.width - side) / 2, c.width - side]) {
        for (const y of [0, (c.height - side) / 2, c.height - side]) {
          if (found.length >= 10) break;
          await new Promise((resolve) => setTimeout(resolve, 0));
          signal?.throwIfAborted();
          tile
            .getContext("2d")!
            .drawImage(c, x, y, side, side, 0, 0, side, side);
          for (const points of face.detect(tile).faceLandmarks) {
            const f = points.map((p) => ({
              x: (x + p.x * side) / c.width,
              y: (y + p.y * side) / c.height,
              z: p.z * side / c.width,
            }));
            if (
              !found.some(
                (t) => distance(t[1], f[1]) < 0.45 * Math.max(span(t), span(f)),
              )
            )
              found.push(f);
            if (found.length >= 10) break;
          }
        }
      }
    found.sort((a, b) => a[1].x - b[1].x);
  } finally {
    face.close();
  }
  meshCache.set(image,found);
  }
  signal?.throwIfAborted();
  let poses = [];
  if (!faceOnly) {
    const body = await PoseLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: "/pose.task" },
      numPoses: Math.max(1, found.length),
    });

    try {
      signal?.throwIfAborted();
      poses = body.detect(c).landmarks;
    } finally {
      body.close();
    }
  }
  const pt = (p) => [p.x, p.y];
  function describe(f) {
    const dist = (b, t) =>
      Math.hypot((b[0].x - t[1].x) * c.width, (b[0].y - t[1].y) * c.height);
    const b = f
      ? poses
          .filter((b) => found.every((t) => dist(b, f) <= dist(b, t)))
          .sort((a, b) => dist(a, f) - dist(b, f))[0]
      : poses[0];
    const mid = (i, j) => [(f[i].x + f[j].x) / 2, (f[i].y + f[j].y) / 2];
    const facePoints = f
      ? [
          pt(f[152]),
          mid(33, 133),
          mid(263, 362),
          mid(13, 14),
          pt(f[234]),
          pt(f[454]),
          pt(f[10]),
          pt(f[1]),
        ]
      : [];
    const limbs = [
      [11, 13],
      [13, 15],
      [12, 14],
      [14, 16],
      [23, 25],
      [25, 27],
      [24, 26],
      [26, 28],
    ].map(([i, j]) =>
      b && b[i].visibility > 0.45 && b[j].visibility > 0.45
        ? [pt(b[i]), pt(b[j])]
        : null,
    );
    // Two closed contours leave the mouth opening and teeth untouched.
    const mouth = f
      ? [
          61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314,
          17, 84, 181, 91, 146, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415,
          308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
        ].map((i) => pt(f[i]))
      : [];
    const outline = f
      ? [
          10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365,
          379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93,
          234, 127, 162, 21, 54, 103, 67, 109,
        ].map((i) => pt(f[i]))
      : [];
    const irises = f
      ? [468, 469, 159, 145, 473, 474, 386, 374].map((i) => pt(f[i]))
      : [];
    return { facePoints, limbs, mouth, outline, irises, headMask: null, ...(forLight ? {mesh:f} : {}) };
  }
  const faces = found.map(describe);
  if (includeSkin && faces.length) {
    try {
      await refineHeads(wasm, image, faces, signal);
    } catch (error) {
      signal?.throwIfAborted();
      console.warn("Using landmark contours", error);
    }
  }
  return { ...(faces[0] ?? describe(null)), faces, index: 0 };
}

// MediaPipe Selfie Multiclass 256x256, class 1 is hair and class 3 is facial skin.
export async function segmentHair(image:ImageBitmap){
  let result=classCache.get(image);
  if(!result){
    result=await classify(image);
    classCache.set(image,result);
  }
  return result.hair;
}
async function classify(image: ImageBitmap) {
  const wasm = await FilesetResolver.forVisionTasks("/vision");
  const model = await ImageSegmenter.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/hair.tflite" },
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  try {
    const c = document.createElement("canvas"),
      scale = Math.min(1, 768 / Math.max(image.width, image.height));
    c.width = Math.max(1, Math.round(image.width * scale));
    c.height = Math.max(1, Math.round(image.height * scale));
    c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
    const result = model.segment(c);
    try {
      const mask = result.confidenceMasks![0];
      const skin = result.confidenceMasks![3].getAsFloat32Array();
      const rgb = c.width===mask.width && c.height===mask.height
        ? c.getContext("2d")!.getImageData(0,0,c.width,c.height).data : null;
      const hair = Uint8Array.from(result.confidenceMasks![1].getAsFloat32Array(),v=>Math.round(v*255));
      if(rgb) hair.set(refineEdges(hair,rgb,mask.width,mask.height));
      const channel=(index:number)=>Uint8Array.from(
        result.confidenceMasks![index].getAsFloat32Array(),v=>Math.round(v*255));
      const shared={w:mask.width,h:mask.height,skin:Uint8Array.from(skin,v=>Math.round(v*255))};
      const body=channel(2);
      return {
        hair:{...shared,alpha:hair,body},
      };
    } finally {
      result.close();
    }
  } finally {
    model.close();
  }
}

// Run the multiclass model close to each head so small ears and bangs
// aren't lost when the full frame is downsampled to the model input.
async function refineHeads(wasm, image, faces, signal) {
  const model = await ImageSegmenter.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/hair.tflite" },
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  const tile = document.createElement("canvas");
  const n = 384;
  tile.width = tile.height = n;
  const ctx = tile.getContext("2d")!;
  const { width: W, height: H } = image;
  const heads = faces.map(({ facePoints: p }) => {
    const dx = (p[0][0] - p[6][0]) * W,
      dy = (p[0][1] - p[6][1]) * H;
    const height = Math.max(1, Math.hypot(dx, dy));
    const width = Math.max(
      0.6 * height,
      Math.hypot((p[4][0] - p[5][0]) * W, (p[4][1] - p[5][1]) * H),
    );
    return {
      x: ((p[0][0] + p[6][0]) * W) / 2,
      y: ((p[0][1] + p[6][1]) * H) / 2,
      height,
      width,
      s: dx / height,
      c: dy / height,
    };
  });
  const ramp = (v: number) => Math.max(0, Math.min(1, v));
  try {
    for (const [index, head] of heads.entries()) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      const { x, y, width, height, s, c } = head;
      const side = Math.max(height * 2.25, width * 2);
      const left = x + 0.13 * height * s - side / 2,
        top = y + 0.13 * height * c - side / 2;
      ctx.fillStyle = "#777";
      ctx.fillRect(0, 0, n, n);
      ctx.drawImage(
        image,
        (-left * n) / side,
        (-top * n) / side,
        (W * n) / side,
        (H * n) / side,
      );
      const result = model.segment(tile);
      try {
        const masks = result.confidenceMasks!;
        const { width: w, height: h } = masks[1];
        const hair = masks[1].getAsFloat32Array(),
          body = masks[2].getAsFloat32Array(),
          face = masks[3].getAsFloat32Array();
        const alpha = new Uint8ClampedArray(w * h);
        let count = 0;
        for (let i = 0; i < alpha.length; i++) {
          const px = left + (((i % w) + 0.5) * side) / w,
            py = top + ((Math.floor(i / w) + 0.5) * side) / h;
          const dx = px - x,
            dy = py - y;
          const u = Math.abs(dx * c - dy * s) / width,
            v = (dx * s + dy * c) / height;
          // Side bands cover ears. Below the jaw, restrict body skin
          // to a neck-width strip and fade before reaching the chest.
          const ear =
            ramp((0.71 - u) / 0.09) * ramp((0.33 - Math.abs(v - 0.04)) / 0.09);
          const neck =
            ramp((0.46 - u) / 0.11) *
            ramp((v - 0.15) / 0.18) *
            ramp((1.08 - v) / 0.17);
          const headArea =
            ramp((0.73 - u) / 0.1) *
            ramp((v + 0.84) / 0.15) *
            ramp((0.74 - v) / 0.17);
          if (!(headArea || neck)) continue;
          const dist = Math.hypot(dx, dy) / height;
          if (
            heads.some(
              (other) =>
                other !== head &&
                Math.hypot(px - other.x, py - other.y) / other.height < dist,
            )
          )
            continue;
          const skin =
            face[i] * Math.max(headArea, neck) + body[i] * Math.max(ear, neck);
          alpha[i] =
            255 * ramp((skin - 0.12) / 0.62) * ramp((0.55 - hair[i]) / 0.42);
          if (alpha[i] > 128) count++;
        }
        if (count > w * h * 0.015)
          faces[index].headMask = {
            w,
            h,
            alpha,
            region: [left / W, top / H, side / W, side / H],
            span: width / W,
          };
      } finally {
        result.close();
      }
    }
  } finally {
    model.close();
  }
}


export async function measureLightFaces(img:ImageBitmap,signal:AbortSignal,previousHair){
  const {faceLightMap}=await import("./FaceLight");
  const {faces}=await locate(img,signal,true,false,true);
  signal.throwIfAborted();
  const edges=FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  // Mesh detection has already released the face model. Overlap only the
  // lightweight atlas rasterizer with hair inference, not two neural models.
  const [lightFaces,hairMask]=await Promise.all([
    lightingJob(img,"atlas",{faces,edges},signal,()=>faceLightMap(faces,edges,img)),
    faces.length && !previousHair?.body
      ? segmentHair(img).catch(()=>previousHair) : previousHair,
  ]);
  return {lightFaces,hairMask};
}
