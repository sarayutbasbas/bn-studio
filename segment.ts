import loader from "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import * as ort from "onnxruntime-web/wasm";
import binary from "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {
  mjs: new URL(loader, self.location.href).href,
  wasm: new URL(binary, self.location.href).href,
};
async function infer(image, kind) {
  const depth = kind === "depth";
  const scene = kind === "match" || kind === "sky" || kind === "people",
    n = depth ? 392 : scene ? 512 : 320,
    N = n * n;
  const c = new OffscreenCanvas(n, n).getContext("2d")!;
  c.drawImage(image, 0, 0, n, n);

  const pixels = c.getImageData(0, 0, n, n).data;
  const input = new Float32Array(N * 3);
  let max = scene || depth ? 255 : 1;
  if (!scene && !depth)
    for (let i = 0; i < N; i++)
      max = Math.max(max, pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]);
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < N; i++)
      input[k * N + i] =
        (pixels[4 * i + k] / max - [0.485, 0.456, 0.406][k]) /
        [0.229, 0.224, 0.225][k];
  const res = await fetch(
    new URL(
      depth ? "/depth.onnx" : scene ? "/scene.onnx" : "/subject.onnx",
      self.location.origin,
    ),
  );
  if (!res.ok) throw Error("ดาวน์โหลดโมเดลไม่ได้ " + res.status);
  const net = await ort.InferenceSession.create(
    new Uint8Array(await res.arrayBuffer()),
    { executionProviders: ["wasm"] },
  );
  const output = await net.run({
    [net.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, n, n]),
  });
  await net.release();
  const result = output[net.outputNames[0]],
    classes = result.dims[1],
    h = result.dims.at(-2),
    w = result.dims.at(-1);
  const logits = result.data as Float32Array,
    area = w * h;
  let alpha = new Uint8ClampedArray(area),
    count = 0;
  if (depth) {
    if (!area || area !== logits.length) throw Error("ข้อมูลความลึกไม่สมบูรณ์");
    let lo = Infinity,
      hi = -Infinity;
    for (const v of logits) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (!(hi > lo)) throw Error("ประเมินความลึกไม่ได้");
    for (let i = 0; i < area; i++)
      alpha[i] = (255 * (hi - logits[i])) / (hi - lo);
    return { alpha, w, h };
  }
  for (let i = 0; i < area; i++) {
    let v = logits[i];
    if (kind === "match") {
      // ADE20K: person, sky, tree/grass/plant/palm.
      let index = 0, second = -Infinity;
      for (let j=1;j<classes;j++) {
        const score=logits[j*area+i];
        if(score>v){ second=v; v=score; index=j; }
        else second=Math.max(second,score);
      }
      if(v-second>.18)
        alpha[i]=index===12?1:index===2?2:[4,9,17,72].includes(index)?3:0;
      continue;
    }
    if (scene) {
      const target = kind === "sky" ? 2 : 12;
      let other = -Infinity;
      for (let j = 0; j < classes; j++)
        if (j !== target) other = Math.max(other, logits[j * area + i]);
      v = 1 / (1 + Math.exp(3 * (other - logits[target * area + i])));
    }
    if (v > 0.5) count++;
    alpha[i] = 255 * v;
  }
  if (kind === "match") return {alpha,w,h};
  if (count < area * 0.001) throw Error("ตรวจไม่พบพื้นที่ที่เลือก ลองใช้แปรงแทน");
  return { alpha, w, h };
}
// Use semantic evidence only when a person accounts for a substantial
// part of the salient object. Keep object-only shots on the original path.
async function subjectMask(image, initial?:Awaited<ReturnType<typeof infer>>) {
  const mask = initial ?? await infer(image, "subject");
  // Frame the salient region at its original aspect ratio for the scene model.
  let l = mask.w,
    t = mask.h,
    r = 0,
    b = 0;
  mask.alpha.forEach((v, i) => {
    if (v < 100) return;
    const x = i % mask.w,
      y = Math.floor(i / mask.w);
    l = Math.min(l, x);
    t = Math.min(t, y);
    r = Math.max(r, x + 1);
    b = Math.max(b, y + 1);
  });
  const sx = image.width / mask.w,
    sy = image.height / mask.h;
  const size = Math.max((r - l) * sx, (b - t) * sy) * 1.15;
  const left = ((r + l) * sx) / 2 - size / 2,
    top = ((t + b) * sy) / 2 - size / 2;
  const tile = new OffscreenCanvas(512, 512);
  tile
    .getContext("2d")!
    .drawImage(image, left, top, size, size, 0, 0, 512, 512);
  const people = await infer(tile, "people").catch(() => null);
  if (!people) return mask;
  const { w, h, alpha } = mask;
  const source = new OffscreenCanvas(people.w, people.h);
  const ctx = source.getContext("2d")!;
  const pixels = ctx.createImageData(people.w, people.h);
  people.alpha.forEach((v, i) => (pixels.data[i * 4 + 3] = v));
  ctx.putImageData(pixels, 0, 0);
  const scaled = new OffscreenCanvas(w, h).getContext("2d")!;
  scaled.drawImage(source, left / sx, top / sy, size / sx, size / sy);
  const person = scaled.getImageData(0, 0, w, h).data;
  let total = 0,
    overlap = 0;
  for (let i = 0; i < alpha.length; i++) {
    total += alpha[i];
    overlap += (alpha[i] * person[4 * i + 3]) / 255;
  }
  if (overlap > total * 0.35) {
    for (let i = 0; i < alpha.length; i++) {
      // Preserve fine subject edges in the uncertain semantic boundary.
      const confidence = person[4 * i + 3] / 255;
      const t = Math.min(1, confidence * 2);
      alpha[i] *= t * t * (3 - 2 * t);
    }
  }
  return { ...mask, portrait: overlap > total * 0.35 };
}
// Second view retains aspect ratio and reverses left/right model bias.
async function smartSubject(image:ImageBitmap){
  const side=Math.max(image.width,image.height);
  const x=(side-image.width)/2/side, y=(side-image.height)/2/side;
  const tile=new OffscreenCanvas(320,320).getContext("2d")!;
  tile.fillStyle="#777";
  tile.fillRect(0,0,320,320);
  tile.translate(320,0);
  tile.scale(-1,1);
  tile.drawImage(image,x*320,y*320,(1-2*x)*320,(1-2*y)*320);
  const first=await infer(image,"subject").catch(()=>null);
  const other=await infer(tile.canvas,"subject").catch(error=>{
    if(!first)throw error;
    return null;
  });
  const w=first?.w??other.w,h=first?.h??other.h;
  const alpha=new Uint8ClampedArray(w*h);
  for(let i=0;i<alpha.length;i++){
    const u=(i%w+.5)/w, v=(Math.floor(i/w)+.5)/h;
    const a=first?.alpha[i];
    const b=other?.alpha[Math.floor((y+v*(1-2*y))*other.h)*other.w+
      Math.floor((1-x-u*(1-2*x))*other.w)];
    alpha[i]=first&&other?a*.42+b*.58:a??b;
  }
  const mask={alpha,w,h};
  // Joint bilateral upsampling follows source colour boundaries at the silhouette.
  // MediaPipe float masks require aligned rows on mobile and desktop.
  const width=Math.max(4,Math.round(image.width*192/side)*4),height=Math.round(image.height*768/side)||1;
  const ctx=new OffscreenCanvas(width,height).getContext("2d")!;
  ctx.drawImage(image,0,0,width,height);
  const rgb=ctx.getImageData(0,0,width,height).data;
  const out=new Uint8ClampedArray(width*height);
  for(let i=0;i<out.length;i++){
    const px=(i%width+.5)*w/width-.5,py=(Math.floor(i/width)+.5)*h/height-.5;
    const cx=Math.round(px),cy=Math.round(py);
    let total=0,sum=0;
    for(let j=Math.max(0,cy-1);j<=Math.min(h-1,cy+1);j++){
      const row=Math.floor((j+.5)*height/h)*width;
      for(let k=Math.max(0,cx-1);k<=Math.min(w-1,cx+1);k++){
        const q=(row+Math.floor((k+.5)*width/w))*4;
        const diff=(rgb[q]-rgb[4*i])**2+(rgb[q+1]-rgb[4*i+1])**2+(rgb[q+2]-rgb[4*i+2])**2;
        const weight=1/((.3+(k-px)**2+(j-py)**2)**2*(1+diff/1800));
        total+=weight;
        sum+=weight*mask.alpha[j*w+k];
      }
    }
    out[i]=sum/total;
  }
  if(!out.some(v=>v>127))throw Error("ไม่พบตัวแบบ ลองเลือกด้วยแปรง");
  const scene=await infer(image,"people").catch(()=>null);
  return {...mask,alpha:out,w:width,h:height,scene};
}

self.onmessage = async ({ data: { image, kind, hasSubject } }) => {
  try {
    const result = kind==="smartSubject" ? await smartSubject(image) :
      kind === "subject" || kind === "background"
        ? await subjectMask(image)
        : await infer(image, kind);
    if (kind === "background") result.alpha = result.alpha.map((v) => 255 - v);
    if (kind === "depth" && !hasSubject) {
      const subject = await subjectMask(image).catch(() => null);
      postMessage({ ...result, subject });
    } else postMessage(result);
  } catch (e) {
    postMessage({ error: e.message || "ตรวจจับไม่สำเร็จ" });
  } finally {
    image.close();
  }
};
