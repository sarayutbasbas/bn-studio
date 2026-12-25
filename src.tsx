import {pasteVideo} from "./videoClipboard";
import {nodes as videoNodes} from "./gradeStack";
import {PhotoColor} from "./PhotoColor";
import { useToolOrder, UXActions } from "./EditorUX";
import {mergeVideoPreset} from "./VideoPresets";
import { EffectPanel,effectKeys } from "./EffectPanel";
import {hues, MixerRow, ZoneBar, zoneNames, WheelMarker} from "./ColorPanels";
import {ColorActions} from "./ColorActions";
import {CurvePanel,pos,drag} from "./CurvePanel"
import {VideoEditor} from "./VideoEditor";
import {gradedPoster} from "./collageGrade";
import {videoThumb,gradeEdited} from "./videoGrade";
import {deleteDrafts,preserveDraftSources} from "./CollageDrafts";
import { light, colors } from "./adjustmentControls";
import { presets } from "./builtInPresets";
import {appendHistory,limitHistory,historySteps,historyMB} from "./EditHistory";
import {packEdit,readEdit} from "./EditStorage";
import { expandEdits } from "./expandEdits";
import { SecondaryTabs } from "./SecondaryTabs";
import { blurSettings } from "./blurSettings";
import { ResetButton } from "./ResetButton";
import { BrushHeader, MaskBrushHeader, MaskBrushModes, MaskFoldButton } from "./MaskBrushControls";
import { MaskEditIcon } from "./MaskEditIcon";
import {AIProgress} from "./AIProgress";
import {orderPhotos,editSize,originalSize,storageError} from "./PhotoStorage";
import { applyPeople } from "./PeopleLayer";
import { PeopleRemoval } from "./PeopleRemoval";
import { flashInput, decodeFlash, flashSource, unpackLight, flashDrag } from "./FlashLayer";
import { QuickFlash } from "./QuickFlash";
import { Sparkles } from "lucide-react";
import { downloadCube, readCube } from "./Cube";
import { clearPresetPreviews } from "./PresetPreview";
import {switchFace} from "./faceEdits";
import { previewCache } from "./previewCache";
import { PhotoDetails } from "./PhotoDetails";
import { surfaceSettings } from "./surfaces";
import { SurfaceEditor, SurfaceTools, SurfacePicker } from "./SurfacePicker";
import { startOffline } from "./Offline";
import { lipMask } from "./LipMask";
import { PresetBrowser } from "./PresetBrowser";
import { blendPreset } from "./PresetStrength";
import { BeautyPanel, BeautyTabs, beautyGroups, beautyFields, beautyKeys } from "./BeautyPanel";
import { slidePhoto } from "./SlidePhoto";
import { maxZoom, usePhotoGestures } from "./PhotoGestures";
import { useEditorDialog } from "./EditorDialog";
import { albums } from "./PresetAlbums";
import { RetouchPanel, modes as retouchModes } from "./RetouchPanel";
import { Folder, Pencil, CopyPlus } from "lucide-react";
import { Gallery, captureTime, matchesTab } from "./Gallery";
import { dismissSheet, watchPopups, pullPreviewLayer } from "./Sheets";
import { Info, Ellipsis, Copy, ClipboardPaste, RefreshCw } from "lucide-react";
import { LensPanel, FocusPoint, autoFocus } from "./Lens";
import { CopySheet, maskRecipes, pasteSettings } from "./CopySheet";
import { GradientHandles } from "./GradientHandles";
function releaseMedia(img) {
  img?.close();
}
import {
  SliderActivity,
  ThumbRange,
  useMaskInput,
  BrushLens,
} from "./MaskInput";
import { maskCanvas } from "./engine";
import { bounds, visibleFaceIndices } from "./geometry";
import { Stage } from "./Stage";
import { CropTools } from "./CropTools";
import { geometryOf } from "./geometry";
import { Smile, ScanFace, SplitSquareHorizontal } from "lucide-react";
import ExportSheet from "./ExportSheet";
import { UserRound, Cloud, ScanLine, Wallpaper } from "lucide-react";
import React, { useState as state, useRef, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import Dexie from "dexie";
import { defaults, renderer } from "./engine";
import {
  Zap, ZapOff,
  Undo2,
  Redo2,
  History,
  Download,
  SlidersHorizontal,
  Blend,
  Crop,
  CircleDashed,
  Sun,
  Thermometer,
  Aperture,
  Triangle,
  Focus,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  RotateCw,
  FlipHorizontal,
  Plus,
  Scan,
  ChevronLeft,
  Eye,
  EyeOff,
  Trash2,
  X,
  Brush,
  Eraser,
  Radius,
  SquareDashed,
  Save,
  ChartSpline,
  Palette,

  Layers,
  Share,
  Check,
  Image as Photo,
} from "lucide-react";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import "./style.css";
const db: any = new Dexie("StudioBN");
db.version(1).stores({
  photos: "id",
  files: "id",
  edits: "id",
  presets: "name",
  luts: "name",
});
db.version(2).stores({nodePresets:"++id"});
const videoWrites = new Map<string, Promise<void>>();
// Updating any field rewrites the entire IndexedDB record, including old Blob thumbnails.
async function updatePhoto(id: string, patch: any) {
  if (videoWrites.has(id)) await videoWrites.get(id);
  return db.transaction("rw", db.photos, async () => {
    const row = await db.photos.get(id);
    if (!row) return false;
    const next = { ...row, ...patch };
    for (const key of ["thumb", "previewThumb"]) {
      if (next[key] instanceof Blob)
        next[key] = await Dexie.waitFor(next[key].arrayBuffer());
    }
    await db.photos.put(next);
    return true;
  });
}
async function storeVideo(row, file: File) {
  try {
    await db.transaction("rw", db.photos, db.files, async () => {
      await Promise.all([db.files.put({id:row.id,file}), db.photos.put(row)]);
    });
  } catch (error) {
    // Some WebKit stores reject File objects. Avoid one huge ArrayBuffer.
    if (!["UnknownError","DataCloneError","DataError"].includes(error.name)) throw error;
    const {name,type,lastModified}=file;
    // File cloning may fail even when plain Blob storage works. A slice
    // shares the backing file without reading the entire clip into JS.
    try {
      await db.transaction("rw", db.photos, db.files, async () => {
        await db.files.put({id:row.id,blob:file.slice(0,file.size,type),name,type,lastModified,size:file.size});
        await db.photos.put(row);
      });
      return;
    } catch (fallback) {
      if (!["UnknownError","DataCloneError","DataError"].includes(fallback.name)) throw fallback;
    }
    const id=row.id, size=4*1024*1024;
    // Read outside IndexedDB transactions. A slow iCloud read must not
    // expire a transaction or keep Dexie spinning for the whole import.
    let chunks=0;
    try {
      // Overlap the next read with the current write, bounded to two chunks.
      let bytes = await file.slice(0,size).arrayBuffer();
      for(let offset=size;bytes.byteLength;offset+=size){
        const [next] = await Promise.all([
          file.slice(offset,offset+size).arrayBuffer(),
          db.files.put({id:[id,chunks++],bytes}),
        ]);
        bytes = next;
      }
      await db.transaction("rw",db.photos,db.files,async()=>{
        await db.files.put({id,chunks,name,type,lastModified,size:file.size});
        await db.photos.put(row);
      });
    } catch (failure) {
      await db.files.where(":id").between([id,0],[id,Infinity]).delete().catch(()=>{});
      throw failure;
    }
  }
}
// Concurrent gallery/editor requests share one read, never retain a completed clip.
const fileReads = new Map<string, Promise<File>>();
function storedFile(id: string): Promise<File> {
  const pending = fileReads.get(id);
  if (pending) return pending;
  const task = readStoredFile(id).finally(() => fileReads.delete(id));
  fileReads.set(id, task);
  return task;
}
async function readStoredFile(id: string) {
  const stored = await db.files.get(id);
  if (!stored) throw Error("ไม่พบไฟล์ในคลัง");
  if(stored.chunks){
    const parts:Blob[]=[];
    for(let i=0;i<stored.chunks;i+=2){
      const keys = i+1<stored.chunks ? [[id,i],[id,i+1]] : [[id,i]];
      for(const part of await db.files.bulkGet(keys)) parts.push(new Blob([part.bytes]));
    }
    return new File(parts,stored.name,{type:stored.type,lastModified:stored.lastModified});
  }
  return (
    stored.file ||
    new File([stored.blob ?? stored.bytes], stored.name, {
      type: stored.type,
      lastModified: stored.lastModified,
    })
  );
}
function asImage(value) {
  return value instanceof Blob
    ? value
    : new Blob([value], { type: "image/jpeg" });
}
const createPhotoWorker = () =>
  new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
const faceThumbnails = new WeakMap<HTMLCanvasElement, unknown>();
const previews = previewCache(createPhotoWorker, storedFile);
// A batch uses one worker sequentially to bound decoded image memory.
const job = (data, batch?: Worker): Promise<any> =>
  new Promise((resolve, reject) => {
    const w = batch ?? createPhotoWorker();
    w.onmessage = ({ data }) => {
      if (!batch) w.terminate();
      data.error ? reject(Error(data.error)) : resolve(data);
    };
    w.onerror = (e) => {
      w.terminate();
      reject(Error(e.message));
    };
    w.postMessage(data);
  });
const useEdit = create<any>(() => ({ a: defaults, past: [], future: [] }));
let snapshot,
  serial = 0,
  originalProxy,
  file,
  draw,
  loaded = "",
  timer;
function withBeautyFace(portrait, index: number) {
  const face = portrait.faces[index] ?? {
    facePoints: [], outline: [], mouth: [], irises: [], headMask: null, limbs: [],
  };
  return { ...portrait, ...face, index };
}
function change(p, group = false, replace = false) {
  let { a, past } = useEdit.getState();
  if (!group || !snapshot) past = appendHistory(past,a);
  snapshot = group;
  useEdit.setState({ a: replace ? p : { ...a, ...p }, past, future: [] });
}
// Modal autofocus after a tap should not look like a hovered button.
window.addEventListener("pointerdown", () => document.documentElement.classList.remove("keyboardNavigation"), true);
window.addEventListener("keydown", e => {
  if (e.key === "Tab" || e.key.startsWith("Arrow")) document.documentElement.classList.add("keyboardNavigation");
}, true);
window.addEventListener("pointerup", () => (snapshot = false));
window.addEventListener("pointercancel", () => (snapshot = false));
function undo(back = true) {
  let { a, past, future } = useEdit.getState();
  if (back ? past.length : future.length)
    useEdit.setState(
      back
        ? { a: past.at(-1), past: past.slice(0, -1), future: [...future, a] }
        : { a: future.at(-1), future: future.slice(0, -1), past: [...past, a] },
    );
}
const clamp = (v, max = 1) => Math.max(0, Math.min(max, v));
const tools = [
  ["ปรับแต่ง", SlidersHorizontal],
  ["พรีเซ็ต", Blend],
  ["ครอป", Crop],
  ["มาสก์", CircleDashed],
  ["เกรดสี", Palette],

  ["รีทัช", Eraser],
  ["Beauty", ScanFace],
];
const groups = [
  ["แสง", Sun],
  ["สี", Thermometer],
  ["รายละเอียด", Triangle],
  ["แฟลช", Zap],
  ["เอฟเฟค", Focus],
  ["พื้นผิว", Layers],
  ["เบลอ", Aperture],
  ["เอฟเฟคเบลอ", Sparkles],
];
function icon(I, title, onClick, active = false, disabled = false) {
  return (
    <button
      aria-label={title}
      title={title}
      className={active ? "selected" : ""}
      onClick={onClick}
      disabled={disabled}
    >
      <I />
    </button>
  );
}
function histogram(canvas, hist) {
  if (!hist) return;
  let tmp = document.createElement("canvas");
  tmp.width = 320;
  tmp.height = 200;
  let c = tmp.getContext("2d")!;
  c.drawImage(canvas, 0, 0, 320, 200);
  let d = c.getImageData(0, 0, 320, 200).data;
  let ctx = hist.getContext("2d");
  ctx.clearRect(0, 0, 512, 144);
  ctx.globalCompositeOperation = "screen";
  ["#d44952", "#41ab73", "#477fed"].forEach((col, k) => {
    let bins = Array(256).fill(0);
    for (let i = k; i < d.length; i += 4) bins[d[i]]++;
    ctx.beginPath();
    ctx.moveTo(0, 144);
    bins.forEach((v, i) => ctx.lineTo(i * 2, 144 - Math.sqrt(v) * 3.8));
    ctx.lineTo(512, 144);
    ctx.fillStyle = col;
    ctx.fill();
  });
}
function MaskThumbnail({ mask, a, proxy }) {
  const ref = useRef<HTMLCanvasElement>(null);
  effect(() => {
    if (!proxy) return;
    const k = 160 / Math.max(proxy.width, proxy.height);
    const img = {
      width: Math.round(proxy.width * k),
      height: Math.round(proxy.height * k),
    };
    const { w, h } = bounds(a, img);
    const canvas = ref.current!;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = mask.invert ? "white" : "black";
    ctx.fillRect(0, 0, w, h);
    const layer = maskCanvas(mask, w, h, a, img);
    const c = layer.getContext("2d")!;
    c.globalCompositeOperation = "source-in";
    c.fillStyle = mask.invert ? "black" : "white";
    c.fillRect(0, 0, w, h);
    ctx.drawImage(layer, 0, 0);
  }, [
    mask.ai,
    mask.autoFeather,
    mask.invert,
    mask.strokes,
    JSON.stringify(geometryOf(a)),
  ]);
  return <canvas ref={ref} />;
}
const maskGroups = [
  ["แสง", Sun, light],
  ["สี", Thermometer, colors],
  [
    "เอฟเฟกต์",
    Focus,
    [
      ["textureAmt", "ความละเอียดพื้นผิว"],
      ["clarity", "ความชัดเจน"],
      ["haze", "ลบหมอกควัน"],
    ],
  ],
  [
    "รายละเอียด",
    Triangle,
    [
      ["sharp", "ความคมชัด", 0],
      ["noise", "ลดจุดรบกวน", 0],
    ],
  ],

] as const;
const mixerKeys = Array.from({length:24}, (_,i)=>"mixer"+i);
const gradeKeys = ["blend","balance",...Array.from({length:12}, (_,i)=>"grade"+i)];
const groupKeys = [
  [...light.map(([key])=>key), "curves","recoverLights"],
  [...colors.map(([key])=>key), "mono", ...mixerKeys, ...gradeKeys],
  ["sharp","noise"],
  ["aiAmount"],
  effectKeys,
  ["surfaceId"],
  ["blur"],
  ["blurPower"],
];
function changedKeys(a,keys) {
  return keys.some(k=>k==="curves"
    ? JSON.stringify(a.curves)!==JSON.stringify(defaults.curves)
    : (a[k] ?? defaults[k] ?? 0)!==(defaults[k] ?? 0));
}
function resetValues(keys) {
  return Object.fromEntries(keys.map(k=>[k,defaults[k] ?? 0]));
}
function indicators(a) {
  const changed = (keys: string) => changedKeys(a,keys.split(" "));
  const grade = changedKeys(a,gradeKeys);
  const groups = groupKeys.map(keys=>changedKeys(a,keys));
  const {blur,blurPower} = blurSettings(a);
  groups[1] ||= !!a.photoNodes?.length;
  groups[6] = !!blur;
  groups[7] = !!blurPower;
  groups[3] = !!(a.aiFlash && a.aiAmount) || a.masks.some(m => !m.hidden && m.flashPower);
  const crop = changed("distortion rotation angle ratio crop tiltV tiltH projection stretch scaleDelta shiftX shiftY") || !!a.mirror || !!a.expand || !!a.expansion;
  const preset = !!a.appliedPreset || !!a.lut;
  const tools = [
    groups.some(Boolean),
    preset,
    crop,
    !!a.masks.length,
    grade,
    !!a.spots?.length || !!a.peopleRemoval?.patch,
    !!a.warps?.length || changed(beautyKeys.join(" ")) || !!Object.keys(a.otherFaces ?? {}).length,
  ];
  return { groups, tools };
}
// A look owns tonal adjustments only. Keep image-specific tools and any
// future controls on the destination unless deliberately included here.
const presetKeys = new Set([
  ...groupKeys[0], ...groupKeys[1],
  "textureAmt", "clarity", "haze", "fullBlur", "vignette", "midpoint", "feather",
  "grain", "grainSize", "roughness", "glow", "glowRange", "spread",
  "glowStyle", "sharp", "noise",
]);
function splitPreset(a) {
  const settings: Record<string, any> = {};
  const local: Record<string, any> = {};
  for (const [key, value] of Object.entries(a))
    (presetKeys.has(key) ? settings : local)[key] = value;
  return { settings, local };
}
function readPreset() {
  try {
    return JSON.parse(sessionStorage.getItem("studioPreset") || "null");
  } catch {
    return null;
  }
}
// Keep the filmstrip independent of slider/brush updates, but always open
// photos with the latest editor state.
type FilmPhoto = { id: string; name: string; src: string };
const Filmstrip = React.memo(function Filmstrip({ photos, current, openRef }: {
  photos: FilmPhoto[];
  current: string;
  openRef: React.RefObject<(photo: FilmPhoto) => void>;
}) {
  const active = useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <div>
      {photos.map((p) => (
        <button key={p.id} className={p.id === current ? "active" : ""}
          ref={p.id === current ? active : null}
          onClick={() => openRef.current(p)}>
          <img loading="lazy" alt={p.name} src={p.src} />
        </button>
      ))}
    </div>
  );
});

