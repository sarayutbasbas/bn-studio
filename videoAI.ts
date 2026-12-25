import { fetchEdit } from "./AccessCode";
import { videoSurface } from "./videoSurface";
import { recipe, type Tone } from "./cinematicTones";
import { appHeaders, providers } from "./AccessCode";
import { enabled, nodes, selectNode, MAX_NODES } from "./gradeStack";
import { pipeline, type Grade } from "./videoGrade";
import type { timeline } from "./VideoTrim";

function wait(v: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(error, 12000);
    function clean() {
      clearTimeout(timer);
      v.removeEventListener(event, done);
      v.removeEventListener("error", error);
      signal.removeEventListener("abort", error);
    }
    function done() {
      clean();
      resolve();
    }
    function error() {
      clean();
      reject(Error("อ่านเฟรมวิดีโอไม่ได้"));
    }
    v.addEventListener(event, done);
    v.addEventListener("error", error);
    signal.addEventListener("abort", error);
  });
}

async function sample(
  file: Blob,
  g: Grade,
  track: ReturnType<typeof timeline>,
  signal: AbortSignal,
  local: boolean,
) {
  const v = document.createElement("video"),
    url = URL.createObjectURL(file);
  const light: number[] = [];
  const meter = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!;
  const body = new FormData();
  body.set("mode", "videoGrade");
  let pipe: ReturnType<typeof pipeline> | undefined;
  try {
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await wait(v, "loadedmetadata", signal);
    const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    if (g.crop || g.cube || g.keys?.length || nodes(g).some(enabled))
      pipe = pipeline(
        canvas,
        Math.round(v.videoWidth * scale),
        Math.round(v.videoHeight * scale),
      );
    const grade = { ...g, stabilization: undefined };
    const times = local ? [0.15, 0.5, 0.82] : [0.15, 0.35, 0.5, 0.82];
    const count = times.length;
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const t = track.source(track.total * times[i]);
      v.currentTime = t;
      await wait(v, "seeked", signal);
      if (pipe) pipe.render(grade, t, true, v);
      else if (!local)
        canvas
          .getContext("2d", videoSurface)!
          .drawImage(v, 0, 0, canvas.width, canvas.height);
      meter.canvas.width = Math.max(1, Math.round(canvas.width / 8));
      meter.canvas.height = Math.max(1, Math.round(canvas.height / 8));
      meter.drawImage(
        pipe || !local ? canvas : v,
        0,
        0,
        meter.canvas.width,
        meter.canvas.height,
      );
      const pixels = meter.getImageData(
        0,
        0,
        meter.canvas.width,
        meter.canvas.height,
      ).data;
      for (let j = 0; j < pixels.length; j += 4) {
        const y =
          (pixels[j] * 0.2126 +
            pixels[j + 1] * 0.7152 +
            pixels[j + 2] * 0.0722) /
          255;
        if (y > 0.025) light.push(y);
      }
      if (local) continue;
      const jpeg = await new Promise<Blob | null>((r) =>
        canvas.toBlob(r, "image/jpeg", 0.82),
      );
      if (!jpeg) throw Error("สร้างภาพตัวอย่างไม่ได้");
      body.append(i ? "frame" : "image", jpeg, "sample.jpg");
    }
    light.sort((a, b) => a - b);
    const mid = light[Math.floor(light.length / 2)] ?? 0.4;
    const gain = Math.max(-3.6, Math.min(19, (0.43 - mid) * 82));
    return { body, gain };
  } finally {
    pipe?.dispose();
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

// Re-encode only thumbnails so the camera metadata and originals stay local.
export async function referenceJPEG(file:File,signal:AbortSignal){
  const img=await createImageBitmap(file).catch(()=>{throw Error("เปิด REF ไม่ได้ ลองใช้ JPEG หรือ PNG")});
  try{
    signal.throwIfAborted();
    const c=document.createElement("canvas");
    const scale=Math.min(1,768/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*scale));
    c.height=Math.max(1,Math.round(img.height*scale));
    const ctx=c.getContext("2d")!;
    ctx.fillStyle="#808080";
    ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(img,0,0,c.width,c.height);
    for(const quality of [.86,.7,.5]){
      const jpeg=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,"image/jpeg",quality));
      if(jpeg&&jpeg.size<=450000)return jpeg;
    }
    throw Error("ย่อภาพอ้างอิงไม่ได้");
  }finally{img.close()}
}

export async function shotFrames(file:Blob,g:Grade,track:ReturnType<typeof timeline>,signal:AbortSignal){
  const {body}=await sample(file,g,track,signal,false);
  const frames=body.getAll("frame") as Blob[];
  return [body.get("image") as Blob,frames[1],frames[2]];
}

export function filmBase(g:Grade,film:string){
  if(!film)return g;
  const list=nodes(g);
  if(list.length===1&&!enabled(list[0])&&!list[0].name&&!list[0].locked&&!list[0].disabled&&!list[0].preset&&!Object.keys(list[0].global).length)list.pop();
  if(list.length>=MAX_NODES-1)throw Error("ต้องมีพื้นที่สำหรับฟิล์มและโหนด AI");
  const warm=film==="Kodak";
  list.push({name:"Film · "+film,global:warm?
    {temp:5,contrast:11,grade0:201,grade1:7,grade6:41,grade7:12,mixer10:-12,rolloff:26,halation:9}:
    {temp:-4,tint:2,contrast:5,grade0:175,grade1:10,grade6:54,grade7:6,mixer9:10,mixer16:-8,rolloff:18,halation:5},
    curves:[warm?[[0,6],[64,56],[128,130],[192,202],[255,249]]:[[0,10],[64,65],[128,134],[192,198],[255,246]],...Array.from({length:3},()=>[[0,0],[255,255]])]});
  return selectNode(g,list,list.length-1);
}