const compactEditor=matchMedia("(max-width:760px)");
const resumeKey="studio.photo.resume.v1";
function rememberPhoto(id?:string){
  try{
    if(id){if(localStorage.getItem(resumeKey)!==id)localStorage.setItem(resumeKey,id)}
    else localStorage.removeItem(resumeKey);
  }catch{/* Storage may be disabled. */}
}
function App() {
  const [monitor,setMonitor]=state(false);
  const [clip,setClip]=state<{photo:any;file:File;switching?:boolean | {cover:HTMLImageElement;tab:number}}|null>(null);
  async function saveClipGrade(id:string,grade:import("./videoGrade").Grade,v:HTMLVideoElement|File,signal?:AbortSignal,referencePatch={}){
          const {cube,...videoGrade}=grade;
          const cover=gradeEdited(grade)?await gradedPoster(grade,v).catch(()=>null):null;
          const previewThumb=await cover?.blob.arrayBuffer();
          const patch={...referencePatch,videoGrade,videoRecovery:undefined,previewThumb,aspect:cover?.aspect,edited:gradeEdited(videoGrade),editBytes:new Blob([JSON.stringify(videoGrade)]).size}
          signal?.throwIfAborted();
          if(!await updatePhoto(id,patch))throw Error()
          const src=cover && URL.createObjectURL(cover.blob);
          const previous=photos.find(p=>p.id===id)?.src;
          if(previous)setTimeout(()=>URL.revokeObjectURL(previous),1500);
          P(old=>old.map(p=>p.id===id?{...p,...patch,src:src||URL.createObjectURL(asImage(p.thumb))}:p))
        }
  async function openVideo(photo,source?:File){
    try {
      B("กำลังเปิดวิดีโอ");
      if(!matchesTab(photo,mediaTab))setMediaTab("all");
      setClip({photo,file:source??await storedFile(photo.id)});
    }catch{notify("เปิดไฟล์วิดีโอไม่ได้")}finally{B("")}
  }
  const [singlePanel,setSinglePanel]=state(compactEditor.matches);
  effect(()=>{
    const update=()=>setSinglePanel(compactEditor.matches);
    compactEditor.addEventListener("change",update);
    return ()=>compactEditor.removeEventListener("change",update);
  },[]);
  const [sliding, setSliding] = state(false);
  const cadence=useRef({last:0,slow:0,fast:0,limit:960});
  const { a, past, future } = useEdit();
  const [expanded,setExpanded]=state<{source:File;image:ImageBitmap}|null>(null);
  const waitingExpansion=!!a.expansion && expanded?.source!==a.expansion;
  const proxy=a.expansion && !waitingExpansion ? expanded.image : originalProxy;
  effect(()=>()=>expanded?.image.close(),[expanded]);
  effect(()=>{
    if(!a.expansion){setExpanded(null);return}
    if(!waitingExpansion)return;
    const controller=new AbortController();
    previews.decode(a.expansion,controller.signal).then(({proxy:image})=>{
      if(controller.signal.aborted)image.close();
      else setExpanded({source:a.expansion,image});
    }).catch(()=>{if(!controller.signal.aborted)notify("เปิดภาพขยายไม่ได้")});
    return ()=>controller.abort();
  },[a.expansion,waitingExpansion]);
  const [historyMenu, showHistory] = state<"" | "actions" | "versions">("");
  const [quickFlash,setQuickFlash]=state<{id:string;name:string;edit:ReturnType<typeof useEdit.getState>} | null>(null);
  const flashStatus=useRef<HTMLDialogElement>(null);
  function confirmFlash(replacing:boolean){
    return ask({
      title:replacing ? "สร้างแฟลชใหม่?" : "สร้างแฟลช AI?",
      message:"หากขยายภาพภายหลัง แฟลชจะหายและต้องสร้างใหม่เอง แนะนำให้ขยายภาพก่อนสร้างแฟลช OpenAI อาจคิดค่าบริการทุกครั้งที่สร้าง"+(replacing ? " เมื่อสร้างสำเร็จ แฟลชใหม่จะแทนที่แฟลชเดิม" : ""),
      action:replacing ? "สร้างใหม่" : "สร้างแฟลช"
    });
  }
  async function startFlash(){
    if(quickFlash){flashStatus.current?.showModal();return}
    if(loaded!==pic.id || !proxy)return;
    if(!await confirmFlash(!!a.aiFlash))return;
    if(useEdit.getState().a.aiFlash!==a.aiFlash)return;
    pendingSave.current?.();
    setQuickFlash({id:pic.id,name:pic.name,edit:useEdit.getState()});
  }
  const [more, setMore] = state(false),
    [copied, setCopied] = state(readPreset);
  const [lost, setLost] = state(false),
    [slow, setSlow] = state(false);
  const suspended = useRef(false);
  const [library, setLibrary] = state(true),
    [photos, P] = state<any[]>([]),
    [pic, S] = state<any>({ id: "", name: "", width: 1, height: 1 }),
    [busy, B] = state(""),
    [msg, M] = state(""),
    [modal, D] = state(""),
    [tool, T] = state(-1),
    [tab, G] = state(0),
    [opens, O] = state([0, 1]),
    [sub, U] = state(""),
    [zone, Z] = state(0),
    [mix, H] = state(0),
    [channel, C] = state(0),
    [before, V] = state(false),
    [zoom, setZoom] = state(1),
    [offset, setOffset] = state([0, 0]),
    [storedPresets, R] = state<any[]>([]),
    [luts, L] = state<any[]>([]),
    [maskIndex, I] = state(0),
    [overlay, setOverlay] = state(false),
    [movingMask, setMovingMask] = state(null),
    [brush, K] = state<any>({
      kind: "brush",
      radius: 12,
      soft: 70,
      flow: 100,
      erase: false,
    }),
    [version, reload] = state(0);
  const canvas = useRef<HTMLCanvasElement>(null),
    hist = useRef(null),
    input = useRef<HTMLInputElement>(null),
    pendingSave = useRef<null | (() => void)>(null);
  effect(()=>{
    if(!monitor||library)return;
    const mark=(event:Event)=>{
      const target=event.target as Element;
      const range=target.closest?.(".rangeTrack")?.querySelector("input") ?? target.closest?.('input[type="range"]');
      const meter=document.getElementById("photoMeter");
      if(meter)meter.dataset.effect=range?.getAttribute("aria-label")||"";
    };
    document.addEventListener("pointerdown",mark,true);
    document.addEventListener("keydown",mark,true);
    return ()=>{
      document.removeEventListener("pointerdown",mark,true);
      document.removeEventListener("keydown",mark,true);
    };
  },[monitor,library]);
  const [mediaTab,setMediaTab]=state("all");
  const [sortMode, sort] = state("newest");
  effect(() => {
    if (maskIndex >= a.masks.length && maskIndex) I(0);
  }, [a.masks, maskIndex]);
  const [sizingBrush, setSizingBrush] = state(false);
  const [source, setSource] = state<number[] | null>(null),
    [retouchSize, setRetouchSize] = state(8);

  const [spotIndex, selectSpot] = state(-1);
  const selectedSpot = tool === 5 ? a.spots?.[spotIndex] : null;
  const lastPath = useRef<any>(null);
  const recent = tool===5 && lastPath.current ? a.spots?.findIndex(s=>s.path===lastPath.current) ?? -1 : -1;
  const targetIndex = selectedSpot ? spotIndex : recent;
  const targetSpot = tool===5 ? a.spots?.[targetIndex] : null;
  const radius = targetSpot?.radius ?? retouchSize * 0.4;
  const brushSize = Math.round(radius / 0.4);
  function resizeRetouch(size, group) {
    if (!selectedSpot) setRetouchSize(size);
    if (!targetSpot) return;
    const spots = useEdit.getState().a.spots.slice();
    spots[targetIndex] = {...spots[targetIndex],radius:size * 0.4};
    change({spots}, group);
  }
  function openRetouch(next) {
    setMaskFolded(false);
    lastPath.current = null;
    selectSpot(-1);
    setSource(null);
    modeSet(next);
  }
  const [compare, split] = state(false),
    [shape, setShape] = state(false),
    locked = a.cropSource !== "free",
    [cursor, move] = state([0.5, 0.5]),
    [maskPart, setMaskPart] = state("ผิว"),
    [skinDraft, setSkinDraft] = state<any[] | null>(null),
    [skinOverlay, setSkinOverlay] = state(true),
    [subtractArea, setSubtractArea] = state(false),
    [mode, modeSet] = state("heal");
  const [draft, previewSpot] = state<any>(null);
  const [spotLens, showSpotLens] = state<number[] | null>(null);
  const [pinching, setPinching] = state(false);
  const stroke = useRef<any>(null),
    cropStart = useRef<any>(null);

  effect(() => {
    if (!busy) return;
    const timeout = setTimeout(() => setSlow(true), 12000);
    return () => {
      clearTimeout(timeout);
      setSlow(false);
    };
  }, [busy]);

  const [expanding,setExpanding]=state(false);
  const cropping = tool === 2 && !shape && !compare && !before;
  // Reuse the source texture unless corrections need the oriented pixels.
  const orientInStage = cropping && !expanding && !(a.distortion || a.tiltV || a.tiltH ||
    a.projection || a.stretch || a.scaleDelta || a.shiftX || a.shiftY);
  const { ask, dialog } = useEditorDialog();
  const [maskMenu, setMaskMenu] = state(false);
  // Older saved recipes may contain blur, geometry or surface parameters.
  const saved = React.useMemo(() => storedPresets.map(p => ({
    ...p, settings: splitPreset(p.settings).settings,
  })), [storedPresets]);
  const [album, setAlbum] = state("categories");
  const presetStart = useRef<any>(null);
  const [finding, find] = state(false);
  const task = useRef<AbortController | null>(null);
  const [copying, copyDialog] = state(false);
  const [clean, hide] = state(false);
  const [verticalCompare,setAxis]=state(false),[cinema,full]=state(false);
  const toolkit=useToolOrder("photo",[1,2,0,6,3,5],tools.map(t=>String(t[0])));
  const tap = useRef<any>(null);
  const pendingTap = useRef<{ timer: number; x: number; y: number } | null>(
    null,
  );
  function cancelTap() {
    if (pendingTap.current) clearTimeout(pendingTap.current.timer);
    pendingTap.current = null;
  }
  effect(() => cancelTap, [tool, sub, pic.id, library]);
  function faceChoices(faces, index, select, compact=false) {
    if(compact) return <div className="portraitSwitcher">{faces.map((_,i)=>
      <button key={i} aria-pressed={index===i} onClick={()=>select(i)}>คนที่ {i+1}</button>
    )}</div>;
    return (
      <div className="faceChoices">
        {faces.map(({ facePoints: p }, i) => {
          const size =
            Math.hypot(
              (p[0][0] - p[6][0]) * proxy.width,
              (p[0][1] - p[6][1]) * proxy.height,
            ) * 1.4;
          return (
            <button
              key={i}
              type="button"
              aria-label={"คนที่ " + (i + 1)}
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              <canvas
                width={96}
                height={96}
                ref={(el) => {
                  if (!el || !proxy || faceThumbnails.get(el) === p) return;
                  faceThumbnails.set(el, p);
                  const ctx = el.getContext("2d");
                  ctx.clearRect(0, 0, 96, 96);
                  ctx.drawImage(
                    proxy,
                    ((p[0][0] + p[6][0]) * proxy.width) / 2 - size / 2,
                    ((p[0][1] + p[6][1]) * proxy.height) / 2 - size / 2,
                    size,
                    size,
                    0,
                    0,
                    96,
                    96,
                  );
                }}
              />
              คนที่ {i + 1}
            </button>
          );
        })}
      </div>
    );
  }
  const [picker, setPicker] = state<any>(null);
  const detected = useRef<any>(null);
  effect(() => {
    setPicker(null);
  }, [tool, pic.id]);
  function featureData(label, face) {
    return label === "เลือกริมฝีปาก"
      ? lipMask(proxy, face.mouth)
      : (face.headMask ?? { contours: [face.outline] });
  }
  function createFeature(label, face) {
    const lips = label === "เลือกริมฝีปาก";
    const masks = useEdit.getState().a.masks;
    I(masks.length);
    change({
      masks: [
        ...masks,
        {
          name: label,
          ai: featureData(label, face),
          opacity: 100,
          strokes: [],
        },
      ],
    });
    K({
      ...brush,
      kind: "brush",
      erase: false,
      radius: lips ? 1 : 4,
      flow: 100,
      soft: 30,
    });
    showPanel();
    V(false);
  }
  async function scan(label = "", force=false) {
    const id = loaded;
    if (!proxy || finding) return;
    const controller = (task.current = new AbortController());
    const { signal } = controller;
    find(true);
    try {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const { locate,resetDetection } = await import("./portrait");
      if (loaded !== id || signal.aborted) return;
      if(force){resetDetection(proxy);detected.current=null;}
      if (label) {
        const needSkin = label === "เลือกใบหน้า";
        const faces =
          a.portrait?.faces?.[0]?.outline &&
          (!needSkin || a.portrait.faces[0].headMask)
            ? a.portrait.faces
            : detected.current?.image === proxy &&
                (!needSkin || detected.current.faces[0]?.headMask)
              ? detected.current.faces
              : (await locate(proxy, signal, true, needSkin)).faces;
        if (signal.aborted || loaded !== id) return;
        detected.current = { image: proxy, faces };
        const visible = visibleFaceIndices(faces, a, proxy).map(i => faces[i]);
        if (!visible.length) return notify("ไม่พบใบหน้าในรูปนี้");
        if (visible.length === 1) createFeature(label, visible[0]);
        else setPicker({ label, faces: visible });
        return;
      }
      const portrait = await locate(proxy, signal);
      signal.throwIfAborted();
      // Keep contour-only editing available if the optional segmentation model is unavailable.
      let hairMask = a.hairMask;
      if (portrait.faces.length && !hairMask?.skin) {
        const { segmentHair } = await import("./portrait");
        hairMask = await segmentHair(proxy).catch(() => hairMask);
      }
      if (loaded === id && !signal.aborted)
        useEdit.setState(({ a }) => {
          const previous = a.portrait;
          if (previous?.faces?.length) {
            // A repeat scan of this same source may change detection order.
            // Keep existing slots even if the model misses a face this time.
            const remaining = new Set(portrait.faces);
            const faces = previous.faces.map(old => {
              const [x,y] = old.facePoints[7];
              const [left,right] = old.facePoints.slice(4,6);
              let distance = Math.hypot((left[0]-right[0])*proxy.width,
                (left[1]-right[1])*proxy.height)*0.5;
              let match;
              for (const face of remaining) {
                const [u,v] = face.facePoints[7];
                const d = Math.hypot((u-x)*proxy.width,(v-y)*proxy.height);
                if (d < distance) { match = face; distance = d; }
              }
              if (match) remaining.delete(match);
              return match ?? old;
            });
            faces.push(...remaining);
            return { a: { ...a, portrait: withBeautyFace({ ...portrait, faces }, previous.index), hairMask } };
          }
          return { a: { ...a, portrait, hairMask } };
        });
    } catch (e) {
      if (!signal.aborted) notify("ตรวจจับไม่ได้ " + e.message);
    } finally {
      if (task.current === controller) find(false);
    }
  }
  effect(() => {
    if (tool === 6 && loaded === pic.id && !finding &&
        (!a.portrait?.faces || !a.portrait.irises)) scan();
  }, [tool, pic.id, !!a.portrait]);
  const visibleFaces = React.useMemo(
    () => tool === 6 && loaded === pic.id ? visibleFaceIndices(a.portrait?.faces, a, proxy) : [],
    [tool, pic.id, a.portrait?.faces, a.crop, a.ratio, a.x, a.y, a.rotation, a.angle, a.mirror],
  );
  effect(() => {
    if (tool !== 6 || loaded !== pic.id || finding) return;
    const portrait = a.portrait;
    if (!portrait?.faces || !portrait.irises) return;
    if (!portrait.faces.length || visibleFaces.includes(portrait.index)) return;
    const index = visibleFaces[0] ?? -1;
    if (index === portrait.index) return;
    useEdit.setState({ a: { ...a, ...switchFace(a,index,beautyFields,beautyKeys), portrait: withBeautyFace(portrait, index) } });
  }, [tool, pic.id, visibleFaces, a.portrait, finding]);
  // Each Beauty visit owns one focus request and its own preview position.
  const beautyVisit = useRef<{
    id: string;
    pending: boolean;
    zoom: number;
    offset: number[];
  } | null>(null);
  effect(() => {
    const visit = beautyVisit.current;
    if (tool !== 6 || !visit?.pending || visit.id !== pic.id ||
        finding || !proxy || loaded !== pic.id) return;
    const face = a.portrait;
    if (!face?.facePoints?.length || !visibleFaces.includes(face.index)) return;
    visit.pending = false;
    focusBeautyFace(face);
  }, [tool, pic.id, finding, visibleFaces, a.portrait?.index]);

  function focusBeautyFace(face) {
    const { matrix, w, h } = bounds(a, proxy);
    const points = face.outline?.length ? face.outline : face.facePoints;
    const corners = points.map(([x, y]) =>
      matrix.transformPoint({ x: x * proxy.width, y: y * proxy.height }),
    );
    const xs = corners.map(p => p.x / w);
    const ys = corners.map(p => p.y / h);
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    if (right <= 0 || left >= 1 || bottom <= 0 || top >= 1) return;
    const span = Math.max(right - left, bottom - top);
    if (!(span > 0)) return;
    const scale = Math.max(1, Math.min(maxZoom, 0.58 / span));
    const center = (mid: number) =>
      Math.max(-1, Math.min(1, ((1 - 2 * mid) * scale) / (scale - 1)));
    Q(scale);
    if (scale > 1)
      setOffset([center((left + right) / 2), center((top + bottom) / 2)]);
  }
  const maskOptionsRef = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!maskMenu) return;
    const menu = maskOptionsRef.current;
    const tile = document.querySelector<HTMLElement>(".maskRail .marked");
    if (!menu || !tile) return;
    const remove = menu.querySelector<HTMLElement>("button:last-child");
    const header = document.querySelector<HTMLElement>(".editorHead");
    const position = () => {
      const rect = tile.getBoundingClientRect();
      const floor = Math.max(8, (header?.getBoundingClientRect().bottom ?? 0) + 8);
      const maxHeight = `calc(100% - ${floor + 8}px - env(safe-area-inset-bottom))`;
      if(menu.style.maxHeight!==maxHeight)menu.style.maxHeight=maxHeight;
      const top = rect.top + rect.height/2 - remove.offsetTop - remove.offsetHeight/2;
      menu.style.top = `clamp(${floor}px, ${top}px, calc(100% - ${menu.offsetHeight + 8}px - env(safe-area-inset-bottom)))`;
      menu.style.right = Math.max(8, window.innerWidth - rect.left + 8) + "px";
    };
    position();
    window.addEventListener("resize", position);
    const rail = tile.parentElement;
    rail.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("resize", position);
      rail.removeEventListener("scroll", position);
    };
  }, [maskMenu, maskIndex, tool]);
  const m = a.masks[maskIndex],
    lut = luts.find((l) => l.name === a.lut);
  const [maskFolded,setMaskFolded] = state(false);
  const [panel, panelSet] = state(""),
    maskStart = useRef<any>(null);
  const [maskColor, setMaskColor] = state(false);
  const colorTarget = maskColor && m ? m : a;
  const applyColor = maskColor ? updateMask : change;
  function openMaskColor(wheel: boolean) {
    setMaskColor(true);
    showMaskOverlay(false);
    if (wheel) {
      gradeStart.current = useEdit.getState();
      wheelTouch.current = lastWheelTap.current = null;
      Z(0);
      T(4);
    } else {
      T(0);
      openMixer();
    }
  }
  function returnMaskColor() {
    setMaskColor(false);
    T(3);
    showPanel("สี");
    showMaskOverlay(false);
  }
  const [choosing, setChoosing] = state(true);
  const marks = indicators(a);
  const [fx, setFx] = state(0);
  const [collapsed, collapse] = state(false);
  const resumePanel = useRef(false);
  const [batch, setBatch] = state<any[]>([]);
  const [secondary, setSecondary] = state(false);
  const editingSheet = secondary && !tool && !sub && !collapsed;
  const blurPanel = !tool && !sub && !collapsed && (tab === 6 || tab === 7);
  const lensActive = blurPanel && tab === 6;
  const [focus, setFocus] = state<boolean | null>(null);
  const [focusEditing,setFocusEditing]=state(false);
  const [focusErase,setFocusErase]=state(false);
  const [focusRadius,setFocusRadius]=state(6);
  const [focusOverlay,setFocusOverlay]=state(true);
  const focusActive = !!(lensActive && focus);
  const paintingFocus=!!(focusActive && focusEditing && a.lensDepth);
  effect(()=>{if(!focus)setFocusEditing(false)},[focus]);
  const focusBrush=React.useMemo(()=>({
    kind:"brush",radius:focusRadius,soft:25,flow:100,erase:focusErase,screenSize:true,
  }),[focusRadius,focusErase]);
  const [requested, requestBlur] = state<{blur:number,lensShape:number} | null>(null);
  effect(() => {
    setFocus(null);
    requestBlur(null);
  }, [lensActive, pic.id]);
  effect(() => {
    if (!a.lensDepth) setFocus(null);
  }, [a.lensDepth]);
  const hasSelectedMask = !!m && !choosing;
  const maskShape = m?.strokes.find(
    (s) => s.kind === "linear" || s.kind === "radial",
  );
  const maskSheet = tool === 3 && !!panel && hasSelectedMask;
  const [surfaceDraft, previewSurface] = state<ReturnType<
    typeof surfaceSettings
  > | null>(null);
  const [surfaceControl, setSurfaceControl] = state("");
  const [surfaceBrush, setSurfaceBrush] = state({
    kind: "brush",
    radius: 10,
    soft: 65,
    flow: 100,
    erase: false,
  });
  const dragSurface = useRef<any>(null);
  const [movingSurface, setMovingSurface] = state(false);
  function endSurfaceGesture() {
    dragSurface.current = null;
    setMovingSurface(false);
  }
  const pickingSurface =
    tool === 0 && !sub && !collapsed && tab === 5;
  const editingSurface = pickingSurface && !!surfaceControl;
  const paintingSurface = editingSurface && surfaceControl === "mask";
  const surfaceValues = surfaceDraft ?? surfaceSettings(a);
  const transformingSurface =
    pickingSurface && !!surfaceValues.surfaceId && !paintingSurface;
  const dirtySurface = pickingSurface && !!surfaceDraft;
  function patchSurface(p) {
    previewSurface((prev) => ({ ...(prev ?? surfaceSettings(a)), ...p }));
  }
  function closeSurface() {
    setSurfaceControl("");
    endSurfaceGesture();
  }
  effect(() => {
    previewSurface(null);
    closeSurface();
  }, [pickingSurface, pic.id]);
  function applySurface() {
    if (dirtySurface) change(surfaceDraft);
    closeSurface();
    previewSurface(null);
  }
  effect(() => {
    endSurfaceGesture();
  }, [
    transformingSurface,
    surfaceValues.surfaceId,
    compare,
    before,
    editingSurface,
  ]);
  function surfaceDrag(e, start) {
    if (compare || before) return;
    if (start) {
      if (e.button !== 0) return;
      const gesture = (dragSurface.current ??= {
        points: new Map(),
        box: e.currentTarget.getBoundingClientRect(),
        values: surfaceValues,
      });
      if (gesture.points.size >= 2) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.points.set(e.pointerId, [e.clientX, e.clientY]);
      setMovingSurface(true);
      return;
    }
    const d = dragSurface.current;
    if (!d?.points.has(e.pointerId)) return;
    const { width, height, left, top } = d.box;
    function pose() {
      const [[x, y], [u, v] = [x, y]] = Array.from(
        d.points.values(),
      ) as number[][];
      return {
        x: (x + u - width) / 2 - left,
        y: (y + v - height) / 2 - top,
        distance: Math.hypot(u - x, v - y),
        angle: Math.atan2(v - y, u - x),
      };
    }
    const from = pose();
    d.points.set(e.pointerId, [e.clientX, e.clientY]);
    const to = pose(),
      t = d.values;
    // Keep the texture point under the gesture midpoint fixed in screen space.
    const pair = Math.min(from.distance, to.distance) > 4;
    const angle = pair ? to.angle - from.angle : 0;
    const scale = pair
      ? Math.min(
          300,
          Math.max(25, (t.surfaceScale * to.distance) / from.distance),
        )
      : t.surfaceScale;
    const x = (t.surfaceX * width) / 100 - from.x,
      y = (t.surfaceY * height) / 100 - from.y;
    const c = (Math.cos(angle) * scale) / t.surfaceScale,
      s = (Math.sin(angle) * scale) / t.surfaceScale;
    const shift = (v) => Math.min(100, Math.max(-100, v));
    const delta = {
      surfaceScale: scale,
      surfaceRotation: (t.surfaceRotation + angle) % (2 * Math.PI),
      surfaceX: shift(((to.x + c * x - s * y) * 100) / width),
      surfaceY: shift(((to.y + s * x + c * y) * 100) / height),
    };
    d.values = { ...t, ...delta };
    patchSurface(delta);
  }
  function closeAdjustmentPanel() {
    if (pickingSurface) applySurface();
    setSecondary(false);
    collapse(true);
  }
  function finishSecondary() {
    const sheet = document.querySelector<HTMLElement>("main[data-editing] > aside");
    if (sheet?.offsetHeight && matchMedia("(max-width:760px)").matches)
      pullPreviewLayer(sheet,false,closeAdjustmentPanel).finish(true,true);
    else closeAdjustmentPanel();
  }
  const sheetHeight = useRef(0);
  const sheetMotion = useRef<Animation | null>(null);
  React.useLayoutEffect(() => {
    const sheet = document.querySelector<HTMLElement>(
      "main[data-editing] > aside",
    );
    const previous =
      sheetMotion.current?.playState === "running"
        ? sheet?.getBoundingClientRect().height
        : sheetHeight.current;
    sheetMotion.current?.cancel();
    const height = (sheetHeight.current = sheet?.offsetHeight || 0);
    if (
      !sheet ||
      !previous ||
      !height ||
      !editingSheet ||
      !matchMedia(
        "(max-width:760px) and (prefers-reduced-motion:no-preference)",
      ).matches
    )
      return;
    sheet.scrollTop = 0;
    if (Math.abs(height - previous) > 1)
      sheetMotion.current = sheet.animate(
        [previous, height].map((h) => ({
          height: h + "px",
          maxHeight: h + "px",
        })),
        { duration: 260, easing: "cubic-bezier(.22,.7,.25,1)" },
      );
  }, [editingSheet, tab, fx, sub, tool, clean]);
  const [highlight, setHighlight] = state<number | null>(null);
  effect(() => {
    if (highlight === null) return;
    const clear = () => setHighlight(null);
    const timeout = setTimeout(clear, 1050);
    window.addEventListener("pointerdown", clear, true);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pointerdown", clear, true);
    };
  }, [highlight]);
  const slide = useRef<ReturnType<typeof slidePhoto>>(undefined);
  // Keep the same image coordinates under the user's fingers even when
  // the toolbar changes the available height while switching tools.
  const pinnedCenter = useRef<number | null>(null);
  const keepView = zoom > 1 && !clean && !sub && [-1, 0, 3, 6].includes(tool);
  React.useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !keepView || !matchMedia("(max-width:760px)").matches) return;
    const viewport = el.parentElement!;
    function pin() {
      pinnedCenter.current =
        viewport.getBoundingClientRect().top + viewport.clientHeight / 2;
      el.style.setProperty("--zoom-height", viewport.clientHeight + "px");
      el.style.setProperty("--zoom-center", viewport.clientHeight / 2 + "px");
    }
    pin();
    window.addEventListener("resize", pin);
    return () => {
      pinnedCenter.current = null;
      window.removeEventListener("resize", pin);
      el.style.removeProperty("--zoom-height");
      el.style.removeProperty("--zoom-center");
    };
  }, [keepView, pic.id]);
  const lastBox = useRef<DOMRect | null>(null);
  React.useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    if (pinnedCenter.current !== null) {
      el.style.setProperty(
        "--zoom-center",
        pinnedCenter.current -
          el.parentElement!.getBoundingClientRect().top +
          "px",
      );
    }
    const previous = lastBox.current;
    const next = el.getBoundingClientRect();
    lastBox.current = next;
    if (
      tool === 3 ||
      keepView ||
      slide.current ||
      !previous?.width ||
      !next.width ||
      cropping ||
      !matchMedia(
        "(max-width:760px) and (prefers-reduced-motion:no-preference)",
      ).matches
    )
      return;
    const dy = previous.y + previous.height / 2 - next.y - next.height / 2;
    if (Math.abs(dy) < 1 || Math.abs(dy) > innerHeight * 0.6) return;
    const animation = el.animate(
      [
        {
          translate: "0 " + dy + "px",
          scale: String(previous.width / next.width),
        },
        { translate: "0 0", scale: "1" },
      ],
      { duration: 240, easing: "cubic-bezier(.22,.8,.22,1)" },
    );
    return () => animation.cancel();
  }, [
    clean,
    tab,
    fx,
    editingSheet,
    maskSheet,
    panel,
    collapsed,
    tool,
    sub,
    version,
  ]);

  React.useLayoutEffect(() => watchPopups(document.querySelector("main")!), []);
  function closeMaskPanel() {
    if (panel === "brush") showMaskOverlay(false);
    dismissSheet(".maskMode .panelSlot", () => showPanel("", false));
  }
  const [beautyIndex,setBeautyIndex] = state(-1);
  const beautyGroup = beautyGroups[beautyIndex];
  const beautyName = beautyGroup?.[0];
  const beautyPart = beautyName === "ผม" ? "ผม" : beautyName === "ริมฝีปาก" ? "ปาก" : "ผิว";
  const skinIndex = a.portrait?.index ?? 0;
  const editIndex = (part) =>
    part === "ผม" ? "hair" + skinIndex : part === "ปาก" ? "lip" + skinIndex : skinIndex;
  function closeBeautyGroup() {
    const sheet = document.querySelector<HTMLElement>("main[data-beauty] > aside");
    if (!sheet || !matchMedia("(max-width:760px)").matches) return setBeautyIndex(-1);
    if (!sheet.dataset.closing)
      pullPreviewLayer(sheet,false,()=>setBeautyIndex(-1)).finish(true,true);
  }
  function beautyHeader() {
    const fields = beautyGroup?.[2].map(([key])=>key) ?? beautyKeys;
    const warp = !beautyGroup;
    const changed = beautyGroup
      ? fields.some(key=>!!a[key])
      : marks.tools[6] || Object.values(a.skinEdits ?? {}).some((v:any)=>v?.length);
    return <div className="title brushHeader">
      <span>ปรับแต่ง</span><div className="spacer"/>
      {(!beautyGroup || beautyPart !== "ผิว" || beautyName==="เรียบเนียน" || beautyName==="โทน" || beautyName==="แสงใบหน้า") &&
        <button className="editFocusMask" aria-label={"มาสก์"+beautyPart}
          disabled={beautyPart==="ผม" ? !a.hairMask || a.portrait?.index===-1 : !a.portrait?.facePoints?.length}
          onClick={()=>{
            setMaskPart(beautyPart);
            setSkinOverlay(true);
            setSubtractArea(false);
            setSkinDraft(a.skinEdits?.[editIndex(beautyPart)] ?? (beautyPart==="ผม" ? a.skinEdits?.hair : null) ?? []);
          }}><MaskEditIcon/></button>}
      {!!changed && <ResetButton name={beautyName ?? "บิวตี้"} reset={()=>change({
        ...(warp && {warps:[]}),
        ...(!beautyGroup && {skinEdits:undefined,otherFaces:undefined}),
        ...Object.fromEntries(beautyFields.filter(k=>fields.includes(k.replace(/Color$/, "Amount")))
          .map(k=>[k,beautyKeys.includes(k)?0:undefined])),
      })}/>}
      <button className="outline finishSecondary" onClick={()=>beautyGroup ? closeBeautyGroup() : select(-1)}>เสร็จสิ้น</button>
    </div>;
  }
  const defaultRadius = maskPart === "ปาก" ? 1 : maskPart === "ผม" ? 5 : 8;
  const [beautySizes, setBeautySizes] = state<Record<string, number>>({});
  const skinBrush = React.useMemo(
    () => ({
      kind: "brush",
      radius: beautySizes[maskPart] ?? defaultRadius,
      soft: 20,
      flow: 100,
      erase: subtractArea,
      screenSize: true,
    }),
    [maskPart, subtractArea, beautySizes, defaultRadius],
  );
  const paintingSkin =
    tool === 6 &&
    skinDraft !== null &&
    (maskPart === "ผม" ? !!a.hairMask : !!a.portrait?.facePoints?.length);
  effect(() => setSkinDraft(null), [pic.id, tool, skinIndex]);
  const flashTimer = useRef<number>(0);
  function showMaskOverlay(visible: boolean, temporary = false) {
    clearTimeout(flashTimer.current);
    setOverlay(visible);
    if (visible && temporary)
      flashTimer.current = window.setTimeout(() => setOverlay(false), 700);
  }
  effect(() => () => clearTimeout(flashTimer.current), []);
  const [warpMode,setWarpMode]=state("");
  const [warpSize,setWarpSize]=state(12);
  const [warpPower,setWarpPower]=state(50);
  const warping=tool===6 && !!warpMode;
  effect(()=>setWarpMode(""),[tool,pic.id]);
  const warpBrush=React.useMemo(()=>({
    kind:"brush",warp:warpMode,radius:warpSize,power:warpPower,screenSize:true
  }),[warpMode,warpSize,warpPower]);
  const masking = tool === 3 && !before && !compare;
  effect(()=>setMaskFolded(false),[paintingFocus,paintingSkin,paintingSurface,tool,pic.id]);
  const editingMask = tool === 3 && panel === "brush" && hasSelectedMask && !m.hidden;
  const liveBrush=useRef<((stroke:any)=>void)|null>(null);
  const followBrush=useRef<((point:number[])=>void)|null>(null);
  const { handlers, pending } = useMaskInput({
    liveBrush,
    canvas,
    enabled:
      (tool === 3 && !compare) || ((warping || paintingFocus || paintingSurface || paintingSkin) && !before && !compare),
    onOriginal: tool === 3 && !editingMask ? V : undefined,
    layer: warping || paintingFocus || paintingSurface || paintingSkin ? a : m,
    // Gradients are created only by the new-layer picker and edited via handles.
    brush: warping ? warpBrush : paintingFocus ? focusBrush : paintingSurface
      ? surfaceBrush
      : paintingSkin
        ? skinBrush
        : editingMask
          ? brush
          : null,
    frame: geometryOf(a),
    zoom,
    offset,
    commitView:(z,o)=>{
      if(beautyVisit.current)beautyVisit.current.pending=false;
      setZoom(z);
      setOffset(o);
    },
    commit: (t) => {
      if(warping){
        if(t.warp!=="move" || t.points.length>1)change({warps:[...(a.warps??[]),t]});
      }else if (paintingFocus) editLens({focusStrokes:[...(a.focusStrokes??[]),t]});
      else if (paintingSurface)
        patchSurface({ surfaceStrokes: [...(surfaceValues.surfaceStrokes || []), t] });
      else if (paintingSkin) setSkinDraft([...skinDraft, t]);
      else updateMask({ strokes: [...m.strokes, t] });
    },
  });
  function showPanel(name = "", previewLayer = true) {
    if (name !== "brush") setMaskFolded(false);
    setPicker(null);
    panelSet(name);
    setChoosing(name === "new");
    if (name === "brush") showMaskOverlay(true);
    else if (!name) showMaskOverlay(previewLayer);
    else if (editingMask) showMaskOverlay(false);
  }
  const notify = (t) => {
    M(t);
    clearTimeout(timer);
    timer = setTimeout(() => M(""), 3600);
  };
  function Q(n: number) {
    setZoom(n);
    if (n === 1) setOffset([0, 0]);
  }
  function cyclePreviewZoom() {
    Q(zoom < 2 ? 2 : zoom < 4 ? 4 : 1);
  }
  function fit() {
    if (beautyVisit.current) beautyVisit.current.pending = false;
    Q(1);
  }
  const prefetch = useRef<AbortController | null>(null);
  // Serialize writes per photo so slow compression cannot overwrite a newer edit.
  const saving=useRef(new Map<string,Promise<void>>());
  function persistEdit(record, autosave=false){
    const queue=saving.current;
    const pending=(queue.get(record.id)??Promise.resolve()).catch(()=>{}).then(()=>{
      if(autosave && queue.get(record.id)!==pending)return;
      return writeEdit(record);
    })
      .finally(()=>{if(queue.get(record.id)===pending)queue.delete(record.id)});
    queue.set(record.id,pending);
    return pending;
  }
  async function loadEdit(id:string,currentOnly=false){
    await saving.current.get(id);
    const row=await db.edits.get(id);
    if(!row)return;
    if(currentOnly)return readEdit({...row,past:[],future:[]});
    const limited=limitHistory(row);
    const record=await readEdit(limited);
    if(limited!==row)record.trimmed=true;
    return record;
  }
  async function writeEdit(record){
    const packed=await packEdit(record);
    const size=editSize(packed);
    const stored=size.history>historyMB*1024**2 || packed.past.length+packed.future.length>historySteps
      ? limitHistory(packed) : packed;
    const edited=indicators(record.a).tools.some(Boolean);
    const editBytes=stored===packed ? size.total : editSize(stored).total;
    await db.transaction("rw",db.photos,db.edits,async()=>{
      const photo=await db.photos.get(record.id);
      if(!photo)return;
      await db.edits.put(stored);
      if(edited!==photo.edited || photo.editBytes!==editBytes || !photo.historyLimited)
        await updatePhoto(record.id,{edited,editBytes,historyLimited:true});
    });
    if(stored.past.length!==record.past.length || stored.future.length!==record.future.length){
      const current=useEdit.getState();
      const active=loaded===record.id && current.a===record.a &&
        current.past===record.past && current.future===record.future;
      record.past=record.past.slice(record.past.length-stored.past.length);
      record.future=record.future.slice(record.future.length-stored.future.length);
      if(active)useEdit.setState({past:record.past,future:record.future});
    }
    P(prev=>{
      const photo=prev.find(p=>p.id===record.id)
      if (!photo || photo.editBytes===editBytes) return prev
      return prev.map(p=>p===photo?{...p,editBytes}:p)
    });
  }
  const lastSave = useRef<any>(null);
  const browseDirection=useRef(1);
  async function open(
    p,
    direction = 0,
    transition = undefined,
    prepared?: { file: File; proxy: ImageBitmap },
  ) {
    if(quickFlash?.id===p.id){
      transition?.cancel();
      flashStatus.current?.showModal();
      return;
    }
    pendingSave.current?.();
    prefetch.current?.abort();
    let unclaimed = prepared?.proxy;
    let pendingFlash: ImageBitmap | undefined;
    let pendingExpansion: ImageBitmap | undefined;
    let id = ++serial;
    B(direction ? "กำลังเปลี่ยนรูป" : "กำลังเปิดรูป");
    D("");
    try {
      const [f,record] = prepared ? [prepared.file,null] :
        await Promise.all([storedFile(p.id),loadEdit(p.id)]);
      if(serial!==id){transition?.cancel();return}
      const {
        width,
        height,
        proxy: next,
      } = prepared
        ? { ...p, proxy: prepared.proxy }
        : previews.take(p.id) ?? await previews.decode(f);
      unclaimed = next;
      let recipe = record?.a || defaults;
      // Keep the outgoing photo (or gallery) visible until the saved color
      // layer is decoded. A swipe cover must never reveal the unlit frame.
      if(recipe.expansion)pendingExpansion=(await previews.decode(recipe.expansion)).proxy;
      if(pendingExpansion && recipe.lensDepth && !recipe.lensDepth.fullFrame && serial===id){
        try{
          const focus=await refocusExpansion(recipe,pendingExpansion,new AbortController().signal);
          recipe={...recipe,...focus};
        }catch{/* Retain the saved settings when local models are unavailable. */}
      }
      const blob = recipe.aiFlash;
      if (blob && recipe.aiAmount && blob.format !== "light-rgba") {
        pendingFlash = await decodeFlash(blob).catch(() => undefined);
      }
      if (transition) await transition.ready;
      if (serial !== id) {
        transition?.cancel();
        return;
      }
      slide.current?.cancel();
      slide.current = transition ?? slidePhoto(canvas.current!, direction);
      releaseMedia(originalProxy);
      detected.current=null;
      cadence.current={last:0,slow:0,fast:0,limit:cadence.current.limit};
      originalProxy = next;
      unclaimed = undefined;
      file = f;
      if(direction)browseDirection.current=direction;
      loaded = p.id;
      setExpanded(pendingExpansion ? {source:recipe.expansion,image:pendingExpansion} : null);
      pendingExpansion=undefined;
      setAiPreview(pendingFlash ? {blob,image:pendingFlash} : null);
      pendingFlash = undefined;
      useEdit.setState({
        a: recipe,
        past: record?.past || [],
        future: record?.future || [],
      });
      lastSave.current = record && (recipe!==record.a || !record.storageVersion || record.trimmed) ? null : { id: loaded, ...useEdit.getState() };
      selectSpot(-1);
      lastPath.current = null;
      setSource(null);
      split(false);
      cropStart.current = null;
      maskStart.current = useEdit.getState();
      showPanel();
      // Horizontal navigation changes the photo, not the preview's menu level.
      const keepControls = direction !== 0 && (tool === -1 || (tool === 0 && !sub));
      if (!keepControls) {
        resumePanel.current = false;
        select(0);
      }

      if(!matchesTab(p,mediaTab))setMediaTab("all");
      setLibrary(false);
      S({ ...p, width, height });
      rememberPhoto(record && (record.past?.length || record.future?.length || indicators(recipe).tools.some(Boolean)) ? p.id : undefined);

      fit();
      I(0);

      V(false);
      reload((v) => v + 1);
      return true;
    } catch (e) {
      transition?.cancel();
      notify(e.message);
    } finally {
      pendingExpansion?.close();
      pendingFlash?.close();
      unclaimed?.close();
      if (id === serial) B("");
    }
  }
  effect(() => {
    (async () => {
      const list = (await db.photos.toArray())
        .map((p) => ({
          ...p,
          src: URL.createObjectURL(asImage(p.previewThumb || p.thumb)),
        }));
      P(current=>{
        const existing=new Set(current.map(p=>p.id))
        return [...current,...list.filter(p=>!existing.has(p.id))]
      });
      R(await db.presets.toArray());
      const available = await db.luts.toArray();
      L(available);
      let resumeId:string|null=null;
      try{resumeId=localStorage.getItem(resumeKey)}catch{}
      if(resumeId && !serial){
        const photo=list.find(p=>p.id===resumeId && !p.video && !p.collage);
        // Consume first to prevent an unreadable file from looping on launch.
        rememberPhoto();
        if(photo && await open(photo))notify("เปิดงานล่าสุดแล้ว");
      }
      // Trim oversized legacy histories without decoding AI images. Re-read
      // inside the transaction so a new edit or deletion always wins.
      void (async()=>{
        for(const photo of list){
          if(photo.historyLimited || !(photo.editBytes>historyMB*1024**2))continue;
          await new Promise(resolve=>setTimeout(resolve,150));
          if(loaded===photo.id || document.hidden)continue;
          try{
            const bytes=await db.transaction("rw",db.photos,db.edits,async()=>{
              const current=await db.photos.get(photo.id);
              if(!current || current.historyLimited)return;
              const row=await db.edits.get(photo.id);
              if(!row)return;
              const limited=limitHistory(row);
              if(limited!==row)await db.edits.put(limited);
              const editBytes=editSize(limited).total;
              await updatePhoto(photo.id,{editBytes,historyLimited:true});
              return editBytes;
            });
            if(bytes!=null)P(prev=>prev.map(p=>p.id===photo.id?{...p,editBytes:bytes}:p));
          }catch{ /* Retry on opening this photo. */ }
        }
      })();
      // Upgrade old imports one at a time, rendering only the small thumbnail.
      for (const p of list) {
        // Older imports have no size metadata. Read one photo at a time,
        // without requiring a database write when storage is already full.
        if(p.originalBytes==null || p.editBytes==null){
          try{
            const originalBytes=p.originalBytes??originalSize(await db.files.get(p.id))
            const record=p.editBytes==null?await db.edits.get(p.id):null
            const editBytes=p.editBytes??(record?editSize(record).total:0)
            P(prev=>prev.map(q=>q.id===p.id?{...q,originalBytes,editBytes:q.editBytes??editBytes}:q))
          }catch{ /* Keep the rest of the library accessible. */ }
        }
        if(p.video && p.edited && !p.previewThumb && p.videoGrade){
          try{
            const g={...p.videoGrade,cube:available.find(l=>l.name===p.videoGrade.lutName)};
            if(g && (!g.lutName || g.cube)){
              const {blob,aspect}=await gradedPoster(g,await storedFile(p.id));
              const patch={previewThumb:await blob.arrayBuffer(),aspect};
              const saved=await db.transaction("rw",db.photos,async()=>{
                const row=await db.photos.get(p.id);
                if(!row || row.previewThumb || JSON.stringify(row.videoGrade)!==JSON.stringify(p.videoGrade))return false;
                return updatePhoto(p.id,patch);
              });
              if(saved){
                const src=URL.createObjectURL(blob);
                P(old=>old.map(q=>q.id===p.id && !q.previewThumb?{...q,...patch,src}:q));
              }
            }
          }catch{ /* Retry legacy covers next launch. */ }
        }
        if (p.captured) continue;
        const captured = await captureTime(
          await storedFile(p.id).catch(() => null),
          p.id,
        );
        const patch: any = { captured };
        const recipe = (await loadEdit(p.id,true))?.a;
        if (recipe && !p.previewThumb && loaded !== p.id) {
          try {
            const { blob, width, height } = await job({
              file: asImage(p.thumb),
              a: recipe,
              lut: available.find((l) => l.name === recipe.lut),
              type: "image/jpeg",
              quality: 0.88,
            });
            if (loaded !== p.id) {
              patch.previewThumb = await blob.arrayBuffer();
              patch.aspect = width / height;
            }
          } catch {
            /* Keep the original thumbnail when GPU rendering is unavailable. */
          }
        }
        if (await updatePhoto(p.id, patch)) {
          if (patch.previewThumb) {
            patch.src = URL.createObjectURL(asImage(patch.previewThumb));
            URL.revokeObjectURL(p.src);
          }
          P((current) =>
            current.map((q) => (q.id === p.id ? { ...q, ...patch } : q)),
          );
        }
      }
    })().catch((e) => notify(e.message));
    let c = canvas.current!;
    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      suspended.current = true;
      setLost(true);
      draw = null;
    });
    const pause = () => {
      pendingSave.current?.();
      prefetch.current?.abort();
      previews.clear();
      draw?.dispose();
      draw = null;
    };
    // Commit completed gestures before a navigation can interrupt the idle save.
    const commitGesture=()=>pendingSave.current?.();
    window.addEventListener("keyup",commitGesture);
    window.addEventListener("pointerup",commitGesture);
    window.addEventListener("pointercancel",commitGesture);
    window.addEventListener("pagehide", pause);
    const resume = () => {
      if (document.hidden) pause();
      turn(false);
      V(false);

      if (!document.hidden) reload((v) => v + 1);
    };
    c.addEventListener("webglcontextrestored", () => {
      draw = null;
      suspended.current = false;
      setLost(false);
      resume();
    });
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("keyup",commitGesture);
      window.removeEventListener("pointerup",commitGesture);
      window.removeEventListener("pointercancel",commitGesture);
      window.removeEventListener("pagehide", pause);
    };
  }, []);
  effect(() => {
    if (tool !== 2 && loaded && loaded === pic.id) {
      const last = lastSave.current;
      if (last?.id === pic.id && last.a === a && last.past === past && last.future === future) return;
      if(!library)rememberPhoto(pic.id);
      const save = () => {
        const record = { id: pic.id, a, past, future };
        lastSave.current = record;
        persistEdit(record,true).catch((error) => {
          if (lastSave.current === record) lastSave.current = null;
          notify(storageError(error));
        });
      };
      if (library || document.hidden || (!snapshot && tool !== 6)) {
        save();
        return;
      }
      let idle:number | undefined;
      const cancelWrite=()=>{
        clearTimeout(timer);
        if(idle!==undefined)window.cancelIdleCallback(idle);
      };
      const flush = () => {
        cancelWrite();
        pendingSave.current = null;
        save();
      };
      const timer = setTimeout(()=>{
        if(window.requestIdleCallback)idle=window.requestIdleCallback(flush,{timeout:150});
        else flush();
      },150);
      pendingSave.current = flush;
      return () => {
        cancelWrite();
        pendingSave.current = null;
      };
    }
  }, [a, past, future, pic, tool, library]);
  // Reading a WebGL canvas back to the CPU synchronizes the GPU. Only do
  // that work for a visible graph, including when it reappears after resize.
  const graphVisible = useRef(false);
  React.useLayoutEffect(() => {
    const graph = hist.current;
    if (!graph) return;
    const observer = new ResizeObserver(([entry]) => {
      const visible = entry.contentRect.width > 0 && entry.contentRect.height > 0;
      if (visible && !graphVisible.current && canvas.current && proxy)
        histogram(canvas.current, graph);
      graphVisible.current = visible;
    });
    observer.observe(graph);
    return () => {
      observer.disconnect();
      graphVisible.current = false;
    };
  }, [tool === 4]);
  const shown = (pending) => warping && pending?.warp ? {...a,warps:[...(a.warps??[]),pending]} : paintingFocus ? {
    ...a,
    focusStrokes:pending?[...(a.focusStrokes??[]),pending]:a.focusStrokes,
    focusOverlay:+(focusOverlay && !clean && !before && !compare),
  } : paintingSkin
    ? {
        ...a,
        skinEdits: {
          ...a.skinEdits,
          [editIndex(maskPart)]: pending ? [...skinDraft, pending] : skinDraft,
        },
        skinOverlay:
          skinOverlay && !compare && !clean
            ? maskPart === "ผม"
              ? 3
              : maskPart === "ปาก"
                ? 2
                : 1
            : 0,
      }
    : paintingSurface && pending
      ? {
          ...a,
          ...surfaceValues,
          surfaceStrokes: [...(surfaceValues.surfaceStrokes || []), pending],
        }
      : dirtySurface
        ? { ...a, ...surfaceDraft }
        : tool === 5 && draft?.path
          ? { ...a, spots: [...(a.spots || []), draft] }
          : a;
  const lightGrid=React.useMemo(()=>a.aiFlash?.format==="light-rgba" ? unpackLight(a.aiFlash) : null,[a.aiFlash]);
  const [aiPreview,setAiPreview]=state<{blob:unknown;image:ImageBitmap|null}|null>(null);
  effect(()=>()=>aiPreview?.image?.close(),[aiPreview]);
  // New edits and undo/redo can change the layer without opening a photo.
  effect(()=>{
    const blob=a.aiFlash;
    if(!blob || lightGrid){setAiPreview(null);return}
    if(aiPreview?.blob===blob || !a.aiAmount)return;
    let disposed=false;
    decodeFlash(blob).then(image=>{
      if(disposed){image.close();return}
      setAiPreview({blob,image});
    }).catch(()=>{
      if(disposed)return;
      setAiPreview({blob,image:null});
      notify("เปิดฟิลเตอร์แฟลช AI ไม่ได้");
    });
    return ()=>{disposed=true};
  },[a.aiFlash,!!a.aiAmount,lightGrid,aiPreview]);
  const waitingFlash=!expanding && !!(a.aiFlash && a.aiAmount && !lightGrid && aiPreview?.blob!==a.aiFlash);
  const lightImage=expanding ? null : lightGrid ?? (aiPreview?.blob===a.aiFlash ? aiPreview?.image : null);
  // Keep the display geometry fixed while updating a smaller texture during a drag.
  const interacting=sliding || pending?.kind==="brush";
  // Sample animation frames instead of pointer events (slow gestures can
  // have sparse events even on a fast GPU). Downshift only after sustained slow frames.
  effect(()=>{
    if(!interacting)return;
    const c=cadence.current;
    c.last=c.slow=c.fast=0;
    let frame=0;
    function sample(now:number){
      const dt=now-c.last;
      if(c.last && dt<180){
        if(dt>25){
          c.slow++;
          if(sliding && !spotLimit && !dragLimit && c.slow>=5 && c.slow>c.fast && c.limit>576){
            c.limit=Math.max(576,c.limit-192);
            c.slow=c.fast=0;
          }
        }
        else if(dt<20)c.fast++;
      }
      c.last=now;
      frame=requestAnimationFrame(sample);
    }
    frame=requestAnimationFrame(sample);
    return ()=>{
      cancelAnimationFrame(frame);
      if(c.slow>=3 && c.slow*2>c.fast)c.limit=Math.max(576,c.limit-192);
      else if(c.fast>=12 && !c.slow)c.limit=Math.min(1152,c.limit+192);
    };
  },[interacting]);
  function dragResolution(){
    return Math.min(1600,Math.round(Math.min(cadence.current.limit,Math.max(720,innerWidth*devicePixelRatio))*zoom));
  }
  const dragLimit=sliding && !tool && !sub && tab===3 &&
    a.aiFlash?.format==="flash-color" ? dragResolution() : 0;
  const mixDrag=React.useMemo(()=>dragLimit && proxy && lightImage
    ? flashDrag(proxy,lightImage,dragLimit,a.peopleRemoval?.patch) : null,
    [dragLimit,proxy,lightImage,a.peopleRemoval?.patch]);
  const flashPreview=React.useMemo(()=>!mixDrag && proxy && lightImage && a.aiAmount
    ? flashSource(proxy,lightImage,a.aiAmount,a.aiLightOnly,a.aiFlash?.format==="flash-color") : null,[mixDrag,proxy,lightImage,a.aiAmount,a.aiLightOnly]);
  effect(()=>()=>flashPreview?.close(),[flashPreview]);
  const peopleImage=React.useMemo(()=>!mixDrag && proxy && !waitingFlash && a.peopleRemoval?.patch
    ? applyPeople(flashPreview??proxy,a.peopleRemoval.patch) : null,[mixDrag,proxy,flashPreview,waitingFlash,a.peopleRemoval]);
  effect(()=>()=>peopleImage?.close(),[peopleImage]);
  const blended=peopleImage??flashPreview;
  // Sample once per gesture. Keep the full canvas dimensions for the cursor and zoom.
  const spotLimit = sliding && tool===5 && targetSpot && !before
    ? Math.min(960,Math.round(Math.min(640,cadence.current.limit)*Math.sqrt(zoom))) : 0;
  const spotPreview = React.useMemo(()=>{
    const input = blended ?? proxy;
    if (!spotLimit || !input) return;
    const scale = Math.min(1,spotLimit/Math.max(input.width,input.height));
    const buffer = new OffscreenCanvas(Math.max(1,Math.round(input.width*scale)),
      Math.max(1,Math.round(input.height*scale)));
    buffer.getContext("2d")!.drawImage(input,0,0,buffer.width,buffer.height);
    return buffer;
  },[spotLimit,blended,proxy]);
  const previousDrag=useRef(false);
  React.useLayoutEffect(() => {
    const settling=previousDrag.current && !interacting;
    previousDrag.current=!!interacting;
    if((waitingExpansion || waitingFlash) && !before)return;
    const renderStroke = (pending) => {
      if (document.hidden || suspended.current || !proxy) return;
      try {
        draw ??= renderer(canvas.current, true);
        draw(
          before ? originalProxy : blended ?? proxy,
          before
            ? a.expansion ? defaults : { ...defaults, ...geometryOf(a) }
            : cropping
              ? {
                  ...a,
                  x: 50,
                  y: 50,
                  crop: 100,
                  rotation: orientInStage ? 0 : a.rotation,
                  mirror: orientInStage ? false : a.mirror,
                  ratio: 0,
                  angle: 0,
                  expand: false,
                }
              : pending && m && masking
                ? {
                    ...a,
                    masks: a.masks.map((b) =>
                      b === m ? { ...m, strokes: [...m.strokes, pending] } : b,
                    ),
                  }
                : movingMask && masking
                  ? {
                      ...a,
                      masks: a.masks.filter((layer) => layer !== movingMask),
                    }
                  : shown(pending),
          before ? null : lut,
          !movingMask && !clean && !before && !compare && (overlay || !!pending) && tool === 3
            ? maskIndex
            : -1,
          false,
          sub === "มิกซ์สี" && !before && !compare ? (highlight ?? -1) : -1,
          pending?.kind === "brush"
            ? Math.min(1152, Math.round(Math.min(720,cadence.current.limit)*Math.sqrt(zoom)))
            : sliding
              ? spotLimit || dragResolution()
              : 0,
          !before && mixDrag ? mixDrag(a.aiAmount) : spotPreview,
          spotPreview ? targetIndex : -1,
          undefined,
          maskColor ? maskIndex : -1,
        );
        slide.current?.play();
        slide.current = undefined;
        if (graphVisible.current && !sliding && !pending) histogram(canvas.current, hist.current);
        setLost(false);
      } catch (e) {
        slide.current?.cancel();
        slide.current = undefined;
        if(clip)setClip(null);
        setLost(true);
        notify(e.message);
      }
    };
    const renderPreview=()=>renderStroke(pending);
    if(pending?.kind==="brush" && !pending.warp){
      liveBrush.current=stroke=>{
        renderStroke(stroke);
        followBrush.current?.(stroke.points.at(-1));
      };
      renderPreview();
      return ()=>{liveBrush.current=null};
    }
    // Let the final low-cost preview reach the screen before full-quality work.
    if(settling && !before && !pending && !library && !cropping && !slide.current){
      let frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(renderPreview)});
      return ()=>cancelAnimationFrame(frame);
    }
    if (sliding || pending?.kind === "brush" || (blended && !before)) return renderPreview();
    const t = requestAnimationFrame(renderPreview);
    return () => cancelAnimationFrame(t);
  }, [
    sliding,
    spotPreview,
    mixDrag,
    waitingFlash, waitingExpansion, proxy,
    blended,
    dirtySurface,
    surfaceDraft,
    paintingFocus,
    warping,
    focusOverlay,
    paintingSkin,
    skinDraft,
    maskPart,
    skinOverlay,
    compare,
    highlight,
    sub,
    cropping ? null : a,
    draft,

    orientInStage,
    orientInStage ? 0 : a.rotation,
    orientInStage ? false : a.mirror,
    a.distortion, a.tiltV, a.tiltH, a.projection, a.stretch, a.scaleDelta, a.shiftX, a.shiftY,
    a.masks,
    a.spots,
    a.portrait,
    version,
    before,
    lut,
    overlay,
    movingMask,
    clean,
    maskIndex,
    pending,
    tool,

    compare,
    cropping,
  ]);
  effect(() => {
    function key(e) {
      if (copying) {
        if (e.key === "Escape") copyDialog(false);
        return;
      }
      if (library || dialog || finding) return;
      if (historyMenu) {
        if (e.key === "Escape") showHistory("");
        return;
      }
      if (maskMenu) {
        if (e.key === "Escape") setMaskMenu(false);
        return;
      }
      if (document.querySelector(".onlineEdit[open]")) return;
      if (document.querySelector(".uxPopup[open]")) return;
      if (document.querySelector("main[data-cinema]")) {
        if (e.key === "Escape") full(false);
        return;
      }
      if (more && e.key === "Escape") {
        setMore(false);
        return;
      }
      if (
        e.target.tagName === "INPUT" ||
        modal ||
        more ||
        detect ||
        busy ||
        document.querySelector(".cropMenu,[data-closing]")
      )
        return;
      if (e.key === "Escape") {
        hide(false);
        split(false);
        if (tool === 4) closeGrade(true);

        if (subtoolStart.current) closeSubtool(true);
        else U("");
        V(false);
      }
      if (e.key === "\\") V(true);
      if (e.key === "z" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        undo(!e.shiftKey);
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        step(e.key === "ArrowLeft" ? -1 : 1);
    }
    window.onkeydown = key;
    window.onkeyup = (e) => {
      if (e.key === "\\") V(false);
    };
    window.onblur = () => {
      V(false);
      turn(false);
    };
  });
  async function importFiles(files, collage?: { signal: AbortSignal; onCommit: () => void }) {
    if (!files.length || busy || detect) return;
    const added: any[] = [];
    let worker: Worker | undefined;
    let prepared,importedVideo:File|undefined;
    for (const [index, file] of files.entries()) {
      B(
        files.length === 1
          ? "กำลังนำเข้า " + file.name
          : `กำลังนำเข้า ${index + 1}/${files.length}`,
      );
      let decoded;
      try {
        const id = Date.now() + "-" + Math.random();
        if(file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name)){
          const meta=await videoThumb(file,320,files.length===1 && !collage);
          const row={...meta,id,collage:!!collage,name:file.name,captured:file.lastModified||Date.now(),edited:false,originalBytes:file.size,editBytes:0,thumb:await meta.thumb.arrayBuffer()};
          if(collage?.signal.aborted)return false;
          collage?.onCommit();
          if (files.length === 1 && !collage) {
            // Start playback from the picker File. Publish the gallery item only
            // after its file and metadata have committed together.
            const photo = {...row, src:URL.createObjectURL(meta.thumb)};
            const write = new Promise<void>(resolve => {
              // Give the editor a paint before WebKit starts copying a large File.
              const timer = setTimeout(resolve, 150);
              requestAnimationFrame(() => requestAnimationFrame(() => {
                clearTimeout(timer);
                resolve();
              }));
            })
              .then(() => storeVideo(row,file))
              .then(() => { P(old => [photo,...old]); })
              .catch(error => {
                URL.revokeObjectURL(photo.src);
                notify(error.name==="QuotaExceededError" ? storageError(error) : "บันทึกวิดีโอลงคลังไม่ได้ กรุณานำเข้าใหม่");
                throw error;
              })
              .finally(() => videoWrites.delete(id));
            videoWrites.set(id,write);
            await openVideo(photo,file);
            try { await write; } catch { return false; }
            return true;
          }
          await storeVideo(row,file);
          importedVideo=file;
          added.push({...row,src:URL.createObjectURL(meta.thumb)});
          continue;
        }
        worker ??= createPhotoWorker();
        const [image, captured, bytes] = await Promise.all([
          job(
            { file, mode: files.length === 1 ? "import" : "thumbnail" },
            worker,
          ),
          captureTime(file, id),
          file.arrayBuffer(),
        ]);
        decoded = image.proxy;
        const { name, type, lastModified } = file;
        const { width, height, thumb } = image;
        const p = { id, captured, name, width, height, thumb, collage:!!collage, edited: false, originalBytes:bytes.byteLength, editBytes:0 };
        const photo = { ...p, thumb: await thumb.arrayBuffer() };
        if (collage?.signal.aborted) {
          releaseMedia(decoded);
          break;
        }
        // Once the gallery write starts, the image can no longer be cancelled.
        collage?.onCommit();
        await db.transaction("rw", db.photos, db.files, async () => {
          await Promise.all([
            db.files.put({ id, name, type, lastModified, bytes }),
            db.photos.put(photo),
          ]);
        });
        added.push({ ...p, src: URL.createObjectURL(thumb) });
        if (decoded) prepared = { file, proxy: decoded };
      } catch (e) {
        releaseMedia(decoded);
        worker?.terminate();
        worker = undefined;
        notify(e.name==="QuotaExceededError"?storageError(e):e.message);
      }
    }
    worker?.terminate();
    B("");
    if (added.length) {
      P((prev) => [...added, ...prev]);
      if (added.length === 1) {
        if(added[0].video){const show=()=>openVideo(added[0],importedVideo);if(collage)return show;await show();return true}
        const openPhoto = () => open(added[0], 0, undefined, prepared);
        if (collage) return openPhoto;
        openPhoto();
      }
    }
    return added.length > 0;
  }
  const committed = tool === 2 && cropStart.current ? cropStart.current.a : a;
  function exportMedia() {
    D("ส่งออกภาพ");
  }
  async function loadExport(p, preview, frame) {
    if(frame.originalFile)return p.file??p.backup??await storedFile(p.id);
    const current = p.id === pic.id && !!file;
    const settings = p.settings ?? (current
      ? committed
      : (await loadEdit(p.id,true))?.a || defaults);
    if (frame.draftSettings) return settings;
    const source = p.backup ?? (current ? file : await storedFile(p.id));
    const data = await job({
      file: source,
      a: settings,
      lut: luts.find((l) => l.name === settings.lut),
      type: frame.type,
      quality: frame.quality / 100,
      frame:{...frame,cropRatio:settings.ratio},
      preview,
    });
    return data.blob;
  }

  const [detect, setDetect] = state(""),
    aiTask = useRef<AbortController | null>(null);
  function cancelAI() {
    aiTask.current?.abort();
    aiTask.current = null;
    setDetect("");
    requestBlur(null);
  }
  function editLens(p, g = false) {
    if (!a.lensDepth && p.blur > 0) {
      requestBlur({blur:p.blur, lensShape:p.lensShape ?? requested?.lensShape ?? a.lensShape ?? 0});
      return;
    }
    if ("blur" in p) requestBlur(null);
    change({...blurSettings(a), ...p}, g);
  }
  effect(() => {
    if (!requested || !proxy || a.lensDepth) return;
    const timer = setTimeout(
      () => autoMask("depth", "ตรวจจับระยะโฟกัส", requested.blur, requested.lensShape),
      120,
    );
    return () => clearTimeout(timer);
  }, [requested, pic.id, proxy]);
  const analysis=useRef(new WeakMap<ImageBitmap,Map<string,any>>());
  async function segment(kind:string,signal:AbortSignal){
    if(kind==="background"){
      const subject=await segment("subject",signal);
      return {...subject,alpha:subject.alpha.map(v=>255-v)};
    }
    const image=proxy;
    signal.throwIfAborted();
    const entries=analysis.current.get(image)??new Map();
    if(entries.has(kind))return entries.get(kind);
    const subject=kind==="depth"?entries.get("subject"):undefined;
    let result=await runSegment(kind,signal,!!subject);
    if(kind==="smartSubject"){
      const {preciseSubject}=await import("./preciseSubject");
      result=await preciseSubject(image,result,signal);
    }
    const candidate=(kind==="subject"||kind==="smartSubject")?result:!subject&&result.subject;
    if(kind!=="smartSubject"&&candidate?.portrait){
      await import("./refinePerson").then(m=>m.refinePerson(image,candidate,signal)).catch(()=>signal.throwIfAborted());
    }
    if(subject)result.subject=subject;
    if(kind==="depth" && result.subject)entries.set("subject",result.subject);
    signal.throwIfAborted();
    if(kind==="depth"||kind==="subject"||kind==="smartSubject"){
      entries.set(kind,result);
      analysis.current.set(image,entries);
    }
    return result;
  }
  async function runSegment(kind: string, signal: AbortSignal,hasSubject:boolean, source=proxy): Promise<any> {
    const worker = new Worker(new URL("./segment.ts", import.meta.url), {
      type: "module",
    });
    try {
      signal.throwIfAborted();
      const image = await createImageBitmap(source);
      if (signal.aborted) {
        image.close();
        signal.throwIfAborted();
      }
      return await new Promise((resolve, reject) => {
        signal.onabort = () => reject(signal.reason);
        worker.onmessage = ({ data }) =>
          data.error ? reject(Error(data.error)) : resolve(data);
        worker.onerror = (e) =>
          reject(Error(e.message || "ไม่สามารถเปิดโมเดลได้"));
        worker.postMessage({ image, kind,hasSubject }, [image]);
      });
    } finally {
      signal.onabort = null;
      worker.terminate();
    }
  }
  async function refocusExpansion(settings,image,signal:AbortSignal){
    // A transformed depth mask has no samples outside the old frame.
    // Estimate depth and foreground together on the entire new photograph.
    const depth=await runSegment("depth",signal,false,image);
    const auto=autoFocus(depth);
    const center=(auto.lensNear+auto.lensFar)/2;
    let shift=center-(settings.lensNear+settings.lensFar)/2;
    if(settings.lensManual){
      const sample=(map)=>{
        const x=Math.max(0,Math.min(map.w-1,Math.floor(settings.lensX*map.w)));
        const y=Math.max(0,Math.min(map.h-1,Math.floor(settings.lensY*map.h)));
        return map.alpha[y*map.w+x]*100/255;
      };
      shift=sample(depth)-sample(settings.lensDepth);
    }
    const gap=settings.lensFar-settings.lensNear;
    const near=Math.max(0,Math.min(100-gap,Math.round(settings.lensNear+shift)));
    return {lensDepth:{...depth,fullFrame:true},lensNear:near,lensFar:near+gap};
  }
  async function autoMask(kind, label, amount = 0, lensShape = 0) {
    const controller = (aiTask.current = new AbortController());
    setDetect(label);
    const id = loaded;
    try {
      const data = await segment(kind, controller.signal);
      if (controller.signal.aborted || loaded !== id) return;
      if (kind === "depth") {
        change({ ...blurSettings(useEdit.getState().a), blur: amount, lensShape, lensDepth: {...data,fullFrame:true}, ...autoFocus(data) });
        return;
      }
      const masks = useEdit.getState().a.masks;
      showPanel();
      I(masks.length);
      change({
        masks: [...masks, { name: label, ai: data, opacity: 100, strokes: [] }],
      });
      K({ ...brush, kind: "brush", erase: false });
      V(false);
    } catch (e) {
      if (!controller.signal.aborted) notify(e.message);
    } finally {
      if (aiTask.current === controller) cancelAI();
    }
  }
  async function pasteClips(items){
    const clipData=copied?.videoClip;
    if(!clipData||busy||!items.length)return false;
    const count=items.length;
    const agreed=await ask({
      title:"วางพรีเซ็ตบน "+count+" คลิป?",
      message:"แทนที่ค่าที่เลือกในแต่ละคลิป โดยคงช่วงตัดและการกันสั่นไว้\n"+clipData.options.join(" · "),
      action:"วางพรีเซ็ต",cancel:"ยกเลิก",
    });
    if(!agreed)return false;
    let done=0,locked=0,failed=0;
    const referencePatch=clipData.options.includes("Color Match")?{videoReference:clipData.ref}:{};
    try{
      // Process one poster at a time. Never re-encode or duplicate the video.
      for(const item of items){
        B("กำลังวางพรีเซ็ต "+(done+failed+locked+1)+" / "+count);
        try{
          const row=await db.photos.get(item.id);
          if(!row?.video||row.draft)throw Error();
          const saved=row.videoRecovery??row.videoGrade;
          const old={...saved,global:saved?.global??{},cube:luts.find(l=>l.name===saved?.lutName)};
          const next=pasteVideo(old,clipData,row.duration,luts);
          const result=videoNodes(next);
          if(videoNodes(old).some((n,i)=>n.locked && n.global!==result[i]?.global)){
            locked++;
            continue;
          }
          await saveClipGrade(item.id,next,await storedFile(item.id),undefined,referencePatch);
          done++;
        }catch{failed++}
      }
    }finally{B("")}
    notify("วางพรีเซ็ตแล้ว "+done+" คลิป"+(locked?" · ล็อกอยู่ "+locked:"")+(failed?" · ไม่สำเร็จ "+failed:""));
    return done>0;
  }
  async function pastePreset() {
    const beauty = copied.sections?.includes("บิวตี้");
    if (
      beauty &&
      !(await ask({
        title: "วางค่าบิวตี้บนรูปนี้?",
        message:
          "แอปจะใช้ผลตรวจเดิมถ้ามี และเลือกเฉพาะใบหน้าในกรอบภาพ ค่าบิวตี้และมาสก์ผิว ปาก และผมเดิมในรูปนี้จะถูกแทนที่ โดยไม่คัดลอกรอยแปรงจากรูปต้นฉบับ",
        action: "วางค่าบิวตี้",
      }))
    )
      return;
    const recipes = maskRecipes(
      copied.sections
        ? copied.sections.includes("มาสกิ้ง")
          ? copied.values.masks
          : []
        : copied.masks,
    );
    const id = loaded;
    const controller = (aiTask.current = new AbortController());
    const { signal } = controller;
    const masks = [];
    const cache = new Map<string, any>();
    const targetFrame = pasteSettings(a, copied);
    let portrait = null,
      hairMask = null;
    let skippedBeauty = false;
    try {
      if (beauty) {
        setDetect("บิวตี้");
        try {
          const { locate, segmentHair } = await import("./portrait");
          portrait = a.portrait?.faces && a.portrait.irises
            ? { ...a.portrait }
            : await locate(proxy, signal);
          if (signal.aborted || id !== loaded) return;
          const visible = visibleFaceIndices(portrait.faces, targetFrame, proxy);
          let index = visible[0] ?? -1;
          if (visible.length > 1) {
            const answer = await ask({
              title: "เลือกคนที่ต้องการปรับบิวตี้",
              choices: (index, choose) =>
                faceChoices(visible.map(i => portrait.faces[i]), index, choose),
              action: "ใช้กับคนนี้",
            });
            if (!answer || signal.aborted || id !== loaded) return;
            index = visible[Number(answer.name)];
          }
          if (portrait.faces.length) portrait = withBeautyFace(portrait, index);
          cache.set("faces", portrait.faces[index] ?? null);
          if (visible.length || copied.values.hairAmount) {
            hairMask = a.hairMask ?? await segmentHair(proxy).catch(() => null);
          }
        } catch {
          skippedBeauty = true;
        }
        if (signal.aborted || id !== loaded) return;
      }
      for (const { detector, ...settings } of recipes) {
        if (signal.aborted || id !== loaded) return;
        setDetect(settings.name);
        const facial = detector === "face" || detector === "lips";
        const key = facial ? "faces" : detector;
        if (!cache.has(key)) {
          try {
            if (facial) {
              const { locate } = await import("./portrait");
              const { faces } = await locate(
                proxy,
                signal,
                true,
                recipes.some((r) => r.detector === "face"),
              );
              const visible = visibleFaceIndices(faces, targetFrame, proxy);
              cache.set(key, visible.length === 1 ? faces[visible[0]] : null);
            } else cache.set(key, await segment(detector, signal));
          } catch {
            cache.set(key, null);
          }
        }
        const result = cache.get(key);
        if (result)
          masks.push({
            ...settings,
            ai: facial ? featureData(settings.name, result) : result,
            strokes: [],
          });
      }
      if (signal.aborted || id !== loaded) return;
      const current = useEdit.getState().a;
      const next = pasteSettings(current, copied);
      if (beauty) {
        const face = !!portrait?.facePoints?.length;
        const arms = portrait?.limbs?.slice(0, 4).some(Boolean);
        const legs = portrait?.limbs?.slice(4).some(Boolean);
        const supported = (k) =>
          k === "arms"
            ? arms
            : k === "legs"
              ? legs
              : k === "hairAmount"
                ? hairMask?.alpha.some((v) => v > 127)
                : face;
        const active = beautyKeys.filter((k) => copied.values[k]);
        skippedBeauty ||= active.some((k) => !supported(k));
        if (!portrait || (active.length && !active.some(supported))) {
          for (const k of beautyFields) {
            if (k in current) next[k] = current[k];
            else delete next[k];
          }
          skippedBeauty = true;
        } else {
          for (const k of active) if (!supported(k)) delete next[k];
          next.portrait = portrait;
          next.hairMask = hairMask;
          delete next.skinEdits;
          delete next.otherFaces;
          setSkinDraft(null);
        }
      }
      if (masks.length) {
        next.masks = masks;
        I(0);
        showPanel();
      }
      if (
        masks.length ||
        Object.keys({ ...current, ...next }).some((k) => current[k] !== next[k])
      )
        change(next, false, true);
      V(false);
      split(false);
      notify(
        skippedBeauty
          ? "ข้ามค่าบิวตี้ที่ตรวจจับไม่ได้"
          : masks.length < recipes.length
            ? "ข้ามมาสก์ที่ตรวจจับไม่ได้ " +
              (recipes.length - masks.length) +
              " รายการ"
            : "วางพรีเซ็ตแล้ว",
      );
    } finally {
      if (aiTask.current === controller) cancelAI();
    }
  }
  const galleryItems = React.useMemo(() => orderPhotos(photos,sortMode), [photos,sortMode]);
  const ordered = React.useMemo(()=>galleryItems.filter(p=>matchesTab(p,mediaTab)),[galleryItems,mediaTab]);
  const clipIndex=clip?ordered.findIndex(p=>p.id===clip.photo.id):-1;
  const videoNeighbor=(i:number)=>ordered[(clipIndex+i+ordered.length)%ordered.length];
  effect(() => {
    if (library || ordered.length < 2) {
      previews.clear();
      return;
    }
    if (busy || finding || interacting || quickFlash || document.hidden || loaded !== pic.id) return;
    const at = ordered.findIndex(p => p.id === pic.id);
    if (at < 0) return;
    const controller = new AbortController();
    prefetch.current = controller;
    const neighbors = (browseDirection.current<0 ? [-1,1] : [1,-1]).map(d => ordered[(at + d + ordered.length) % ordered.length]);
    const delay = setTimeout(() => previews.warm(neighbors.filter(p=>!p.video), controller.signal), browseDirection.current ? 100 : 180);
    return () => {
      clearTimeout(delay);
      controller.abort();
    };
  }, [ordered, library, busy, finding, interacting, quickFlash, pic.id, version]);
  effect(()=>{
    if(!library || busy)return;
    const timer=setTimeout(()=>{
      if(!document.hidden && !slide.current){
        draw?.dispose();
        draw=null;
      }
    },1800);
    return ()=>clearTimeout(timer);
  },[library,busy]);
  const openRef = useRef(open);
  React.useLayoutEffect(() => { openRef.current = open; });
  const index = React.useMemo(
    () => photos.findIndex((p) => p.id === pic.id), [photos, pic.id],
  );
  function step(i, transition = undefined) {
    if (busy || ordered.length < 2) return transition?.cancel();
    const at = ordered.findIndex((p) => p.id === pic.id);
    if (at < 0) return transition?.cancel();
    const edited = indicators(committed).tools.some(Boolean);
    P((prev) => prev.map((p) => (p.id === pic.id ? { ...p, edited } : p)));
    if (edited && tool !== 2 && !before && tool !== 3) refreshThumb.current?.();
    const target=ordered[(at+i+ordered.length)%ordered.length];
    if(target.video){
      pendingSave.current?.();
      B("กำลังเปิดวิดีโอ");
      Promise.all([storedFile(target.id),transition?.ready]).then(([file])=>{
        transition?.cancel();goGallery();setClip({photo:target,file,switching:true});
      }).catch(()=>{transition?.cancel();notify("เปิดวิดีโอไม่ได้")}).finally(()=>B(""));
    }else open(target,i,transition);
  }
  function select(i) {
    if(maskColor) setMaskColor(false);
    setExpanding(false);
    if (dirtySurface) applySurface();
    if (i === 1 && tool !== 1) {
      presetStart.current = useEdit.getState();
      setAlbum("categories");
    } else if (i !== 1) presetStart.current = null;
    if (i === 2 || tool === 6) pendingSave.current?.();
    if (i === 6 && tool !== 6) {
      setBeautyIndex(-1);
      beautyVisit.current = { id: pic.id, pending: true, zoom, offset };
    } else if (tool === 6 && i !== 6) {
      const visit = beautyVisit.current;
      beautyVisit.current = null;
      if (visit?.id === pic.id) {
        setZoom(visit.zoom);
        setOffset(visit.offset);
      }
    }
    if (i === 5 && tool !== 5) {
      openRetouch("heal");
    }
    selectSpot(-1);
    setSkinDraft(null);
    if (i !== 2 && cropStart.current) {
      useEdit.setState(cropStart.current);
      cropStart.current = null;
    }
    setMaskMenu(false);
    if (i === 4) {
      gradeStart.current = useEdit.getState();
      Z(0);
    }
    wheelTouch.current = lastWheelTap.current = null;
    const restore = i === 0 && tool === -1 && resumePanel.current;
    resumePanel.current = tool === 0 && i === -1 && editingSheet;
    setSecondary(restore);
    turn(false);
    hide(false);
    if (i === 2 && tool !== 2) cropStart.current = useEdit.getState();
    if (i === 2) { fit(); setShape(false); }
    split(false);
    move([0.5, 0.5]);

    showPanel();
    if (i === 3 && tool !== 3) maskStart.current = useEdit.getState();
    setSource(null);
    collapse(i === 0 && !restore);
    T(i);
    subtoolStart.current = null;
    U("");
    V(false);

    if (i !== 3) showMaskOverlay(false);
    document.querySelector("aside")?.scrollTo(0, 0);
  }
  function maskResetButton() {
    const items = maskGroups.find(([name])=>name===panel)?.[2];
    const values = panel==="opacity" ? {opacity:100,autoFeather:0}
      : Object.fromEntries((items ?? []).map(item=>[item[0],0]));
    if(panel==="สี") Object.assign(values,resetValues(groupKeys[1]));
    if(!Object.entries(values).some(([key,value])=>(m[key]??value)!==value))return null;
    return <ResetButton name={(panel==="opacity"?"ความทึบและขอบฟุ้ง":panel)+"ของมาสก์นี้"}
      reset={()=>updateMask(values)}/>;
  }
  function adjustmentReset() {
    if (editingSurface) return <ResetButton name="การปรับพื้นผิว" reset={() => {
      previewSurface(surfaceSettings({ surfaceId: surfaceValues.surfaceId }));
      setSurfaceControl("surfaceOpacity");
    }} />;
    if(sub){
      const keys=sub==="เคิร์ฟ" ? ["curves"] : mixerKeys;
      return changedKeys(colorTarget,keys) && <ResetButton name={sub} reset={()=>applyColor(resetValues(keys))}/>;
    }
    if(focusActive){
      return !!a.lensDepth && !!(a.lensManual || a.focusStrokes?.length) && <ResetButton name="โฟกัส" reset={()=>editLens({
        ...autoFocus(a.lensDepth),lensX:.5,lensY:.5,focusStrokes:[]
      })}/>;
    }
    if (editingSheet && (tab === 6 || tab === 7)) {
      const {blur,blurPower} = blurSettings(a);
      const lens = tab === 6;
      const effects = !lens;
      const name = String(groups[tab][0]);
      return !!((lens && (blur || requested || a.lensDepth)) || (effects && (blurPower || a.blurFilter))) &&
        <ResetButton name={name} reset={()=>{
          if(lens) requestBlur(null);
          change({
            blur, blurPower,
            ...(lens && {blur:0,lensDepth:null,lensShape:0,lensX:.5,lensY:.5,
              lensManual:0,lensNear:0,lensFar:28,focusStrokes:[]}),
            ...(effects && {blurPower:0,blurFilter:0,blurAngle:0}),
          });
        }}/>;
    }
    if(!editingSheet || (!marks.groups[tab] && !(tab===5 && dirtySurface)))return null;
    return <ResetButton name={String(groups[tab][0])} reset={()=>{
      const values=resetValues(groupKeys[tab]);
      if(tab===1)values.photoNodes=undefined;
      if(tab===5){
        previewSurface(null);
        closeSurface();
        Object.assign(values,surfaceSettings({}));
      }
      if(tab===3){
        values.aiLast=a.aiAmount || a.aiLast;
        if(a.masks.some(m=>m.flashPower))values.masks=a.masks.map(m=>m.flashPower?{...m,flashPower:0}:m);
      }
      change(values);
    }}/>;
  }
  function updateMask(p, group = false) {
    change(
      { masks: a.masks.map((b, i) => (i === maskIndex ? { ...b, ...p } : b)) },
      group,
    );
  }
  function slider(
    [k, label, min = -100, max = 100, step = 1, gradient]: any[],
    obj = a,
    fn = change,
    displayOffset = 0,
    initial?:number,
  ) {
    let v = (obj[k] ?? defaults[k] ?? 0) + displayOffset;
    let set = (n, g) => {
      if (obj === m && k !== "opacity" && k !== "autoFeather" && n !== v)
        showMaskOverlay(false);
      fn({ [k]: displayOffset ? n - displayOffset : n }, g);
    };
    return (
      <div className="slider thumbOnly" key={k}>
        <span>
          {label}
          <output>
            {v > 0 && min < 0 ? "+" : ""}
            {step === 0.01 ? v.toFixed(2) : v}
          </output>
        </span>
        <ThumbRange
          {...{
            label,
            min,
            max,
            step,
            value: v,
            gradient,
            set,
            onPress:
              k === "radius" &&
              (tool === 5 ||
                warping ||
                obj === brush ||
                obj === skinBrush ||
                obj === surfaceBrush)
                ? setSizingBrush
                : undefined,
            end: () => (snapshot = false),
            reset: () =>
              set(
                initial!==undefined ? initial : obj === skinBrush
                  ? defaultRadius
                  : displayOffset || (defaults[k] ??
                      (k === "presetStrength" || k === "opacity" || k === "flow"
                        ? 100
                        : k === "radius"
                          ? 12
                          : 0)),
                false,
              ),
          }}
        />
      </div>
    );
  }
  let sliders = (arr) => arr.map((s) => slider(s));
  const [turning, turn] = state(false);

  const gradeStart = useRef<ReturnType<typeof useEdit.getState> | null>(null);
  const wheelTouch = useRef<any>(null);
  const lastWheelTap = useRef<any>(null);
  function closeGrade(cancel = false) {
    if (cancel && gradeStart.current) useEdit.setState(gradeStart.current);
    gradeStart.current = null;
    if(maskColor){ turn(false); hide(false); return returnMaskColor(); }
    T(0);
    U("");
    turn(false);
    hide(false);
    setSecondary(true);
    collapse(false);
    G(1);
    O((old) => (old.includes(1) ? old : [...old, 1]));
  }
  function grade() {
    const a = colorTarget, change = applyColor;
    const sliders = (arr) => arr.map(s=>slider(s,a,change));
    let k = zone * 3,
      h = a["grade" + k] || 0,
      s = a["grade" + (k + 1)] || 0;
    return (
      <>
        <div className="gradeHead">
          <b>การเกลี่ยสี</b>
          <button className="outline" onClick={() => closeGrade(true)}>
            ยกเลิก
          </button>
          {changedKeys(a,gradeKeys) && <ResetButton name="การเกลี่ยสี" reset={()=>change(resetValues(gradeKeys))}/>}
          <button className="outline" onClick={() => closeGrade()}>
            เสร็จสิ้น
          </button>
        </div>
        <ZoneBar a={a} zone={zone} select={Z}/>
        <div
          className="wheel"
          onPointerDownCapture={(e) => {
            turn(true);
            wheelTouch.current = {
              x: e.clientX,
              y: e.clientY,
              time: performance.now(),
              zone,
              before: useEdit.getState(),
            };
          }}
          onPointerMoveCapture={(e) => {
            const t = wheelTouch.current;
            if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10)
              wheelTouch.current = null;
          }}
          onPointerUp={() => {
            turn(false);
            const t = wheelTouch.current,
              prev = lastWheelTap.current;
            wheelTouch.current = null;
            lastWheelTap.current = null;
            if (!t || performance.now() - t.time > 300) return;
            if (
              prev &&
              prev.zone === zone &&
              prev.after === t.before &&
              t.time - prev.time < 400 &&
              Math.hypot(t.x - prev.x, t.y - prev.y) < 24
            ) {
              // Treat the two taps as one reset in undo history.
              useEdit.setState(prev.before);
              change({
                ["grade" + k]: 0,
                ["grade" + (k + 1)]: 0,
                ["grade" + (k + 2)]: 0,
              });
            } else lastWheelTap.current = { ...t, after: useEdit.getState() };
          }}
          onPointerCancel={() => turn(false)}
          onLostPointerCapture={() => turn(false)}

          {...drag((x, y) => {
            x = x * 2 - 1;
            y = 1 - y * 2;
            change(
              {
                ["grade" + k]:
                  Math.hypot(x, y) < 0.008
                    ? h
                    : Math.round(
                        ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
                      ),
                ["grade" + (k + 1)]: Math.round(clamp(Math.hypot(x, y)) * 100),
              },
              true,
            );
          })}
        >
          <WheelMarker h={h} s={s} turning={turning}/>
        </div>
        <div className="zoneDetails">
          <div className="zoneLabel">{zoneNames[zone]}</div>
          {sliders([
            [
              "grade" + k,
              "เฉดสี",
              0,
              360,
              1,
              "red,yellow,lime,cyan,blue,magenta,red",
            ],
            ["grade" + (k + 1), "ความอิ่มตัว", 0],
            ["grade" + (k + 2), "ความสว่าง"],
            ["blend", "การผสม", 0],
            ["balance", "สมดุล"],
          ])}
        </div>
      </>
    );
  }

  const inCurve = sub === "เคิร์ฟ";
  const inMixer = sub === "มิกซ์สี";
  const subtoolStart = useRef<ReturnType<typeof useEdit.getState> | null>(null);
  function openMixer() {openSubtool("มิกซ์สี") }
  function openSubtool(name:string) {
    const {a, past, future} = useEdit.getState();
    subtoolStart.current = {a, past, future};
    U(name);
  }
  function closeSubtool(cancel = false) {
    if (cancel && subtoolStart.current) useEdit.setState(subtoolStart.current);
    subtoolStart.current = null;
    if(maskColor) returnMaskColor();
    setHighlight(null);
    U("");
  }
  function curvePanel(graph=false){
    return <CurvePanel graph={graph} curves={a.curves} channel={channel} C={C}
      change={(curves,g)=>change({curves},g)}
      confirmReset={()=>ask({title:"รีเซ็ตเคิร์ฟ",message:"รีเซ็ตเคิร์ฟช่องสีนี้หรือไม่?"})}/>
  }
  function curveButton() {
    return (
      <button
        className="outline curveOpen"
        onClick={() => {
          fit();
          split(false);
          V(false);

          openSubtool("เคิร์ฟ");
        }}
      >
        <ChartSpline /> เคิร์ฟ
      </button>
    );
  }
  function exportLook(preset?) {
    try {
      if (!preset && a.lut && !lut) throw Error("กรุณานำเข้า LUT ที่หายไปก่อน");
      downloadCube(preset?.name || a.appliedPreset || "StudioBN",
        preset ? splitPreset(preset.settings).settings : {...splitPreset(a).settings, intensity:a.intensity},
        preset ? undefined : lut);
    } catch(e) { notify(e.message); }
  }
  const flashActions=a.aiFlash && (
          <div className="flashLayerActions">
            <button className="blue regenerateFlash" aria-label="สร้างแฟลชใหม่ด้วย OpenAI" onClick={startFlash}>
              <RefreshCw/>สร้างใหม่
            </button>
            <button aria-label={a.aiAmount?"ปิดแฟลช AI":"เปิดแฟลช AI"} onClick={()=>change(a.aiAmount
              ? {aiAmount:0,aiLast:a.aiAmount} : {aiAmount:a.aiLast||100})}>
              {a.aiAmount?<ZapOff/>:<Zap/>}</button>
            <button aria-label="ลบฟิลเตอร์ AI" onClick={async()=>{
              if(await ask({title:"ลบแฟลช AI?",message:"แสงแฟลชจะถูกลบออกจากรูปนี้",action:"ลบแฟลช",destructive:true})){
                if(useEdit.getState().a.aiFlash===a.aiFlash)
                  change({aiFlash:null,aiFlashProvider:null,aiLightOnly:false,aiAmount:0,aiLast:0});
              }
            }}><Trash2/></button>
          </div>
  );
  function globalPanel(i) {
    switch (i) {
      case 0:
        return (
          <>
            <div className="desktopCurve">{curveButton()}</div>
            {sliders(light)}
            {slider(["recoverLights","กู้รายละเอียดไฮไลต์",0,100])}
          </>
        );
      case 1:
        return (
          <>
            <PhotoColor key={pic.id} nodes={a.photoNodes} canvas={canvas} save={change} slider={slider} ask={ask} notify={notify}
              active={editingSheet && tab===1 && !library && !compare && !clean}
              actions={hsl=><ColorActions hsl={hsl} mono={a.mono} toggle={()=>change({mono:+!a.mono})} grade={()=>select(4)} mix={openMixer}/>}>
            {sliders(colors)}
            </PhotoColor>
          </>
        );
      case 5:
        if (!pickingSurface) return null;
        if (editingSurface)
          return (
            <SurfaceEditor
              active={surfaceControl}
              values={surfaceValues}
              patch={patchSurface}
              slider={slider}
              brush={surfaceBrush}
              setBrush={setSurfaceBrush}
            />
          );
        return (
          <SurfacePicker
            value={surfaceValues.surfaceId}
            edit={() => {
              setSurfaceControl("surfaceOpacity");
            }}
            preview={(id) =>
              previewSurface(
                id === (a.surfaceId || 0)
                  ? null
                  : surfaceSettings({ surfaceId: id }),
              )
            }
          />
        );
      case 4:
        return (
          <EffectPanel {...{fx,setFx,a,change,sliders}}/>
        );
      case 2:
        return sliders([
          ["sharp", "เพิ่มความคมชัด", 0],
          ["noise", "ลดจุดรบกวน", 0],
        ]);
      case 6:
      case 7:
        return (
          <LensPanel
            key={pic.id + "-" + lensActive}
            photo={proxy}
            fallback={pic.src}
            adjust={i === 6}
            a={{...a, ...blurSettings(a), ...requested}}
            edit={editLens}
            mask={{editing:paintingFocus,erase:focusErase,setErase:setFocusErase,
              radius:focusRadius,setRadius:setFocusRadius}}
            focus={i === 6 ? focus : null}
            setFocus={setFocus}
          />
        );
      case 3: {
        const launch=<div className="flashLaunch">
          <button className="quickFlash" onClick={()=>startFlash()}>
            <Zap size={17} fill="currentColor"/>แฟลช AI
          </button>
        </div>;
        const strength=slider(["aiAmount","ความแรงแฟลช AI",0],a,change);
        const aiButton=a.aiFlash ? <div className="aiLayer">
          {flashActions}
          {strength}
        </div> : launch;
        return aiButton;
      }
      case 8:
        return <div className="cubeTools">
          <div className="flashActions">
            <button className="outline" onClick={() => document.getElementById("cube")!.click()}>นำเข้า .cube</button>
            <button className="outline" onClick={() => exportLook()}>ส่งออกโทน .cube</button>
          </div>
          <input hidden id="cube" type="file" multiple accept=".cube,.CUBE,text/plain,application/octet-stream"
            onChange={async e => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              let first = "", good = 0, error = "";
              for (const f of files) {
                try {
                  const item = await readCube(f);
                  let i=1;
                  while (await db.luts.get(item.name))
                    item.name = f.name.replace(/\.cube$/i,"")+" ("+(++i)+").cube";
                  await db.luts.add(item);
                  first ||= item.name;
                  good++;
                } catch (err) { error = f.name+" · "+err.message; }
              }
              if (good) {
                L(await db.luts.toArray());
                change({lut:first, intensity:100});
              }
              notify("นำเข้า "+good+"/"+files.length+" ไฟล์ "+error);
            }}/>
          <select aria-label="เลือก LUT" className="full" value={a.lut || ""}
            onChange={e=>change({lut:e.target.value})}>
            <option value="">ต้นฉบับ</option>
            {luts.map(l=><option key={l.name} value={l.name}>{l.name} · {l.n}³</option>)}
          </select>
          {lut && slider(["intensity","ความเข้ม",0])}
          <p>นำเข้าได้หลายไฟล์ · ส่งออกสีและแสง 33³ รวม LUT ที่เลือก ยกเว้นมาสก์และเอฟเฟกต์เฉพาะพื้นที่</p>
          <p>Lightroom Classic รุ่นที่รองรับ ให้เลือก Import Profiles ใน Profile Browser</p>
        </div>;
    }
  }
  function autoFeatherSlider() {
    return (
      m?.ai && slider(["autoFeather", "ขอบฟุ้งมาสก์อัตโนมัติ", 0], m, updateMask)
    );
  }
  function maskPanel() {
    if (picker)
      return (
        <>
          <strong>{picker.label} · เลือกคน</strong>
          {faceChoices(picker.faces, -1, (i) =>
            createFeature(picker.label, picker.faces[i]),
          )}
          <button className="outline full" onClick={() => setPicker(null)}>
            ย้อนกลับ
          </button>
        </>
      );
    const gradient =
      maskShape && maskShape.kind === brush.kind ? maskShape : null;
    return (
      <>
        {(choosing || !m) && (
          <div className="autoMasks">
            <button onClick={() => scan("เลือกใบหน้า")}>
              <ScanFace />
              เลือกใบหน้า
            </button>
            <button onClick={() => scan("เลือกริมฝีปาก")}>
              <Smile />
              เลือกริมฝีปาก
            </button>
            {[
              ["people", "เลือกคน", UserRound],
              ["subject", "เลือกตัวแบบ", ScanLine],
              ["sky", "เลือกท้องฟ้า", Cloud],
              ["background", "เลือกพื้นหลัง", Wallpaper],
            ].map(([kind, label, Icon]: any) => (
              <button key={kind} onClick={() => autoMask(kind, label)}>
                <Icon />
                {label}
              </button>
            ))}
          </div>
        )}
        {choosing || !m ? (
          <>
            <div className="autoMasks">
              {["linear", "radial"].map((kind, i) => (
                <button
                  key={kind}
                  onClick={() => {
                    I(a.masks.length);
                    K({ ...brush, kind, erase: false, soft: 80, flow: 100 });
                    change({
                      masks: [
                        ...a.masks,
                        {
                          opacity: 100,
                          strokes: [
                            {
                              ...brush,
                              kind,
                              erase: false,
                              flow: 100,
                              soft: 80,
                              frame: geometryOf(a),
                              points: i
                                ? [
                                    [0.5, 0.5],
                                    [0.75, 0.75],
                                  ]
                                : [
                                    [0.5, 0.32],
                                    [0.5, 0.68],
                                  ],
                            },
                          ],
                        },
                      ],
                    });
                    showPanel("brush");
                  }}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="2" style={{flexShrink:0}}>
                    {i ? <>
                      <defs><radialGradient id="maskRadial">
                        <stop stopColor="currentColor"/>
                        <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
                      </radialGradient></defs>
                      <circle cx="12" cy="12" r="10" fill="url(#maskRadial)"/>
                    </> : <>
                      <defs><linearGradient id="maskLinear" x2="0" y2="1">
                        <stop stopColor="currentColor"/>
                        <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
                      </linearGradient></defs>
                      <rect x="3" y="3" width="18" height="18" rx="2" fill="url(#maskLinear)"/>
                    </>}
                  </svg>
                  {i ? "เกรเดียนท์แบบวงกลม" : "เกรเดียนท์แบบตรง"}
                </button>
              ))}
            </div>
            <div className="maskCreateActions">
              <button className="outline" disabled={!!detect}
                onClick={()=>autoMask("smartSubject","AI เลือกตัวแบบ")}>
                <Sparkles size={18}/>AI เลือกตัวแบบ
              </button>
            <button
              className="outline"
              onClick={() => {
                I(a.masks.length);
                change({ masks: [...a.masks, { strokes: [], opacity: 100 }] });
                K({ ...brush, kind: "brush", erase: false });
                showPanel("brush");
              }}
            >
              <Brush />
              สร้างมาสก์
            </button>
            </div>
          </>
        ) : panel === "brush" ? (
          <>
            {[
              ["radius", "ขนาดแปรง", 1],
              [
                "soft",
                m.ai && brush.kind === "brush" ? "ขอบฟุ้งแปรง" : "ขอบฟุ้ง",
                0,
              ],
              ["flow", gradient ? "ความเข้มเกรเดียนท์" : "ความเข้มแปรง", 1],
            ]
              .slice(brush.kind === "brush" ? 0 : 1)
              .map((s) =>
                slider(s, gradient || brush, (p, g) => {
                  K({ ...brush, ...p });
                  if (gradient)
                    updateMask(
                      {
                        strokes: m.strokes.map((stroke) =>
                          stroke === gradient ? { ...stroke, ...p } : stroke,
                        ),
                      },
                      g,
                    );
                }),
              )}
            {autoFeatherSlider()}
          </>
        ) : panel === "opacity" ? (
          <>
            {slider(["opacity", "ความทึบ", 0], m, updateMask)}
            {autoFeatherSlider()}
          </>
        ) : (
          <>
          {panel==="สี" && <ColorActions mono={m.mono} toggle={()=>{showMaskOverlay(false);updateMask({mono:+!m.mono})}} grade={()=>openMaskColor(true)} mix={()=>openMaskColor(false)}/>}
          {maskGroups
            .find(([name]) => name === panel)?.[2]
            .map((s) => slider([...s], m, updateMask))}
          </>
        )}
      </>
    );
  }
  const maskName = m?.customName || (m?.name || "มาสก์") + " " + (maskIndex + 1);
  function removeMask() {
    change({ masks: a.masks.filter((_, i) => i !== maskIndex) });
    I(Math.max(0, maskIndex - 1));
    showPanel();
  }
  function duplicateMask(inverse = false) {
    const copy = {
      ...m,
      customName: maskName + (inverse ? " กลับด้าน" : " สำเนา"),
      invert: inverse ? !m.invert : m.invert,
    };
    I(a.masks.length);
    change({ masks: [...a.masks, copy] });
    showPanel();
  }
  function editMaskShape() {
    if (!maskShape) return refine(false);
    if (m.hidden) updateMask({ hidden: false });
    K({ ...brush, kind: maskShape.kind, erase: false });
    showPanel("brush");
  }
  function refine(erase) {
    if (m.hidden) updateMask({ hidden: false });
    K({ ...brush, erase, kind: "brush" });
    showPanel("brush");
  }
  function presetAlbums() {
    return Array.from(new Set<string>(saved.map(p => p.album).filter(Boolean)));
  }
  function copyPresetData(data) {
            setCopied(data);
            try {
              sessionStorage.removeItem("studioPreset");
              sessionStorage.setItem(
                "studioPreset",
                JSON.stringify(data, (_, v) =>
                  ArrayBuffer.isView(v) ? Array.from(v as any) : v,
                ),
              );
            } catch {}
  }
  async function savePreset(original?: any, settings=a, videoAlbum?:string) {
    const result = await ask({
      title: original ? "แก้ไขพรีเซ็ต" : "บันทึกพรีเซ็ต",
      value: original?.name || "",
      label: "ชื่อพรีเซ็ต",
      action: "บันทึก",
      albums: presetAlbums(),
      album:
        original?.album ??
        (videoAlbum?.startsWith("user:") ? videoAlbum.slice(5) : tool === 1 && album.startsWith("user:") ? album.slice(5) : ""),
    });
    if (!result) return;
    const { name, album: group } = result;
    if (saved.some((p) => p.name === name && p.name !== original?.name)) {
      if(clip)await ask({title:"ชื่อนี้ถูกใช้แล้ว",message:"กรุณาเลือกชื่อใหม่",action:"ปิด",cancel:""});
      else notify("ชื่อนี้ถูกใช้แล้ว กรุณาเลือกชื่อใหม่");
      return;
    }
    try {
      await db.transaction("rw", db.presets, async () => {
        if (original && name !== original.name)
          await db.presets.delete(original.name);
        await db.presets.put({
          name,
          album: group,
          ...original?.matchLut?{matchLut:original.matchLut,reference:original.reference}:{},
          settings: original?.settings ?? splitPreset(settings).settings,
        });
      });
      R(await db.presets.toArray());
      if(videoAlbum!==undefined)return group || "";
      if (tool === 1) setAlbum(group ? "user:" + group : "mine");
      else notify("บันทึกพรีเซ็ตแล้ว");
      return true;
    } catch (e) {
      notify(e.message);
    }
  }
  function controls() {
    if (sub === "เคิร์ฟ") return curvePanel();
    if (sub) {
      const col=hues;
      return (
        <>
          <MixerRow mix={mix} select={i=>{H(i);setHighlight(i)}}/>
          {["เฉดสี", "ความอิ่มตัวของสี", "ความสว่าง"].map((n, i) =>
            slider([
              "mixer" + (mix * 3 + i),
              n,
              -100,
              100,
              1,
              [
                col[(mix + 7) % 8] + "," + col[mix] + "," + col[(mix + 1) % 8],
                "#888," + col[mix],
                "black," + col[mix] + ",white",
              ][i],
            ],colorTarget,applyColor),
          )}
        </>
      );
    }
    if (tool === 6)
      return (
        <BeautyPanel
          {...{ a, change, slider, proxy, finding }}
          warpPanel={warping && <div className="warpPanel">
            <div className="lightingChoices">
              {[["move","ลากดัน"],["shrink","ย่อ"],["expand","ขยาย"]].map(([mode,title])=>
                <button key={mode} aria-pressed={warpMode===mode} onClick={()=>setWarpMode(mode)}>{title}</button>)}
            </div>
            {slider(["radius","ขนาดแปรง",2,42],{radius:warpSize},({radius})=>setWarpSize(radius||12))}
            {slider(["power","ความแรงแปรง",1,100],{power:warpPower},({power})=>setWarpPower(power||50))}
            <div className="brushModes">
              <button disabled={!a.warps?.length} onClick={()=>change({warps:a.warps.slice(0,-1)})}>ย้อนรอยล่าสุด</button>


            </div>
          </div>}
          cacheHair={(hairMask) =>
            useEdit.setState(({ a }) => ({ a: { ...a, hairMask } }))
          }
          key={beautyIndex}
          index={beautyIndex}
          skinPanel={
            paintingSkin && (
              <div className="skinEditor">
                {slider(
                  ["radius", "ขนาดแปรง", 1, 100],
                  skinBrush,
                  ({ radius }) =>
                    setBeautySizes((prev) => ({ ...prev, [maskPart]: radius })),
                )}
              </div>
            )
          }
          faces={
            proxy &&
            visibleFaces.length > 1 &&
            faceChoices(visibleFaces.map(i => a.portrait.faces[i]), visibleFaces.indexOf(a.portrait.index), (position) => {
              const i = visibleFaces[position];
              if (i === a.portrait.index || finding || loaded !== pic.id) return;
              const face = a.portrait.faces[i];
              change({ ...switchFace(a,i,beautyFields,beautyKeys), portrait: withBeautyFace(a.portrait, i) });
              focusBeautyFace(face);
            }, !!beautyGroup)
          }
        />
      );
    if (tool === 5)
      return mode && (
        <RetouchPanel
          mode={mode}
          radius={brushSize}
          setRadius={resizeRetouch}
          slider={slider}
          spots={a.spots ?? []}
          index={spotIndex}
          selectSpot={(i) => {
            split(false);
            selectSpot(i);
          }}
          patch={(p, group) => {
            const spots = useEdit.getState().a.spots.slice();
            spots[spotIndex] = { ...spots[spotIndex], ...p };
            change({ spots }, group);
          }}
        />
      );
    if (tool === 1) {
      function originalSettings() {
        if (a.presetBase) return a.presetTarget?.lut?a.presetBase:splitPreset(a.presetBase).settings;
        if (!a.appliedPreset) return splitPreset(a).settings;
        // Older edits only recorded the preset name. Recover from undo history.
        for (let i = past.length - 1; i >= 0; i--)
          if (!past[i].appliedPreset) return splitPreset(past[i]).settings;
        return {};
      }
      function cancelPreset() {
        const { local } = splitPreset(a);
        if(a.presetTarget?.lut){delete local.lut;delete local.intensity}
        delete local.appliedPreset;
        delete local.presetId;
        delete local.presetBase;
        delete local.presetTarget;
        delete local.presetStrength;
        change({ ...defaults, ...originalSettings(), ...local }, false, true);
      }
      const keyOf = (p) => JSON.stringify([p.builtin ? p.group : null, p.name]);
      const selected = (p) =>
        a.presetId ? keyOf(p) === a.presetId : a.appliedPreset === p.name;
      function choosePreset(p) {
        if (selected(p)) return;
        const { local } = splitPreset(a);
        const base=originalSettings();
        if(p.matchLut){
          if(!a.presetTarget?.lut)Object.assign(base,{lut:a.lut,intensity:a.intensity});
          delete local.lut;delete local.intensity;
        }
        change(
          {
            ...defaults,
            ...p.settings,
            ...local,
            presetBase: base,
            presetTarget: p.settings,
            presetStrength: 100,
            presetId: keyOf(p),
            appliedPreset: p.name,
          },
          false,
          true,
        );
      }
      const previewLocal = splitPreset(a).local;
      const collections = { แนะนำ: presets, ...albums };
      const mine = presetAlbums();
      const built = Object.entries(collections).flatMap(([group, items]) =>
        Object.entries(items).map(([name, settings]) => ({
          group,
          name,
          settings,
          builtin: true,
        })),
      );
      const target =
        (a.presetTarget?.lut?a.presetTarget:a.presetTarget && splitPreset(a.presetTarget).settings) ??
        (a.appliedPreset &&
          ([...built, ...saved].find(selected)?.settings ??
            splitPreset(a).settings));
      function adjustStrength({ presetStrength }, group) {
        const base = originalSettings();
        const { local } = splitPreset(a);
        if(target.lut){delete local.lut;delete local.intensity}
        change(
          {
            ...defaults,
            ...blendPreset(base, target, presetStrength),
            ...local,
            presetBase: base,
            presetTarget: target,
            presetStrength,
          },
          group,
          true,
        );
      }
      const items: any[] =
        album === "mine"
            ? saved.filter(p => !p.album)
            : album.startsWith("user:")
              ? saved.filter((p) => p.album === album.slice(5))
              : built.filter((p) => p.group === album);
      return <PresetBrowser
        reset={a.appliedPreset ? <ResetButton name="พรีเซ็ต" reset={cancelPreset}/> : null}
        {...{album,setAlbum,items,saved,mine,luts,selected,keyOf}}
        groups={Object.entries(collections)}
        photo={proxy} fallback={photos[index]?.src ?? pic.src} local={previewLocal}
        exportLook={exportLook} choose={choosePreset} save={savePreset} lutPanel={()=>globalPanel(8)}
        finish={apply=>{
          if (apply && a.appliedPreset && a.presetStrength === 0) cancelPreset();
          if (!apply && presetStart.current) useEdit.setState(presetStart.current);
          select(-1);
        }}
        update={async p=>{
          if (!await ask({title:"อัปเดตพรีเซ็ต",message:p.name,action:"อัปเดต"})) return;
          try {
            await db.presets.put({...p, settings:splitPreset(a).settings});
            R(await db.presets.toArray());
          } catch(e) { notify(e.message); }
        }}
        remove={async p=>{
          if (!await ask({title:"ลบพรีเซ็ต",message:p.name,action:"ลบ"})) return;
          try {
            await db.presets.delete(p.name);
            R(await db.presets.toArray());
            if(items.length===1) setAlbum("yours");
          } catch(e) { notify(e.message); }
        }}
        active={a.appliedPreset && (
            <div className="activePreset">
              {slider(
                ["presetStrength", "จำนวน", 0, 200],
                { presetStrength: a.presetStrength ?? 100 },
                adjustStrength,
              )}
            </div>
          )}
      />;
    }
    if (tool === 2)
      return (
        <CropTools
          expanding={expanding} setExpanding={setExpanding}
          prepare={async()=> {
            const source=a.expansion ?? file;
            if(!a.rotation && !a.mirror)return source;
            const output=await job({file:source,a:{...defaults,rotation:a.rotation,mirror:a.mirror},
              lut:undefined,type:"image/png",quality:1,frame:undefined,preview:false});
            return output.blob;
          }}
          save={async(blob,layout,signal)=>{
            const source=new File([blob],"expanded.jpg",{type:blob.type});
            const decoded=await previews.decode(source,signal);
            let retained=false;
            try {
              const edits=await expandEdits(a,proxy,layout);
              signal.throwIfAborted();
              if(a.lensDepth){
                try{
                  Object.assign(edits,await refocusExpansion({...a,...edits},decoded.proxy,signal));
                }catch{
                  signal.throwIfAborted();
                  // Keep the paid result and retry local detection on reopening.
                  edits.lensDepth.fullFrame=false;
                }
              }
              signal.throwIfAborted();
              if(loaded!==pic.id || !cropStart.current)return;
              const previous=cropStart.current;
              cropStart.current=null;
              setExpanded({source,image:decoded.proxy});
              retained=true;
              useEdit.setState(previous);
              change({...a,...edits,expansion:source,x:50,y:50,crop:100,ratio:0,
                angle:0,rotation:0,mirror:false,cropLabel:"",cropSource:"",expand:false},false,true);
              select(-1);
              notify(edits.lensDepth?.fullFrame===false ? "ขยายแล้ว · ตรวจระยะเบลอใหม่ไม่สำเร็จ" : "ขยายแล้ว");
            }finally{if(!retained)decoded.proxy.close()}
          }}
          {...{ a, change, locked, canvas, shape, setShape, proxy, slider, notify }}
          cancel={() => select(-1)}
          done={() => {
            cropStart.current = null;
            select(-1);
          }}
        />
      );
    if (tool === 3) return maskPanel();
    if (tool === 4) return grade();
    // Mobile CSS shows one panel. Avoid mounting the hidden sliders and
    // generating their effect thumbnails on every input event.
    return groups.map(([name, Icon]: any, i) => singlePanel && tab!==i ? null : (
      <section key={i} className={tab === i ? "current" : ""}>
        <button
          className="heading"
          onClick={() => {

            if (dirtySurface) applySurface();
            if (!opens.includes(i)) {
              G(i);
              setSecondary(true);
              collapse(false);
            }
            O(opens.includes(i) ? opens.filter((j) => j !== i) : [...opens.filter(j=>j!==5), i]);
          }}
        >
          <Icon />
          {name}
          {opens.includes(i) ? <ChevronDown /> : <ChevronRight />}
        </button>
        <div className={opens.includes(i) ? "body" : "body closed"}>
          {globalPanel(i)}
        </div>
      </section>
    ));
  }
  const [retouchPressed,setRetouchPressed]=state(false);
  const retouchPressTimer=useRef(0);
  const retouching = tool === 5 && !!mode && !before;
  function swipeControls(down: boolean) {
    if (document.querySelector("main [data-closing]")) return;
    if (down) {
      const gallery = tool === -1;
      const selector = gallery ? "article > .viewport" : collapsed ? ".tabs" : "aside";
      const layer = document.querySelector<HTMLElement>("main > " + selector);
      if (!layer?.offsetHeight) return;
      return pullPreviewLayer(layer, gallery, () => {
        if (gallery) goGallery();
        else if (collapsed) select(-1);
        else closeAdjustmentPanel();
      });
    }
    if (tool === -1) {
      resumePanel.current = false;
      select(0);
    } else if (collapsed) {
      setSecondary(true);
      collapse(false);
    }
  }
  const gestures = usePhotoGestures({
    onVertical: (tool === 0 || tool === -1) && !sub && !clean && !compare &&
      !busy && !library && !detect && !focus && !editingSurface &&
      matchMedia("(max-width:760px)").matches ? swipeControls : undefined,
    zoom,
    offset,
    commit: (z, o) => {
      if (beautyVisit.current) beautyVisit.current.pending = false;
      setZoom(z);
      setOffset(o);
    },
    step,
    adjacent:
      !busy && ordered.length > 1
        ? (i) => {
            const next=ordered[(ordered.findIndex(p=>p.id===pic.id)+i+ordered.length)%ordered.length];
            return next.video ? null : next.src;
          }
        : null,
    before: V,
    brushMode: tool === 5 && !!mode,
    enabled:
      !transformingSurface &&
      !editingSurface &&
      !warping && !paintingFocus &&
      !paintingSkin &&
      tool !== 3 &&
      !inCurve &&
      !cropping,
  });
  function clearStroke() {
    stroke.current = null;
    previewSpot(null);
    showSpotLens(null);
  }
  effect(() => {
    clearStroke();
    setRetouchPressed(false);
    setPinching(false);
    return ()=>clearTimeout(retouchPressTimer.current);
  }, [tool, pic.id, mode]);
  function paint(e, start) {
    if (transformingSurface) return surfaceDrag(e, start);
    if (warping || paintingFocus || paintingSkin || paintingSurface) return;
    if (start) {
      gestures.down(e);
    } else gestures.move(e);
    if (!retouching || e.button > 0) return;
    if (gestures.multi()) {
      if (start) {
        clearTimeout(retouchPressTimer.current);
        setRetouchPressed(false);
        clearStroke();
        setPinching(true);
      }
      return;
    }
    // Allow a second fingertip to land without flashing the menus off.
    if (start && e.pointerType==="touch") {
      retouchPressTimer.current=window.setTimeout(()=>setRetouchPressed(true),70);
    } else if(start || stroke.current && !retouchPressed) {
      clearTimeout(retouchPressTimer.current);
      setRetouchPressed(true);
    }
    if (selectedSpot || (!start && !stroke.current)) return;
    const p = pos(e);
    move(p);
    showSpotLens(p);
    if (start) {
      const box = e.currentTarget.getBoundingClientRect();
      const near =
        source &&
        Math.hypot(
          (source[0] - p[0]) * box.width,
          (source[1] - p[1]) * box.height,
        ) <= Math.max(14, (radius * Math.min(box.width, box.height)) / 200);
      stroke.current =
        mode !== "remove" && (!source || near)
          ? { sample: p }
          : {
              from: source || p,
              to: p,
              path: [p],
              radius,
              mode,
              soft: 50,
              strength: 100,
              frame: geometryOf(a),
            };
    } else {
      const t = stroke.current;
      stroke.current = t.sample
        ? { sample: p }
        : { ...t, path: [...t.path, p] };
    }
    previewSpot(stroke.current);
  }
  function release(e) {
    if (transformingSurface) {
      const d = dragSurface.current;
      if (d?.points.delete(e.pointerId) && !d.points.size)
        endSurfaceGesture();
      return;
    }
    if (warping || paintingFocus || paintingSkin || paintingSurface) return;
    gestures.up(e);
    clearTimeout(retouchPressTimer.current);
    if (!retouching) return;
    if (!gestures.multi()) {
      setRetouchPressed(false);
      setPinching(false);
    }
    const t = stroke.current;
    if (!t) return;
    if (e.type === "pointerup") {
      lastPath.current = t.path ?? null;
      if (t.sample) setSource(t.sample);
      else change({ spots: [...(useEdit.getState().a.spots || []), t] });
    }
    clearStroke();
  }
  const refreshThumb = useRef<null | (() => void)>(null);
  effect(() => {
    document.querySelector("aside")?.scrollTo(0, 0);
  }, [sub, tool]);
  async function removePhotos(items) {
    const drafts = items.filter(p=>p.draft).map(p=>p.draft);
    const ids = new Set<string>(items.filter(p=>!p.draft).map(item => item.id));
    if(quickFlash && ids.has(quickFlash.id)){
      notify("กรุณารอให้แฟลชเสร็จหรือยกเลิกก่อนลบรูปนี้");
      return;
    }
    if (!items.length || !(await ask({
      title: "ลบออกจากคลัง",
      message: items.length===1&&items[0].video?"ลบวิดีโอนี้และประวัติการแก้ไขออกจาก StudioBN หรือไม่? ไฟล์ต้นฉบับในเครื่องจะยังอยู่":drafts.length ? `ลบแบบร่างต่อภาพ ${drafts.length} รายการ${ids.size?" และรูป "+ids.size+" รูป":""} พร้อมข้อมูลการแก้ไขหรือไม่?` : (library ? "ลบรูปที่เลือก " + ids.size + " รูป" : "ลบรูปนี้") +
        "และประวัติการแต่งออกจาก StudioBN หรือไม่? ไฟล์ต้นฉบับในเครื่องจะยังอยู่",
      action: "ลบ",
      cancel: "ยกเลิก",
      destructive: true,
    }))) return;
    try {
      if(drafts.length)await deleteDrafts(drafts);
      if(!ids.size)return true;
      await preserveDraftSources(ids,storedFile);
      if (ids.has(loaded)) pendingSave.current?.();
      await db.transaction("rw", db.photos, db.files, db.edits, async () => {
        for(const item of items.filter(p=>p.video))
          await db.files.where(":id").between([item.id,0],[item.id,Infinity]).delete();
        for (const table of [db.photos, db.files, db.edits])
          await table.bulkDelete([...ids]);
      });
      P(prev => prev.filter(photo => !ids.has(photo.id)));
      items.forEach(photo => URL.revokeObjectURL(photo.src));
      if (ids.has(loaded)) {
        loaded = null;
        detected.current = null;
        lastSave.current = null;
        releaseMedia(originalProxy);
        originalProxy = file = null;
        if (!library) goGallery();
      }
      return true;
    } catch (error) {
      notify(error.message);
    }
  }
  async function updateBackgroundThumb(record,blob){
    // A full-strength colour flash is the new base. Render the other edits
    // on a thumbnail in a worker, without borrowing the active WebGL canvas.
    const settings={...record.a,aiFlash:null,aiAmount:0};
    const thumb=await job({file:blob,a:settings,lut:luts.find(l=>l.name===settings.lut),
      mode:"flashThumb",preview:true,type:"image/jpeg",quality:.88});
    const patch={previewThumb:await thumb.blob.arrayBuffer(),aspect:thumb.width/thumb.height,edited:true};
    if(await updatePhoto(record.id,patch)){
      const src=URL.createObjectURL(thumb.blob);
      P(list=>list.map(row=>row.id===record.id?{...row,...patch,src}:row));
      const previous=photos.find(row=>row.id===record.id)?.src;
      if(previous)URL.revokeObjectURL(previous);
    }
  }
  function goGallery() {
    rememberPhoto();
    pendingSave.current?.();
    P((prev) =>
      prev.map((p) =>
        p.id === loaded
          ? { ...p, edited: indicators(committed).tools.some(Boolean) }
          : p,
      ),
    );
    select(-1);
    fit();
    setLibrary(true);
  }
  effect(() => {
    if (waitingExpansion || sliding || !loaded || loaded !== pic.id || !proxy || tool === 2 || (a.aiFlash && a.aiAmount && !blended)) return;
    const id = pic.id;
    let cancelled = false;
    const capture = (flush = false) => {
      try {
        if (document.hidden || loaded !== id || !proxy || (!library && (before || tool === 3)))
          return;
        if (library) {
          draw ??= renderer(canvas.current, true);
          draw(blended ?? proxy, a, lut);
        }
        const c = canvas.current,
          t = document.createElement("canvas"),
          k = Math.min(1, 400 / Math.max(c.width, c.height));
        t.width = Math.max(1, Math.round(c.width * k));
        t.height = Math.max(1, Math.round(c.height * k));
        t.getContext("2d")!.drawImage(c, 0, 0, t.width, t.height);
        t.toBlob(
          async (previewThumb) => {
            if (!previewThumb || (cancelled && !flush)) return;
            const patch = {
              previewThumb: await previewThumb.arrayBuffer(),
              aspect: t.width / t.height,
            };
            try {
              if (await updatePhoto(id, patch)) {
                const src = URL.createObjectURL(previewThumb);
                P((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, ...patch, src } : p)),
                );
                const old = photos.find((p) => p.id === id)?.src;
                if (old) URL.revokeObjectURL(old);
              }
            } catch (e) {
              notify(e.message);
            }
          },
          "image/jpeg",
          0.88,
        );
      } catch (e) {
        notify(e.message);
      }
    };
    const frame = window.setTimeout(capture, library ? 0 : 800);
    refreshThumb.current = () => {
      clearTimeout(frame);
      capture(true);
    };
    return () => {
      refreshThumb.current = null;
      cancelled = true;
      clearTimeout(frame);
    };
  }, [library, a, pic, tool, before, cropping, sliding, version, blended, waitingExpansion, proxy]);
  const add = () => input.current?.click();
  const resetPhoto = async () => {
    if (
      !(await ask({
        title: "รีเซ็ตทั้งหมด",
        message: "รีเซ็ตการปรับแต่งทั้งหมดของไฟล์นี้กลับเป็นค่าเริ่มต้นหรือไม่?",
      }))
    )
      return;
    change(defaults, false, true);
    fit();
    I(0);
    V(false);
  };
  const sizingBox =
    sizingBrush &&
    (warping || paintingSurface ||
      paintingSkin ||
      retouching ||
      (masking && panel === "brush"))
      ? canvas.current?.getBoundingClientRect()
      : null;
  const diameter = sizingBox
    ? (Math.min(sizingBox.width, sizingBox.height) *
        (warping ? 2*warpSize/zoom : paintingSurface
          ? surfaceBrush.radius
          : paintingSkin
            ? skinBrush.radius / zoom
            : retouching
              ? radius
              : brush.radius)) /
      100
    : 0;
  const maskBrushOpen = (tool===5 && !!mode) || (maskSheet && panel==="brush") || paintingFocus || paintingSkin || paintingSurface;
  const foldControls = {folded:maskFolded,onFold:()=>setMaskFolded(v=>!v)};
  const warpPoint=warping && pending?.warp && pending.points.at(-1);
  const warpBox=warpPoint && canvas.current?.getBoundingClientRect();
  const versions =
    historyMenu === "versions" ? [...past, a, ...future.slice().reverse()] : [];
  return (
    <main
      data-idle={tool === -1 || undefined}
      data-expanding={tool===2 && expanding || undefined}
      data-before={before || undefined}
      data-mask-brush={maskBrushOpen || undefined}
      data-mask-folded={maskBrushOpen && maskFolded || undefined}
      data-clean={clean || cinema || undefined} data-cinema={cinema||undefined}
      onPointerDownCapture={(e) => {
        const target = e.target as Element;
        if(historyMenu && !target.closest(".historyPanel,.historyToggle")) showHistory("");
        if (!target.closest('.split,[title="เปรียบเทียบแบบเลื่อน"]')) {
          split(false);
          V(false);
        }
        const last = pendingTap.current;
        cancelTap();
        tap.current = null;
        if (
          transformingSurface ||
          warping || paintingFocus || paintingSurface ||
          tool !== 0 ||
          sub ||
          focus ||
          !target.matches(".viewport, .viewport > canvas")
        )
          return;
        tap.current = e.isPrimary
          ? {
              x: e.clientX,
              y: e.clientY,
              t: performance.now(),
              double:
                last && Math.hypot(last.x - e.clientX, last.y - e.clientY) < 36,
            }
          : null;
      }}
      onPointerMoveCapture={(e) => {
        const p = tap.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6)
          tap.current = null;
      }}
      onPointerCancelCapture={() => (tap.current = null)}
      onPointerUpCapture={(e) => {
        const p = tap.current;
        tap.current = null;
        if (!p || performance.now() - p.t >= 250) return;
        if (p.double) {
          cyclePreviewZoom();
          return;
        }
        pendingTap.current = {
          x: p.x,
          y: p.y,
          timer: window.setTimeout(() => {
            pendingTap.current = null;
            hide((v) => !v);
          }, 300),
        };
      }}
      data-presets={tool === 1 || undefined}
      data-retouch={tool === 5 || undefined}
      data-sizing={(tool === 5 && sizingBrush) || undefined}
      data-library={library || undefined}
      data-focus-stroke={(retouching && retouchPressed) || (paintingFocus || paintingSkin || editingMask || paintingSurface) && !!pending || undefined}
      data-focus-panel={focusActive || undefined}
      data-lens={blurPanel || undefined}
      data-moving-surface={movingSurface || undefined}
      data-moving-mask={!!movingMask || undefined}
      data-beauty={tool === 6 || undefined}
      data-overlay-controls={
        (!tool && !sub) || tool === 3 || tool === 5 || tool === 6 || undefined
      }
      data-secondary={
        editingSheet || tool === 5 || tool === 6 || focusActive || maskSheet || !!sub || tool === 4 || undefined
      }
      data-mixer={inMixer || undefined}
      data-editing={(!tool && !sub) || undefined}
      className={
        tool === 4
          ? turning
            ? "gradeMode turning"
            : "gradeMode"
          : inCurve
            ? "curveMode"
            : tool === 3
              ? "maskMode"
              : tool === 2
                ? "cropMode"
                : !tool && !sub && collapsed
                  ? "folded"
                  : ""
      }
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (library) importFiles([...e.dataTransfer.files]);
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept="image/*,video/*,.mov,.m4v,.webm"
        onChange={(e) => {
          importFiles(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {turning && tool === 4 && (
        <div className="gradeBadge">
          {zoneNames[zone]} ·{" "}
          {
            [
              "แดง",
              "ส้ม",
              "เหลือง",
              "เขียวอ่อน",
              "เขียว",
              "เขียวอมฟ้า",
              "ฟ้า",
              "น้ำเงินอ่อน",
              "น้ำเงิน",
              "ม่วง",
              "ม่วงแดง",
              "ชมพู",
            ][Math.round((a["grade" + zone * 3] || 0) / 30) % 12]
          }
          {" · "}เฉดสี {a["grade" + zone * 3] || 0}°　ความอิ่มสี{" "}
          {a["grade" + (zone * 3 + 1)] || 0}
        </div>
      )}
      <header className="editorHead">
        <button
          className="backToLibrary"
          aria-label="คลังภาพ"
          title="กลับไปคลังภาพ"
          onClick={goGallery}
        >
          <ChevronLeft />
        </button>
        <span className="filename">{pic.name}</span>
        <div className="editorActions">
          <button
            className="historyToggle"
            aria-label="ประวัติการแก้ไข"
            aria-expanded={!!historyMenu}
            onClick={() => {
              selectSpot(-1);
              showHistory(historyMenu ? "" : "actions");
            }}
          >
            <Undo2 />
          </button>
          <button aria-label="ส่งออก" title="ส่งออก" onClick={exportMedia}>
            <Share />
          </button>
          <button
            aria-label="ดาวน์โหลด"
            title="ดาวน์โหลด"
            onClick={() => D("แชร์ภาพ")}
          >
            <Download />
          </button>
          {icon(
            SplitSquareHorizontal,
            "เปรียบเทียบแบบเลื่อน",
            () => {
              V(false);
              setAxis(false);split(verticalCompare||!compare);
            },
            compare,
          )}
          <button
            aria-label="เพิ่มเติม"
            aria-expanded={more}
            onClick={() => setMore(true)}
          >
            <Ellipsis />
          </button>
          {zoom > 1 && (
            <button className="resetZoom" aria-label="พอดีจอ" title="พอดีจอ" onClick={fit}>
              <Scan />
            </button>
          )}
        </div>
      </header>
      {historyMenu && (
        <div
          className="historyBackdrop"
        >
          <div
            role="group"
            aria-label="ประวัติการแก้ไข"
            className="historyPanel"
            onClick={(e) => e.stopPropagation()}
          >
            {historyMenu === "actions" ? (
              <>
                <div className="historySteps">
                  {icon(Undo2, "ย้อนกลับ", () => undo(), false, !past.length)}
                  {icon(
                    Redo2,
                    "ทำซ้ำ",
                    () => undo(false),
                    false,
                    !future.length,
                  )}
                </div>
                <button
                  onClick={() => {
                    showHistory("");
                    resetPhoto();
                  }}
                >
                  <RotateCcw />
                  รีเซ็ต
                </button>
                <button onClick={() => showHistory("versions")}>
                  <History />
                  เวอร์ชัน
                </button>
              </>
            ) : (
              <>
                <button onClick={() => showHistory("actions")}>
                  <ChevronLeft />
                  เวอร์ชัน
                </button>
                <small className="historyLimit">ย้อนกลับได้ {past.length} ขั้น<br/>สูงสุด {historySteps} ขั้น<br/>รวมไม่เกิน {historyMB} MB</small>
                {versions
                  .map((v, i) => (
                    <button
                      key={i}
                      aria-current={i === past.length}
                      onClick={() => {
                        useEdit.setState({
                          a: v,
                          past: versions.slice(0, i),
                          future: versions.slice(i + 1).reverse(),
                        });
                        showHistory("");
                        fit();
                      }}
                    >
                      {i === past.length && <Check />}{" "}
                      {i === 0 ? (indicators(v).tools.some(Boolean) ? "เก่าสุด" : "เริ่มต้น") : "ครั้งที่ " + i}
                    </button>
                  ))
                  .reverse()}
              </>
            )}
          </div>
        </div>
      )}
      {dialog}
      {maskMenu && m && tool === 3 && (
        <div className="moreBackdrop" onClick={() => setMaskMenu(false)}>
          <div
            ref={maskOptionsRef}
            className="morePanel maskOptions"
            role="group"
            aria-label="ตัวเลือกมาสก์"
          >
            <button
              autoFocus
              onClick={() => {
                showPanel();
                updateMask({ hidden: !m.hidden });
              }}
            >
              {m.hidden ? <Eye /> : <EyeOff />}
              {m.hidden ? "แสดง" : "ซ่อน"}
            </button>
            <button
              onClick={async () => {
                const answer = await ask({
                  title: "เปลี่ยนชื่อมาสก์",
                  label: "ชื่อมาสก์",
                  value: maskName,
                  action: "บันทึก",
                });
                if (answer) updateMask({ customName: answer.name });
              }}
            >
              <Pencil />
              เปลี่ยนชื่อ
            </button>
            <button onClick={() => showPanel("opacity")}>
              <Blend /> ความทึบของมาสก์
            </button>
            <button onClick={() => duplicateMask()}>
              <Copy />
              ทำซ้ำ
            </button>
            <button onClick={() => updateMask({ invert: !m.invert })}>
              <Blend />
              กลับ “{maskName}”
            </button>
            <button onClick={() => duplicateMask(true)}>
              <CopyPlus />
              ทำซ้ำและกลับ “{maskName}”
            </button>
            <button onClick={removeMask}>
              <Trash2 />
              ลบ
            </button>
          </div>
        </div>
      )}
      {quickFlash && <QuickFlash confirmRetry={()=>confirmFlash(!!quickFlash.edit.a.aiFlash)} dialog={flashStatus} name={quickFlash.name}
        minimize={()=>{if(loaded===quickFlash.id && !library)goGallery()}}
        close={success=>{
          if(success && (library || loaded!==quickFlash.id))notify("เพิ่มแฟลชแล้ว · "+quickFlash.name);
          setQuickFlash(null);
        }} save={async (blob,provider)=>{
          const bitmap=await createImageBitmap(blob);
          let retained=false;
          try{
            const grid={format:"flash-color",data:await blob.arrayBuffer()};
            // The editor may now be showing a different photo. Only the
            // captured photo is locked while its generation is running.
            const current=quickFlash.edit;
            const record={
              id:quickFlash.id,
              a:{...current.a,aiFlash:grid,aiFlashProvider:provider,aiLightOnly:false,aiAmount:100,aiLast:100},
              past:appendHistory(current.past,current.a),future:[]
            };
            await persistEdit(record).catch(error=>{throw Error(storageError(error))});
            if(loaded!==quickFlash.id){
              // A thumbnail failure must never trigger a second paid request.
              await updateBackgroundThumb(record,blob).catch(()=>{
                P(list=>list.map(row=>row.id===quickFlash.id?{...row,edited:true}:row));
              });
              return true;
            }
            setAiPreview({blob:grid,image:bitmap});
            retained=true;
            lastSave.current=record;
            snapshot=false;
            useEdit.setState({a:record.a,past:record.past,future:record.future});
            return true;
          }finally{if(!retained)bitmap.close()}
        }}
        prepare={async signal=>{
          if(proxy && loaded===quickFlash.id){
            try{return await flashInput(proxy)}
            catch{signal.throwIfAborted()}
          }
          const worker=createPhotoWorker();
          const stop=()=>worker.terminate();
          signal.addEventListener("abort",stop,{once:true});
          try{
            const settings={...defaults,expansion:quickFlash.edit.a.expansion};
            const source=loaded===quickFlash.id ? file : await storedFile(quickFlash.id);
            signal.throwIfAborted();
            const output=await job({file:source,a:settings,lut:luts.find(l=>l.name===settings.lut),
              type:"image/jpeg",quality:.93,mode:"quickFlash"},worker);
            return output.blob;
          }finally{signal.removeEventListener("abort",stop);stop()}
        }}/>}
      {toolkit.popup}
      {cinema&&<button className="uxExit" aria-label="ออกจากพรีวิวเต็มจอ" onClick={()=>full(false)} onKeyDown={e=>{if(e.key==="Escape")full(false)}}/>}
      {monitor && !library && !cinema && <output id="photoMeter">กำลังวัดเวลาเรนเดอร์</output>}
      {more && (
        <div className="moreBackdrop" onClick={() => setMore(false)}>
          <div className="morePanel" role="group" aria-label="เพิ่มเติม">
            <UXActions tools={toolkit} full={()=>{split(false);full(true)}} vertical={verticalCompare} flip={()=>{V(false);setAxis(!verticalCompare);split(true)}}/>
            <button disabled={!file||!proxy||!!busy||!!detect} onClick={()=>savePreset()}>
              <Save/> บันทึกพรีเซ็ต
            </button>
            <button
              autoFocus
              onClick={() => {
                copyDialog(true);
              }}
            >
              <Copy />
              คัดลอกพรีเซ็ต
            </button>
            <button disabled={!copied} onClick={pastePreset}>
              <ClipboardPaste />
              วางพรีเซ็ต
            </button>
            <button
              disabled={!file || !proxy}
              onClick={() => {
                ask({
                  title: "รายละเอียดรูป",
                  action: "ปิด",
                  cancel: "",
                  content: (
                    <PhotoDetails file={file} pic={pic} width={proxy.width} height={proxy.height} />
                  ),
                });
              }}
            >
              <Info />
              รายละเอียดรูป
            </button>
            <button onClick={()=>{setMonitor(!monitor);reload(v=>v+1)}}>
              <Info/>{monitor?"ซ่อน Perf":"แสดง Perf Monitor"}
            </button>
            <button className="deleteCurrent" disabled={!file || !!busy || !!detect}
              onClick={() => {
                const current = photos.find(photo => photo.id === pic.id);
                if (current) void removePhotos([current]);
              }}>
              <Trash2 /> ลบ
            </button>
          </div>
        </div>
      )}
      {(lost || slow) && (
        <button className="recoverApp" onClick={() => location.reload()}>
          <RefreshCw />
          {lost ? "ภาพขัดข้อง · " : ""}รีเฟรช
        </button>
      )}
      {!inMixer && <nav>
        {toolkit.order.map((i) => {
          const [name, Icon]: any = tools[i];
          return (
            <button
              key={i}
              title={name}
              aria-label={name}
              data-favorite={toolkit.star(i)||undefined} data-edited={marks.tools[i]}
              className={tool === i ? "selected" : ""}
              onClick={() => {
                if (i === 0 && tool === 0 && collapsed && matchMedia("(max-width:760px)").matches) {
                  swipeControls(true)?.finish(true,true);
                  return;
                }
                select(tool === i ? -1 : i);
              }}
            >
              <Icon />
              <span>{name}</span>
            </button>
          );
        })}
      </nav>}
      {tool === 5 && sizingBrush && (
        <div className="rtSize">ขนาด {brushSize}</div>
      )}
      {warpBox && <i className="brushRing sizePreview" aria-hidden="true" style={{
        width:Math.min(warpBox.width,warpBox.height)*pending.radius*.02,
        left:warpBox.left+warpBox.width*warpPoint[0],
        top:warpBox.top+warpBox.height*warpPoint[1],
        background:"transparent",
      }}/>}
      {diameter > 0 && !(retouching && (targetSpot || source)) && (
        <i
          className="brushRing sizePreview"
          aria-hidden="true"
          style={{ width: diameter }}
        />
      )}
      <article>
        <div
          onPointerDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !retouching &&
              !compare &&
              canvas.current &&
              !busy
            )
              gestures.down(e, canvas.current);
          }}
          {...handlers}
          className={cropping ? "viewport framing" : "viewport"}
        >
          <canvas
            ref={canvas}
            style={{
              transform: `translate(${offset[0] * (zoom - 1) * 50}%,${offset[1] * (zoom - 1) * 50}%) scale(${zoom})`,
              cursor: transformingSurface
                ? "move"
                : warping || paintingFocus || paintingSurface || paintingSkin || tool === 3 || tool === 5
                  ? "crosshair"
                  : zoom > 1
                    ? "grab"
                    : "zoom-in",
            }}
            onPointerDown={(e) => {
              paint(e, true);
            }}
            onPointerMove={(e) => {
              paint(e, false);
            }}
            onPointerUp={tool === 3 ? undefined : release}
            onPointerCancel={tool === 3 ? undefined : release}
            onLostPointerCapture={tool === 3 ? undefined : release}
            onDoubleClick={() =>
              !warping && !paintingFocus && (tool !== 0 || !!sub || !!focus) &&
              !inCurve &&
              tool !== 3 &&
              tool !== 5 &&
              tool !== 6 &&
              cyclePreviewZoom()
            }
          />
          {(compare || (cropping && !expanding) || (retouching && !pinching)) &&
            !before && (
              <Stage
                {...{
                  canvas,
                  photo: proxy, originalPhoto: originalProxy,
                  a,
                  compare, verticalCompare,
                  cropping,
                  orientInStage,
                  source: selectedSpot || (sizingBrush && targetSpot) ? null : (draft?.sample ?? source),
                  change,
                  locked,
                  zoom,
                  offset,

                  brush: {
                    cursor: draft?.path ? cursor : null,
                    radius,
                    spot: sizingBrush ? targetSpot : selectedSpot,
                  },
                }}
              />
            )}
          {masking &&
            hasSelectedMask &&
            maskShape &&
            !m.hidden &&
            (panel !== "brush" || brush.kind !== "brush") && (
              <GradientHandles
                {...{ canvas, photo: proxy, a, m, zoom, offset }}
                setMoving={setMovingMask}
                update={(strokes) => {
                  showMaskOverlay(true, !editingMask);
                  updateMask({ strokes });
                }}
              />
            )}
          {retouching && spotLens && (
            <BrushLens canvas={canvas} point={spotLens} diameter={radius} />
          )}
          {pending?.kind === "brush" && (
            <BrushLens fixed={masking} canvas={canvas} follow={followBrush} point={pending.points.at(-1)}
              diameter={pending.warp ? pending.radius * 2 : pending.radius} />
          )}
          {masking && m && (
            <>
              {hasSelectedMask && (
                <div className="maskActions">
                  {panel !== "brush" && icon(
                    overlay ? Eye : EyeOff,
                    "แสดงพื้นที่",
                    () => showMaskOverlay(!overlay),
                    overlay,
                  )}
                  {icon(
                    Blend,
                    "กลับด้านมาสก์",
                    () => updateMask({ invert: !m.invert }),
                    m.invert,
                  )}
                  {icon(
                    m.hidden ? EyeOff : Layers,
                    m.hidden ? "แสดงเลเยอร์" : "ซ่อนเลเยอร์",
                    () => {
                      showPanel();
                      updateMask({ hidden: !m.hidden });
                    },
                    m.hidden,
                  )}
                  {icon(Trash2, "ลบมาสก์", removeMask)}
                </div>
              )}
              <div className="maskRail">
                <button
                  className="blue"
                  aria-label="เพิ่มมาสก์"
                  onClick={() =>
                    choosing ? closeMaskPanel() : showPanel("new")
                  }
                >
                  <Plus />
                </button>
                {a.masks.map((mask, i) => (
                  <React.Fragment key={i}>
                    <button
                      aria-label={
                        mask.customName || (mask.name || "มาสก์") + " " + (i + 1)
                      }
                      className={i === maskIndex ? "marked" : ""}
                      style={{ opacity: mask.hidden ? 0.45 : 1 }}
                      onClick={() => {
                        if (i === maskIndex && !choosing) {
                          showMaskOverlay(true, !editingMask || !overlay);
                          setMaskMenu(true);
                          return;
                        }
                        I(i);
                        showPanel();
                      }}
                    >
                      <MaskThumbnail proxy={proxy} mask={mask} a={a} />
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </>
          )}
          {inCurve && !before && !compare && curvePanel(true)}
          {focus && !paintingFocus &&
            lensActive &&
            a.lensDepth &&
            proxy &&
            !before &&
            !compare && (
              <FocusPoint canvas={canvas} img={proxy} a={a} edit={editLens} />
            )}
          {tool===5 && mode==="remove" && !selectedSpot && proxy && !waitingFlash && !before &&
            <PeopleRemoval key={pic.id} source={flashPreview??proxy} saved={a.peopleRemoval}
              commit={peopleRemoval=>change({peopleRemoval})}/>}
          {before && <small>ก่อนแต่ง</small>}
        </div>

        <footer>
          <span>
            <Photo />
            {pic.width} × {pic.height}
          </span>

        </footer>
      </article>
      <div className="film">
        {icon(ChevronLeft, "ก่อนหน้า", () => step(-1))}
        {!library && <Filmstrip photos={photos} current={pic.id} openRef={openRef} />}
        {icon(ChevronRight, "ถัดไป", () => step(1))}
      </div>
      <SliderActivity.Provider value={setSliding}>
        <aside hidden={tool===5 && !mode} key={tool===5 ? "retouch-"+mode : tool === 4 ? "grading" : "controls"} data-beauty-panel={tool===6 && !!beautyGroup || undefined}>
          <div className="graph">
            <canvas width="512" height="144" ref={hist} />
          </div>
          {tool===5 ? (
            <div className="title brushHeader">
              <span className="panelTitle">ปรับแต่ง</span><div className="spacer"/>
              <div className="focusActions"><MaskFoldButton {...foldControls} menu="รีทัช"/></div>
              {!selectedSpot && <button className="outline finishSecondary adjustSpot"
                disabled={!a.spots?.some(s=>s.mode===mode)}
                onClick={()=>{setMaskFolded(false);split(false);selectSpot(a.spots.findLastIndex(s=>s.mode===mode))}}>
                <Pencil/>ปรับรอย
              </button>}
              {(source || a.spots?.some(s=>s.mode===mode) || (mode==="remove" && a.peopleRemoval)) &&
                <ResetButton name={"รอย"+retouchModes.find(item=>item.id===mode)?.label}
                  message={mode==="remove" ? "ล้างรอยนำออก การลบวัตถุและผู้คนทั้งหมด โดยเก็บการแต่งส่วนอื่นไว้" :
                    "ล้างรอยทั้งหมดของเครื่องมือนี้ โดยเก็บการแต่งส่วนอื่นไว้"}
                  reset={()=>{
                    if(a.spots?.some(s=>s.mode===mode) || (mode==="remove" && a.peopleRemoval)) change({spots:(a.spots??[]).filter(s=>s.mode!==mode),
                      ...(mode==="remove" && {peopleRemoval:null})});
                    openRetouch(mode);
                  }}/>}
              <button className="outline finishSecondary" onClick={()=>{
                if (!selectedSpot) return openRetouch("");
                lastPath.current=selectedSpot.path;
                setRetouchSize(brushSize);
                selectSpot(-1);
              }}>เสร็จสิ้น</button>
            </div>
          ) : paintingSurface ? (
            <BrushHeader title="แก้ไขมาสก์" leading={<MaskBrushModes erase={!surfaceBrush.erase}
              setErase={erase=>setSurfaceBrush({...surfaceBrush,erase:!erase})}/>}
              done={applySurface} reset={!!surfaceValues.surfaceStrokes?.length &&
                <ResetButton name="รอยแปรงมาสก์" label="ล้างรอยแปรง" reset={()=>patchSurface({surfaceStrokes:[]})}/>}>
              <MaskFoldButton {...foldControls}/>
              <button aria-label="ย้อนรอย" disabled={!surfaceValues.surfaceStrokes?.length}
                onClick={()=>patchSurface({surfaceStrokes:surfaceValues.surfaceStrokes.slice(0,-1)})}><Undo2/></button>
            </BrushHeader>
          ) : paintingFocus ? (
            <MaskBrushHeader {...foldControls} erase={focusErase} setErase={setFocusErase} overlay={focusOverlay} toggle={()=>setFocusOverlay(!focusOverlay)}
              hasStrokes={!!a.focusStrokes?.length}
              undo={()=>editLens({focusStrokes:a.focusStrokes.slice(0,-1)})}
              clear={()=>editLens({focusStrokes:[]})}
              done={()=>setFocusEditing(false)}/>
          ) : warping ? (
            <div className="title brushHeader">
              <span>ปรับรูปทรง</span><div className="spacer"/>
              {!!a.warps?.length && <ResetButton name="การปรับรูปทรง" reset={()=>change({warps:[]})}/>}
              <button className="outline finishSecondary" onClick={()=>setWarpMode("")}>เสร็จสิ้น</button>
            </div>
          ) : tool === 6 && !paintingSkin ? (
            beautyHeader()
          ) : paintingSkin ? (
            <MaskBrushHeader {...foldControls} erase={skinBrush.erase} setErase={setSubtractArea} overlay={skinOverlay} toggle={()=>setSkinOverlay(!skinOverlay)}
              hasStrokes={!!skinDraft.length}
              undo={()=>setSkinDraft(skinDraft.slice(0,-1))}
              clear={()=>setSkinDraft([])}
              done={()=>{
                change({skinEdits:{...a.skinEdits,[editIndex(maskPart)]:skinDraft}});
                setSkinDraft(null);
              }}/>
          ) : (
          <div className="title">
            <span className="panelTitle">{sub || String(tools[tool]?.[0] || "")}</span>
            <div className="spacer" />
            {sub ? (
              <>
                {(inMixer || inCurve) && <button className="outline" onClick={() => closeSubtool(true)}>ยกเลิก</button>}
                {adjustmentReset()}
                <button className="outline" onClick={() => inMixer || inCurve ? closeSubtool() : U("")}>เสร็จสิ้น</button>
              </>
            ) : (
              <>
                {editingSheet && tab === 0 && curveButton()}
                {editingSheet && tab === 3 && flashActions}
                {focusActive && (
                  <button className="editFocusMask" aria-label="แก้ไขมาสก์" onClick={()=>{
                    setFocusErase(false);
                    setFocusOverlay(true);
                    setFocusEditing(true);
                  }}><MaskEditIcon /></button>
                )}
                {adjustmentReset()}
                {(focusActive || editingSheet) && (
                  <button
                    className="outline finishSecondary"
                    onClick={focusActive ? ()=>setFocus(null) : editingSurface ? applySurface : finishSecondary}
                  >
                    เสร็จสิ้น
                  </button>
                )}
              </>
            )}
          </div>
          )}
          <div
            className={
              tool === 3
                ? "panelSlot" + (m && !panel && !choosing ? " shut" : "")
                : "slot"
            }
          >
            {maskSheet && panel !== "brush" && (
              <div className="title brushHeader">
                <span>ปรับแต่ง</span><div className="spacer"/>
                {maskResetButton()}
                <button className="outline finishSecondary" onClick={closeMaskPanel}>เสร็จสิ้น</button>
              </div>
            )}
            {maskSheet && panel === "brush" && (
              <MaskBrushHeader {...foldControls}
                erase={brush.kind==="brush" ? !!brush.erase : null} setErase={refine} overlay={overlay} toggle={()=>showMaskOverlay(!overlay)}
                hasStrokes={m.strokes.some(s=>s.kind==="brush")}
                undo={()=>updateMask({strokes:m.strokes.slice(0,-1)})}
                clear={()=>updateMask({strokes:m.strokes.filter(s=>s.kind!=="brush")})}
                done={closeMaskPanel}/>
            )}
            <div
              key={tool === 3 ? panel + maskIndex : tool}
              className={tool || sub ? "special" : ""}
            >
              {controls()}
            </div>
          </div>
          {tool === 3 && (
            <>
              {hasSelectedMask && (
                <div className="maskTabs">
                  {maskGroups.map(([name, Icon, items]) => (
                    <button
                      key={name}

                      title={name}
                      aria-label={name}
                      data-edited={name==="สี" ? changedKeys(m,groupKeys[1]) : items.some((item) => !!m[item[0]])}
                      className={panel === name ? "selected" : ""}
                      onClick={() =>
                        panel === name ? closeMaskPanel() : showPanel(name)
                      }
                    >
                      <Icon />
                      {name}
                    </button>
                  ))}
                  <button
                    className={panel === "brush" ? "selected" : ""}
                    aria-label="แก้ไขมาสก์"
                    onClick={() =>
                      panel === "brush" ? closeMaskPanel() : editMaskShape()
                    }
                  >
                    <MaskEditIcon />แก้ไข
                  </button>
                </div>
              )}{" "}
              <div className="maskFooter">
                {icon(X, "ยกเลิกมาสก์", async () => {
                  if (
                    maskStart.current?.a.masks !== a.masks &&
                    !(await ask({
                      title: "ยกเลิกมาสกิ้ง",
                      cancel: "แก้ไขต่อ",
                      destructive: true,
                      message: "การเปลี่ยนแปลงมาสก์ในครั้งนี้จะถูกละทิ้ง",
                      action: "ยกเลิกการเปลี่ยนแปลง",
                    }))
                  )
                    return;
                  if (maskStart.current) useEdit.setState(maskStart.current);
                  select(-1);
                })}
                {hasSelectedMask ? (
                  <button onClick={() => setMaskMenu(true)}>
                    {maskName}
                    <Ellipsis />
                  </button>
                ) : (
                  <span>มาสกิ้ง</span>
                )}
                {icon(Check, "ยืนยันมาสก์", () => select(-1))}
              </div>
            </>
          )}
        </aside>
      </SliderActivity.Provider>
      {tool===5 && <SecondaryTabs label="หมวดรีทัช" className="retouchTabs">
        {retouchModes.map(({id,Icon,label})=><button key={id} aria-label={label}
          className={mode===id ? "selected" : ""}
          data-edited={a.spots?.some(s=>s.mode===id) || (id==="remove" && !!a.peopleRemoval) || undefined}
          onClick={()=>openRetouch(mode===id ? "" : id)}>
          <Icon/>{label}
        </button>)}
      </SecondaryTabs>}
      {tool===6 && (
        <BeautyTabs openWarp={()=>{setBeautyIndex(-1);setWarpMode("move")}} hidden={paintingSkin || warping} a={a} index={beautyIndex} finding={finding} scan={()=>scan("",true)}
          choose={i=>{
            if (i===beautyIndex) return closeBeautyGroup();
            if (document.querySelector("main > aside[data-closing]")) return;
            setBeautyIndex(i);
            document.querySelector("main > aside").scrollTop=0;
          }}/>
      )}
      {editingSurface ? (
        <SurfaceTools active={surfaceControl} set={setSurfaceControl} />
      ) : (
        !tool &&
        !sub && (
          <SecondaryTabs label="หมวดปรับแต่ง">
            {groups.map(([name, Icon]: any, i) => (
              <button
                key={i}
                title={name}
                aria-label={name}
                data-edited={marks.groups[i]}
                className={tab === i && !collapsed ? "selected" : ""}
                onClick={e => {
                  e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});
                  if (editingSheet && i === tab) return finishSecondary();
                  if (dirtySurface) applySurface();
                  setSecondary(true);
                  collapse(false);

                  G(i);
                  document.querySelector("aside")!.scrollTop = 0;
                }}
              >
                <Icon />
                {name}
              </button>
            ))}
          </SecondaryTabs>
        )
      )}
      {detect && (
        <div className="busy">
          <AIProgress kind="detect" label={detect === "บิวตี้" ? "กำลังตรวจจับใบหน้าและร่างกายใหม่…" : detect === "ตรวจจับระยะโฟกัส" ? "กำลังแยกตัวแบบและประเมินความลึก…" : detect==="AI เลือกตัวแบบ" ? "AI กำลังแยกตัวแบบออกจากพื้นหลัง…" : "กำลังตรวจจับ" + detect.replace(/^เลือก/,"") + "…"} cancel={cancelAI}/>
        </div>
      )}
      {(modal === "ส่งออกภาพ" || modal === "แชร์ภาพ") && (
        <ExportSheet
          batch={library}
          photos={library ? batch : photos.filter((p) => !p.video)}
          pic={pic}
          load={loadExport}
          recipe={committed}
          close={() => dismissSheet(".sheet", () => D(""))}
        />
      )}
      {clip&&<VideoEditor matchLibrary={{
        items:ordered.filter(p=>p.video&&!p.collage&&p.id!==clip.photo.id),
        editedClips:galleryItems.filter(p=>p.video&&p.edited&&!p.collage&&p.id!==clip.photo.id),
        load:storedFile,read:id=>db.photos.get(id),save:saveClipGrade,
        saveLook:async(data,reference)=>{
          const result=await ask({title:"บันทึกพรีเซ็ต Match",value:"",label:"ชื่อพรีเซ็ต",action:"บันทึก",albums:presetAlbums(),album:""});
          if(!result)return false;
          const {name,album}=result;
          if(await db.presets.get(name)){await ask({title:"ชื่อนี้ถูกใช้แล้ว",message:"กรุณาเลือกชื่อใหม่",cancel:""});return false}
          const cube={name:name+" · "+Date.now()+".cube",n:33,data,low:[0,0,0],high:[1,1,1]};
          await db.transaction("rw",db.presets,db.luts,async()=>{
            await db.luts.add(cube);
            await db.presets.add({name,album,reference,matchLut:cube.name,settings:{lut:cube.name,intensity:100}});
          });
          L(old=>[...old,cube]);R(await db.presets.toArray());return true;
        }
      }} pendingImport={videoWrites.get(clip.photo.id)} luts={luts} importCube={async file=>{
          const item=await readCube(file);
          let i=1;
          while(await db.luts.get(item.name))item.name=file.name.replace(/\.cube$/i,"")+" ("+(++i)+").cube";
          await db.luts.add(item);
          L(old=>[...old,item]);
          return item;
        }} key={clip.photo.id} switching={clip.switching}
        presetLibrary={{saved,mine:presetAlbums(),save:savePreset,exportLook,
          update:async(p,look)=>{
            if(!await ask({title:"อัปเดตพรีเซ็ต",message:p.name,action:"อัปเดต"}))return;
            try{await db.presets.put({...p,settings:mergeVideoPreset(p.settings,look)});R(await db.presets.toArray())}catch(e){await ask({title:"บันทึกไม่ได้",message:e.message,cancel:""})}
          },
          remove:async p=>{
            if(!await ask({title:"ลบพรีเซ็ต",message:p.name,action:"ลบ"}))return false;
            try{await db.presets.delete(p.name);R(await db.presets.toArray());return true}catch(e){await ask({title:"ลบไม่ได้",message:e.message,cancel:""});return false}
          }}}
        neighbor={clipIndex>=0&&ordered.length>1?videoNeighbor:null}
        navigate={async (i,transition,tab)=>{
          const target=videoNeighbor(i);
          if(target.video){
            const [file]=await Promise.all([storedFile(target.id),transition.ready]);
            setClip({photo:target,file,switching:{cover:transition.cover,tab}});
          }
          else {
            // Keep the outgoing video dialog covered until the photo renderer presents its first frame.
            const painted={ready:Promise.resolve(),play:()=>setClip(null),cancel:()=>{}};
            if(!await open(target,0,painted))throw Error("เปิดรูปไม่ได้");
          }
        }}
        ask={ask} copied={copied} copy={copyPresetData} savePreset={settings=>savePreset(undefined,settings)}
        remove={async()=>{await videoWrites.get(clip.photo.id)?.catch(()=>{});if(await removePhotos([clip.photo]))setClip(null)}} onCover={async blob=>{
        const id=clip.photo.id,patch={thumb:await blob.arrayBuffer(),needsCover:false}
        if(await updatePhoto(id,patch)){
          const src=URL.createObjectURL(blob)
          P(old=>old.map(p=>p.id===id?{...p,...patch,src:p.previewThumb?p.src:src}:p))
        }
      }} nodePresets={db.nodePresets} saveSnapshots={async nodeSnapshots=>{
        const id=clip.photo.id;
        if(!await updatePhoto(id,{nodeSnapshots}))throw Error();
        P(old=>old.map(p=>p.id===id?{...p,nodeSnapshots}:p))
      }} saveReference={async videoReference=>{
        const id=clip.photo.id;
        if(!await updatePhoto(id,{videoReference}))throw Error();
        P(old=>old.map(p=>p.id===id?{...p,videoReference}:p))
      }} checkpoint={async videoRecovery=>{if(!await updatePhoto(clip.photo.id,{videoRecovery}))throw Error("ไม่พบวิดีโอในคลัง")}} photo={clip.photo} file={clip.file} close={()=>setClip(null)}
        save={(grade,v)=>saveClipGrade(clip.photo.id,grade,v)}/>}
      <Gallery pasteClips={copied?.videoClip?pasteClips:null} luts={luts} filter={mediaTab} setFilter={setMediaTab} load={loadExport} save={importFiles}
        memory={{
          bytes: () => previews.memory() + (proxy ? 4 * proxy.width * proxy.height : 0) +
            (draw && canvas.current ? 4 * canvas.current.width * canvas.current.height : 0),
          clear: () => {
            if (!library || busy || finding) return false;
            pendingSave.current?.();
            prefetch.current?.abort();
            previews.clear();
            clearPresetPreviews();
            draw?.dispose();
            draw = null;
            if (canvas.current) canvas.current.width = canvas.current.height = 1;
            detected.current=null;
            releaseMedia(originalProxy);
            originalProxy = file = loaded = null;
            return true;
          },
        }}
        share={(items) => {
          setBatch(items);
          exportMedia();
        }}
        visible={library}
        sortMode={sortMode}
        sort={sort}
        photos={galleryItems}
        open={p=>p.video?openVideo(p):open(p)}
        add={add}

        remove={removePhotos}
      />
      {finding && (
        <div className="busy">
          <AIProgress kind="detect" label={tool === 3 ? "กำลังตรวจจับใบหน้า…" : "กำลังตรวจจับใบหน้าและร่างกาย…"} cancel={()=>{task.current?.abort();find(false)}}/>
        </div>
      )}
      {(busy || msg) && (
        <div
          className={
            busy === "กำลังเปลี่ยนรูป" ? "busy switching" : busy === "กำลังเปิดวิดีโอ" ? "busy mediaLoading" : busy ? "busy" : "toast"
          }
        >
          {busy ? (
            <AIProgress kind="process" label={busy}/>
          ) : (
            <span>{busy || msg}</span>
          )}
        </div>
      )}
      {copying && (
        <CopySheet
          a={a}
          close={() => copyDialog(false)}
          save={(data) => {
            copyPresetData(data);
            notify("คัดลอกพรีเซ็ตแล้ว");
          }}
        />
      )}
    </main>
  );
}
const studioRoot=createRoot(document.getElementById("root")!);
if(new URLSearchParams(location.search).get("mac")==="1" && ["localhost","127.0.0.1"].includes(location.hostname)){
  void import("./MacReceiver").then(({default:Receiver})=>studioRoot.render(<Receiver />));
}else studioRoot.render(<App />);
startOffline(db);