export async function cinematic(
  file: Blob,
  g: Grade,
  track: ReturnType<typeof timeline>,
  signal: AbortSignal,
  tone: "auto" | Tone = "auto",
  refs:Blob[]=[],
  stage:"first"|"reserve"|"refine"="first",
  prompt="",variant="",shot=false,
) {
  const list = nodes(g);
  if (list.length >= MAX_NODES) throw Error("โหนดเต็มแล้ว");
  const first = list[0];
  if (
    list.length === 1 &&
    !first.name &&
    !first.disabled && !first.locked &&
    !first.curves &&
    !first.preset &&
    !Object.keys(first.global).length
  )
    list.pop();
  const local = tone !== "auto";
  if(refs.length>3)throw Error("เลือก REF ได้สูงสุด 3 รูป");
  const limit=stage==="refine"?list.length+1:MAX_NODES-Number(stage==="reserve");
  if(list.length>=limit)throw Error("ต้องมีที่ว่างอย่างน้อย 2 โหนดเพื่อปรับซ้ำ");
  const { body, gain } = await sample(file, g, track, signal, local);
  signal.throwIfAborted();
  if(stage==="reserve")body.set("reserve","1");
  if(prompt)body.set("direction",prompt);
  if(variant)body.set("variant",variant);
  if(shot)body.set("shot","1");
  if(stage==="refine")body.set("refine","1");
  if(!local)for(const file of refs){
    signal.throwIfAborted();
    body.append("reference",file,"ref.jpg");
  }
  async function request() {
    const res = await fetchEdit(providers.OpenAI.endpoint, {
      method: "POST",
      headers: appHeaders,
      body,
      signal,
    });
    if (!res.ok) throw Error((await res.text()).slice(0, 180) || "ปรับสีไม่ได้");
    return await res.json();
  }
  const values = local ? {} : await request();
  function pick(keys: string) {
    const out: Record<string, number> = {};
    if (local) return out;
    for (const k of keys.split(" ")) {
      if (!Number.isFinite(values[k])) throw Error("ค่าปรับสีไม่ครบ");
      if (values[k]) out[k] = values[k];
    }
    return out;
  }
  const light = pick("exposure contrast high shadow white black temp tint");
  const skin = pick("mixer3 mixer4 mixer5");
  const look = pick("vib sat grade0 grade1 grade6 grade7 vignette");
  if(!local&&(refs.length||prompt||variant||stage!=="first")){
    const start=list.length;
    const palette={...look,...pick("grade3 grade4")};
    for(let i=0;i<24;i++){
      if(i>=3&&i<=5)continue;
      Object.assign(palette,pick("mixer"+i));
    }
    const {toe=0,shoulder=0}=pick("toe shoulder");
    const curves=toe||shoulder?[
      [[0,toe],[64,64],[128,128],[192,192],[255,255+shoulder]],
      ...Array.from({length:3},()=>[[0,0],[255,255]])
    ]:undefined;
    const {temp,tint,...levels}=light;
    const balance=pick("temp tint");
    Object.assign(levels,pick("rolloff"));
    Object.assign(skin,pick("protectSkin"));
    const layers:import("./gradeStack").ColorNode[]=[
      {name:"AI REF · แสง",global:levels,curves},
      {name:"AI REF · สมดุลสีขาว",global:balance},
      {name:"AI REF · พาเลตสี",global:palette},
      {name:"AI REF · ผิว",global:skin}
    ];
    for(const layer of layers){
      if(!layer.curves&&!Object.keys(layer.global).length)continue;
      if(list.length<limit)list.push(layer);
      else{
        const last=list[list.length-1];
        last.name="AI REF · รวม";
        Object.assign(last.global,layer.global);
      }
    }
    if(stage==="refine"){
      if(list.length===start)return g;
      list[start].name="AI REF · ปรับละเอียด";
      return selectNode(g,list,start);
    }
    if(list.length===start)return g;
    return selectNode(g,list,start);
  }
  const id = tone === "auto" ? (values.olive === 1 ? "olive" : "amber") : tone;
  const style = recipe(id);
  light.cineLift = Math.round(gain * 0.8 * 100) / 100;
  if (local || values.faces === 1 || Object.keys(skin).length)
    skin.cineSkin = style.skin;
  if (style.grade) Object.assign(look, style.grade);
  else {
    look[id === "olive" ? "cineOlive" : "cineAmber"] = 80;
    look.cineToe = Math.round(Math.min(15, Math.max(0, gain)) * 100) / 100;
  }
  const curves = style.curve
    ? [
        style.curve.map((v, i) => [Math.min(i * 64, 255), v]),
        ...Array.from({ length: 3 }, () => [
          [0, 0],
          [255, 255],
        ]),
      ]
    : undefined;
  const start = list.length;
  if (MAX_NODES - list.length > 1)
    list.push({ name: "CineDesk · แสง", global: light });
  else Object.assign(look, light);
  if (Object.keys(skin).length && MAX_NODES - list.length > 1)
    list.push({ name: "CineDesk · ผิว", global: skin });
  else Object.assign(look, skin);
  list.push({ name: style.name, global: look, curves });
  return selectNode(g, list, start);
}
