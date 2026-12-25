import {ChevronsLeftRight} from "lucide-react";
import { useToolOrder, UXActions } from "./EditorUX";
import {CollageOptions,clipTiming,type Cuts} from "./CollageOptions"
import {cropSpace} from "./geometry"
import {coveredSlots} from "./collageFrames"
import {gradedPoster,visualGrade} from "./collageGrade";
import {movieDimensions,useCollagePlayback} from "./collagePlayback";
import {ExportInfo} from "./ExportInfo"
import {videoThumb,clock} from "./videoGrade"
import {preserve} from "./metadata"
import { flushSync } from "react-dom";
import { deleteDrafts, getDraft, writeDraft } from "./CollageDrafts";
import { useLayers, drawItem, readyFonts } from "./CollageLayers";
import { useGalleryZoom } from "./galleryZoom";
import {
  blendTile,
  blendRadius,
  margins,
  type BlendCache,
} from "./collageBlend";
import { ThumbRange, SliderActivity } from "./MaskInput";
import { shapeDefaults } from "./cropShape";
import { AIProgress } from "./AIProgress";
import { useGallerySwipe } from "./gallerySwipe";
import { ColorPalette } from "./LipPalette";
import { usePhotoGestures } from "./PhotoGestures";
import { light, colors } from "./adjustmentControls";
import { defaults, renderer } from "./engine";
import {
  geometry,
  resizeCells,
  type InsetFrames,
} from "./collageFrames";
import { CollageCrop } from "./CollageCrop";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Type,
  Layers,
  Ellipsis,
  Undo2,
  Redo2,
  History,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  LayoutGrid,
  ImagePlus,
  X,
  Eye,
  EyeOff,
  Play, Pause,
  Download,
  Sun,
  Thermometer,
  Palette,
  Shapes,
  Square,
  Circle,
  Diamond,
  Frame,
  Aperture,
  ZoomIn,
  Crop,
  RotateCcw,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
import { layouts, aspect, ratios, Cell } from "./collageLayouts";
import "./collage.css";

type Photo = {
  videoGrade?:import("./videoGrade").Grade;previewThumb?:ArrayBuffer;video?:boolean;duration?:number;
  id: string;
  src: string;
  name: string;
  file?: File;
  settings?: unknown;
  backup?: File;
  aspect?: number;
  width?: number;
  height?: number;
};
type Placement = {
  x: number;
  y: number;
  z: number;
  crop?: any;
  adjustments?: Record<string, number>;
};
const initial: Placement = { x: 0.5, y: 0.5, z: 1 };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
function hit(rects: Cell[], x: number, y: number, order: number[]) {
  for (const i of [...order].reverse()) {
    if (i < 0) continue;
    const [a, b, c, d] = rects[i];
    if (x >= a && x <= a + c && y >= b && y <= b + d) return i;
  }
  return -1;
}
// Mask the finished composite once, including exports drawn one source at a time.
function roundBottom(ctx: CanvasRenderingContext2D, bottom: number, round: number) {
  if (!bottom || !round) return;
  const { width, height } = ctx.canvas;
  const radius = Math.min(width, height) * round / 100;
  const outline = new Path2D();
  outline.roundRect(0, 0, width, height, [0, 0, radius, radius]);
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = "#fff";
  ctx.fill(outline);
  ctx.restore();
}

function makeCache(staticLayer:(i:number)=>boolean){
 return {staticLayer,groups:new Map<number,HTMLCanvasElement>(),pixels:0}
}
function paint(
  canvas: HTMLCanvasElement,
  images: CanvasImageSource[],
  cells: Cell[],
  positions: Placement[],
  ratio: number,
  outer: number,
  shapes: string[],
  gap: number,
  round: number,
  color: string,
  size: number,
  clear = true,
  active = -1,
  feather = 0,
  frames?: InsetFrames,
  bottom = 0,
  tiles?: BlendCache[],
  stack?: ReturnType<typeof useLayers>,
  mark = false,
  interactive = false,
  exact = false,
  cache?:ReturnType<typeof makeCache>,
) {
  const w = exact?canvas.width:Math.round(size * Math.min(1, ratio)),
    h = exact?canvas.height:Math.round(size / Math.max(1, ratio));
  if (clear && (canvas.width !== w || canvas.height !== h)) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = interactive ? "medium" : "high";
  if (clear && (feather || color === "transparent")) ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color;
  if (clear && !feather) ctx.fillRect(0, 0, w, h);
  const { rects, bottomInsets } = geometry(cells, w, h, outer, gap, frames, bottom);
  // Export streams through one scratch canvas. Preview retains unchanged tiles.
  const tile = feather && !tiles ? document.createElement("canvas") : null;
  const radius = blendRadius(rects, w, h, feather);
  const highlights: Array<() => void> = [];
  const order=stack?.order ?? rects.map((_,i)=>i)
  let skip=0
  const fixed=(id:number)=>cache.staticLayer(id)&&(id<0||active!==-2&&active!==id)&&(!feather||id<0)
  order.forEach((i,pos) => {
    if(pos<skip)return
    if(cache&&fixed(i)){
      let end=pos+1
      while(end<order.length&&fixed(order[end]))end++
      let layer=cache.groups.get(i)
      if(!layer&&cache.pixels+w*h<=4500000){
        layer=document.createElement("canvas")
        layer.width=w;layer.height=h
        paint(layer,images,cells,positions,ratio,outer,shapes,gap,round,color,size,false,-1,feather,frames,bottom,tiles,{...stack,order:order.slice(pos,end)},mark,interactive,true)
        cache.groups.set(i,layer);cache.pixels+=w*h
      }
      if(layer){ctx.drawImage(layer,0,0);skip=end;return}
    }
    if (i < 0) {
      // Text uses the interactive DOM frame. Only stickers need a canvas outline.
      const item = stack!.items[i];
      drawItem(ctx, item, mark && stack!.id === i && !!item.image);
      return;
    }
    const [left, top, cw, ch] = rects[i];
    const image = images[i] as HTMLImageElement;
    if (!image?.width) return;
    const x = Math.round(left),
      y = Math.round(top),
      width = Math.round(left + cw) - x,
      height = Math.round(top + ch) - y;
    const corner = Math.min(width, height) * (frames?.[i]?.round ?? round) / 100;
    const frameHeight = Math.round(top + ch + bottomInsets[i]) - y;
    let framePath: Path2D | undefined;
    if (frameHeight > height && color !== "transparent") {
      ctx.fillStyle = color;
      if (corner && shapes[i] !== "วงรี" && shapes[i] !== "ข้าวหลามตัด") {
        // A continuous backing fills the join between the photo and its lower border.
        framePath = new Path2D();
        framePath.roundRect(x, y, width, frameHeight, corner);
        ctx.fill(framePath);
      } else {
        ctx.fillRect(x, y + height, width, frameHeight - height);
      }
    }
    const { x: px, y: py, z } = positions[i];
    const scale = Math.max(width / image.width, height / image.height) * z;
    ctx.save();
    const path = new Path2D();
    if (feather) path.rect(x, y, width, height);
    else if (shapes[i] === "วงรี")
      path.ellipse(
        x + width / 2,
        y + height / 2,
        width / 2,
        height / 2,
        0,
        0,
        2 * Math.PI,
      );
    else if (shapes[i] === "ข้าวหลามตัด") {
      path.moveTo(x + width / 2, y);
      path.lineTo(x + width, y + height / 2);
      path.lineTo(x + width / 2, y + height);
      path.lineTo(x, y + height / 2);
      path.closePath();
    } else
      path.roundRect(
        x,
        y,
        width,
        height,
        corner,
      );
    if (feather) {
      const cached = tiles
        ? (tiles[i] ??= { tile: document.createElement("canvas") })
        : undefined;
      blendTile(
        ctx,
        cached?.tile ?? tile!,
        image,
        x,
        y,
        width,
        height,
        radius,
        positions[i],
        cached,
      );
    } else {
      ctx.save();
      ctx.clip(path);
      const iw = image.width * scale,
        ih = image.height * scale;
      ctx.translate(
        x + width / 2 + (width - iw) * (px - 0.5),
        y + height / 2 + (height - ih) * (py - 0.5),
      );
      ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
      ctx.restore();
    }
    const border = frames?.[i]?.gap;
    if (border && color !== "transparent") {
      ctx.save();
      ctx.clip(path);
      ctx.strokeStyle = color;
      ctx.lineWidth =
        2 *
        Math.min(
          (border * Math.min(w, h)) / 1000,
          Math.min(width, height) * 0.35,
        );
      ctx.stroke(path);
      ctx.restore();
    }
    if (i === active || active === -2)
      highlights.push(() => {
        ctx.save();
        ctx.strokeStyle = "#719fff";
        ctx.lineWidth = Math.min(w, h) * 0.008;
        ctx.stroke(framePath ?? path);
        ctx.fillStyle = ctx.strokeStyle;
        const [a, b, c, d] = cells[i],
          t = Math.min(w, h) * 0.021;
        for (const [v, side] of [
          [a, 0],
          [b, 1],
          [a + c, 2],
          [b + d, 3],
        ]) {
          if (v < 0.00001 || v > 0.99999) continue;
          ctx.beginPath();
          const rw = side % 2 ? width * 0.28 : t,
            rh = side % 2 ? t : height * 0.28;
          ctx.roundRect(
            x + [0, width / 2, width, width / 2][side] - rw / 2,
            y + [height / 2, 0, height / 2, height][side] - rh / 2,
            rw,
            rh,
            t,
          );
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = t * 0.32;
          ctx.stroke();
          ctx.fill();
        }
        ctx.restore();
      });
    ctx.restore();
  });
  if (clear) roundBottom(ctx, bottom, round);
  highlights.forEach((draw) => draw());
  if (tile) tile.width = 0;
}
const blurControls = [["fullBlur", "เบลอทั้งภาพ", 0, 100]];

export function Collage({ luts, draftId = undefined, photos, load, save, close }) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const tiles = useRef<BlendCache[]>([]);
  const files = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  const [local, setLocal] = useState<Photo[]>([]);
  const [picked, pick] = useState<Photo[]>([]);
  const [edit, setEdit] = useState(false),
    [tab, setTab] = useState(0),
    [preview, show] = useState(false);
  const [index, setIndex] = useState(0),
    [filter, setFilter] = useState("ทั้งหมด");
  const [all, setAll] = useState(false),
    [feather, setFeather] = useState(0);
  const [savedBottom, setBottom] = useState(0);
  const bottom = feather ? 0 : savedBottom;
  const [savedGap, setGap] = useState(0),
    [savedRound, setRound] = useState(0),
    [background, setColor] = useState<string | null>(null);
  const color = background ?? "#ffffff";
  const [focused, focusFrame] = useState(false);
  const wasFocused = useRef(false);
  const [active, setActive] = useState(0),
    [places, setPlaces] = useState<Placement[]>([]);
  function select(i: number) {
    setAll(false);
    setActive(i);
    focusFrame(true);
  }
  const tapStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const [view, setView] = useState({ zoom: 1, offset: [0, 0] });
  const gestures = usePhotoGestures({
    ...view,
    enabled: preview,
    maskMode: true,
    before: () => {},
    step: null,
    onVertical: null,
    adjacent: null,
    commit: (zoom, offset) => setView({ zoom, offset }),
  });
  const toolkit=useToolOrder("collage",[0,1,2,3,4],["แม่แบบ","กรอบ","จัดรูป","ข้อความ","เลเยอร์"]);
  const [cinema,full]=useState(false);
  const [compare,split]=useState(false);
  const beforeLayer=useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(()=>{
    if(!compare||!canvas.current||!beforeLayer.current)return;
    const c=canvas.current,overlay=beforeLayer.current.parentElement;
    function fit(){
      const rect=c.getBoundingClientRect(),area=c.parentElement.getBoundingClientRect();
      Object.assign(overlay.style,{width:rect.width+"px",height:rect.height+"px",top:rect.top-area.top+"px",left:rect.left-area.left+"px"})
    }
    const ro=new ResizeObserver(fit);ro.observe(c);ro.observe(c.parentElement);fit();
    return ()=>ro.disconnect()
  },[compare])

  const [floatingTabs, setFloatingTabs] = useState(false);
  useEffect(() => {
    if (tab >= 0 || !edit) setFloatingTabs(false);
  }, [tab, edit]);
  function togglePreview() {
    if(preview){full(false);split(false)}
    showHistory("");
    gestures.cancel();
    setView({ zoom: 1, offset: [0, 0] });
    // Keep the stage full-size when the bottom bar returns.
    if (!preview) dismissTools(true);
    if(primary) motion.setPlaying(!preview);
    show(!preview);
  }
  const [busy, setBusy] = useState(""),
    [error, fail] = useState("");
  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const n = picked.length;
  const [cuts,setCuts]=useState<Cuts>({lead:"",byId:{}})
  const [optionsMode,configure]=useState<"clips"|"templates"|null>(null)
  const clipsOnly=picked.filter(p=>p.video)
  const primary=clipsOnly.find(p=>p.id===cuts.lead)??clipsOnly[0]
  const leader=picked.indexOf(primary)
  const timings=React.useMemo(()=>picked.map(p=>p.video?clipTiming(p,cuts):null),[picked,cuts])
  const movieDuration=primary?timings[leader].end-timings[leader].start:0
  const [keepInfo,setKeepInfo]=useState(false)
  const [movieEdge,setMovieEdge]=useState(1280);
  const [hd,setHd]=useState(false);
  const [quality,setQuality]=useState(1);
  const [movieProgress,setMovieProgress]=useState<number>()
  const originals=useRef(new WeakMap<Photo, Promise<File>>());
  function original(p:Photo):Promise<File>{
    if(p.file||p.backup)return Promise.resolve(p.file??p.backup);
    let request=originals.current.get(p);
    if(!request){
      request=load(p,false,{originalFile:true});
      originals.current.set(p,request);
      request.catch(()=>originals.current.delete(p));
    }
    return request;
  }
  async function localMedia(file:File){
    const video=file.type.startsWith("video/")||/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name)
    const meta=video?await videoThumb(file,1080):null
    const src=URL.createObjectURL(meta?.thumb??file)
    urls.current.push(src)
    return {id:src,src,name:file.name,file,video,duration:meta?.duration,width:meta?.width,height:meta?.height}
  }
  const grades=React.useMemo(()=>picked.map(p=>visualGrade(p,luts)),[picked,luts]);
  async function poster(p:Photo){
    const grade=visualGrade(p,luts);
    if(p.file || (grade && p.previewThumb && p.src)){
      const img=new Image();
      img.src=p.src;
      await img.decode();
      return img;
    }
    const file=await original(p)
    const thumb=grade?(await gradedPoster(grade,file,1080)).blob:(await videoThumb(file,1280)).thumb
    const src=URL.createObjectURL(thumb)
    try{const img=new Image();img.src=src;await img.decode();return img}
    finally{URL.revokeObjectURL(src)}
  }

  const options = React.useMemo(() => (n ? layouts(n) : []), [n]);
  const templates = React.useMemo(
    () => ratios.flatMap((r) => options.map((cells, i) => ({ cells, r, i }))),
    [options],
  );
  // Mix portrait, square and landscape examples before the remaining variants.
  const mixed = React.useMemo(() => {
    const featured = options.map(
      (_, i) => templates[(i % 5) * options.length + i],
    );
    const seen = new Set(featured);
    return [...featured, ...templates.filter((t) => !seen.has(t))];
  }, [templates, options]);
  const [custom, resize] = useState<Cell[] | null>(null);
  const [savedOuter, setOuter] = useState(0);
  const outer = feather ? 0 : savedOuter,
    gap = feather ? 0 : savedGap,
    round = feather ? 0 : savedRound;
  const [shapes, shape] = useState<string[]>([]);
  const template = templates[index] ?? templates[0];
  const current = { ...template, cells: custom ?? template?.cells };
  const [byLayout, setByLayout] = useState<Record<number, InsetFrames>>({});
  const frames = feather ? undefined : byLayout[current.i];
  const localFrame = focused && !all && n > 1 && !!current.cells?.[active];
  const selectedFrame = localFrame ? frames?.[active] : undefined;
  function adjustFrame(key: keyof InsetFrames[number], value: number) {
    setFeather(0);
    if (!localFrame) {
      ({ outer: setOuter, bottom: setBottom, gap: setGap, round: setRound })[key](value);
      return;
    }
    setByLayout((old) => {
      const layout = old[current.i];
      return {
        ...old,
        [current.i]: {
          ...layout,
          [active]: { ...layout?.[active], [key]: value },
        },
      };
    });
  }
  const frameMarks = [
    !!(
      outer ||
      bottom ||
      gap ||
      feather ||
      round ||
      Object.values(frames ?? {}).some((f) => f.outer || f.bottom || f.gap || f.round)
    ),
    !feather && shapes.some((name) => name !== "สี่เหลี่ยม"),
    background !== null,
  ];
  const [crop, cropping] = useState(false);
  const stack = useLayers(
    setTab,
    () => {
      focusFrame(false);
      setAll(false);
    },
    edit && !crop && !preview && !busy,
    fail,
  );
  const [fontsVersion, refreshFonts] = useState(0);
  const fontKey = Object.values(stack.items)
    .map((t) => t.font + t.bold + t.text)
    .join("|");
  useEffect(() => {
    let live = true;
    if (fontKey)
      readyFonts(stack.items)
        .then(() => {
          if (live) refreshFonts((v) => v + 1);
        })
        .catch(() => fail("โหลดฟอนต์ไม่ได้"));
    return () => {
      live = false;
    };
  }, [fontKey]);
  const floatingText = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<{
    baseSize?: number;
    moved: boolean;
    fullScreen: boolean;
    startX: number;
    startY: number;

    px: number;
    py: number;
    second?: {
      id: number;
      x: number;
      y: number;
      size: number;
      baseAngle: number;
      distance: number;
    };
    id: number;
    k: number;
    x: number;
    y: number;
  } | null>(null);

  const [photoTool, setPhotoTool] = useState(0),
    [frameTool, setFrameTool] = useState(0);
  const ghost = useRef<HTMLImageElement>(null);
  const [drop, setDrop] = useState(-1);
  function choose(i: number) {
    setIndex(i);
    resize(null);
  }
  const ratioRow = useRef<HTMLDivElement>(null);
  function changeRatio(r: string) {
    setFilter(r);
    if (r !== "ทั้งหมด") setIndex(ratios.indexOf(r) * options.length + current.i);
  }
  useEffect(() => {
    if (tab === 0)
      ratioRow.current
        ?.querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [filter, tab]);
  const lastTab = useRef(0);
  useEffect(() => {
    if (tab >= 0) lastTab.current = tab;
  }, [tab]);
  const swipe = useRef<[number, number] | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const pages = ["ทั้งหมด", ...ratios];
  const page = pages.indexOf(filter);
  function slide(dx: number) {
    const el = track.current;
    if (!el) return;
    el.style.transition = "none";
    const edge = dx > 0 ? page === 0 : page === pages.length - 1;
    el.style.transform = "translate3d(" + (edge ? dx * 0.18 : dx) + "px,0,0)";
  }
  function settle(direction = 0) {
    const el = track.current;
    if (!el) return;
    const next = pages[page + direction];
    const offset =
      el.getBoundingClientRect().left -
      el.parentElement!.getBoundingClientRect().left;
    el.style.transform = "";
    const distance = next ? direction * el.clientWidth : 0;
    if (distance) changeRatio(next);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      el.animate(
        [
          { transform: "translateX(" + (offset + distance) + "px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 210, easing: "cubic-bezier(.2,.8,.3,1)" },
      );
  }
  function swipeEnd(e: React.TouchEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || !e.changedTouches.length) return;
    const t = e.changedTouches[0],
      dx = t.clientX - start[0],
      dy = t.clientY - start[1];
    if ((e.target as Element).closest(".coLayouts")) {
      settle(
        Math.abs(dx) >= 42 && Math.abs(dx) > 1.6 * Math.abs(dy)
          ? dx < 0
            ? 1
            : -1
          : 0,
      );
      return;
    }
    if (Math.abs(dy) > 36 && Math.abs(dy) > 1.5 * Math.abs(dx)) {
      if (dy > 0) setTab(-1);
      else if (tab < 0) {
        setTab(lastTab.current);
      }
    }
  }
  const seam = useRef<{
    axis: number;
    end: boolean;
    start: number;
    cells: Cell[];
  } | null>(null);
  const press = useRef<[number, number] | null>(null);
  const origin = useRef<Placement | null>(null);
  const gpu = useRef<ReturnType<typeof renderer> | null>(null);
  const buffer = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => () => gpu.current?.dispose(), []);
  function processed(
    img: HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas,
    p: Placement,
  ) {
    if (!p.crop && !p.adjustments) return img;
    buffer.current ??= document.createElement("canvas");
    gpu.current ??= renderer(buffer.current);
    gpu.current(img, {
      ...defaults,
      ...p.crop,
      ...p.adjustments,
    }, undefined, -1, false, -1, 0, img instanceof OffscreenCanvas ? img : undefined);
    return buffer.current;
  }
  const cache = useRef(
    new WeakMap<HTMLImageElement, { crop: Placement["crop"]; adjustments: Placement["adjustments"]; limit: number; canvas: HTMLCanvasElement }>(),
  );
  const lastTextTap = useRef<number | null>(null);
  const [resizingText, setResizingText] = useState(false);
  const [moving, setMoving] = useState(false);
  const [sliding, setSliding] = useState(false);
  // Use smaller sources only for the photos being adjusted during a gesture.
  const proxies = useRef(new WeakMap<HTMLImageElement, HTMLCanvasElement>());
  const fastPreview = sliding && tab === 2 && photoTool !== 3;
  function proxy(img: HTMLImageElement, limit: number) {
    const scale = limit / Math.max(img.width, img.height);
    if (scale >= 1) return img;
    let source = proxies.current.get(img);
    const width = Math.max(1, Math.round(img.width * scale)),
      height = Math.max(1, Math.round(img.height * scale));
    if (!source || source.width !== width || source.height !== height) {
      source = document.createElement("canvas");
      source.width = width;
      source.height = height;
      source.getContext("2d")!.drawImage(img, 0, 0, width, height);
      proxies.current.set(img, source);
    }
    return source;
  }
  function adjusted(img: HTMLImageElement, i: number) {
    const p = places[i];
    if (!p.crop && !p.adjustments) return img;
    const limit = fastPreview && (all || i === active)
      ? all && n > 1 ? Math.min(768, Math.ceil(1350 / Math.sqrt(n))) : 1080
      : 0;
    const prior = cache.current.get(img);
    if (prior && prior.crop === p.crop && prior.adjustments === p.adjustments && prior.limit === limit)
      return prior.canvas;
    const src = processed(limit ? proxy(img, limit) : img, p);
    // A new source identity also invalidates blended tiles on slider release.
    const canvas = prior?.limit === limit ? prior.canvas : document.createElement("canvas");
    const factor = Math.min(1, 1800 / Math.max(src.width, src.height));
    const width = Math.max(1, Math.round(src.width * factor)),
      height = Math.max(1, Math.round(src.height * factor));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    canvas.getContext("2d")!.clearRect(0, 0, width, height);
    canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
    cache.current.set(img, { crop: p.crop, adjustments: p.adjustments, limit, canvas });
    return canvas;
  }
  function swapPhotos(i: number, j: number) {
    const swap = (arr) =>
      arr.map((v, k) => (k === i ? arr[j] : k === j ? arr[i] : v));
    pick(swap(picked));
    setImages(swap(images));
    setPlaces(swap(places));
    select(j);
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const target = useRef(-1);

  const [textSheet, setTextSheet] = useState<"open" | "folded" | "hidden">("open");
  const tabsOnly = tab < 0 || (tab === 3 && textSheet === "hidden");
  const panel = useRef<HTMLDivElement>(null);
  const previousPanel = useRef<{
    height: number;
    motion?: Animation;
  } | null>(null);
  React.useLayoutEffect(() => {
    const el = panel.current;
    const old = previousPanel.current;
    if (!el) {
      previousPanel.current = null;
      return;
    }
    const from = old?.motion?.playState === "running"
      ? el.getBoundingClientRect().height
      : old?.height;
    old?.motion?.cancel();
    const height = el.offsetHeight;
    previousPanel.current = { height };
    // The hidden text panel can be much taller than the returning toolbar.
    // Never expose its previous height over the full-screen canvas.
    if (tabsOnly && (floatingTabs || tab === 3)) return;
    if (preview || from == null || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: 260, easing: "cubic-bezier(.22,.7,.25,1)" };
    if (tab !== 3 && from !== height) {
      previousPanel.current.motion = el.animate(
        [from, height].map(value => ({
          height: value + "px",
          maxHeight: value + "px",
        })),
        timing,
      );
    }
    const body = el.querySelector(".coSettings,.coViewport");
    body?.animate(
      [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      timing,
    );
  }, [edit, tab, tabsOnly, frameTool, photoTool, stack.textTab]);
  function dismissTools(floatTabs = floatingTabs || (tab === 3 && textSheet === "hidden")) {
    if (preview) return;
    showHistory("");
    lastTextTap.current = null;
    stack.select(0);
    setFloatingTabs(floatTabs);
    finishPanel();
  }
  function finishPanel() {
    focusFrame(false);
    setAll(false);
    setTab(-1);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const el = dialog.current!,
      viewport = window.visualViewport;
    function resizeForKeyboard() {
      if (!viewport) return;
      const typing = el.querySelector(".coTextTools textarea:focus");
      setTyping(!!typing);
      if (typing) {
        el.toggleAttribute("data-keyboard", viewport.height < innerHeight - 70);
        el.style.setProperty("--keyboard-gap", Math.max(0, innerHeight - viewport.offsetTop - viewport.height) + "px");
        el.querySelector(".coTextTools")!.scrollTop = 0;
      } else {
        el.removeAttribute("data-keyboard");
        el.style.removeProperty("--keyboard-gap");
      }
    }
    const blur = () => requestAnimationFrame(resizeForKeyboard);
    el.addEventListener("focusin", resizeForKeyboard);
    el.addEventListener("focusout", blur);
    viewport?.addEventListener("resize", resizeForKeyboard);
    viewport?.addEventListener("scroll", resizeForKeyboard);
    return () => {
      el.removeEventListener("focusin", resizeForKeyboard);
      el.removeEventListener("focusout", blur);
      viewport?.removeEventListener("resize", resizeForKeyboard);
      viewport?.removeEventListener("scroll", resizeForKeyboard);
    };
  }, []);
  useEffect(() => {
    if (tab !== 3 || !stack.items[stack.id]) setTextSheet("open");
  }, [tab, stack.id, stack.items[stack.id] != null]);
  const viewportEdge = Math.ceil(Math.max(innerWidth, innerHeight)*devicePixelRatio);
  const [movieW,movieH]=movieDimensions(primary ? aspect(current.r) : 1,movieEdge);
  const movieMbps = quality * Math.max(1.1, Math.min(22, movieW * movieH / 500000));
  const previewSize = primary ? (hd ? 1080 : Math.min(
    640, Math.round(1080 / Math.sqrt(picked.filter(p=>p.video).length))
  )) : Math.max(
    1440,
    Math.min(
      2160,
      viewportEdge,
    ),
  );
  // Keep only the current selection, scoped to this collage dialog.
  const previews = useRef(
    new Map<Photo, { limit: number; img: HTMLImageElement }>(),
  );
  const [openingStage, setOpeningStage] = useState(0);
  const [openingSeconds, setOpeningSeconds] = useState<number>();
  const [promptMode, prompt] = useState<"more" | "confirmSave" | "deleteFailed" | null>(null);
  // Size decoded copies to the visible cells, without restarting the media clocks.
  const playbackRects=React.useMemo(()=>{
    if(!primary || !edit || !current.cells)return [];
    const ratio=aspect(current.r),w=Math.round(previewSize*Math.min(1,ratio)),h=Math.round(previewSize/Math.max(1,ratio));
    return geometry(current.cells,w,h,outer,gap,frames,bottom).rects;
  },[primary,edit,current.cells,current.r,previewSize,outer,gap,frames,bottom]);
  function occluded(rects:number[][]){
    return feather?new Set<number>():coveredSlots(rects,stack.order,i=>
      (picked[i]?.video||/\.jpe?g$/i.test(picked[i]?.name))&&
      shapes[i]==="สี่เหลี่ยม"&&!(frames?.[i]?.round??round))
  }
  const hiddenSlots=primary?occluded(playbackRects):new Set<number>()
  // Include both existing edits and crops made in this collage.
  function tileScale(rects:number[][],i:number,width:number,height:number){
    const rect=rects[i],place=places[i]
    if(!rect||!place)return 1
    for(const crop of [grades[i]?.crop,place.crop]){
      if(!crop)continue
      const a={...defaults,...crop}
      const {r,maxWidth}=cropSpace(a,{width,height})
      width=Math.max(1,maxWidth(r)*a.crop/100)
      height=width/r
    }
    return Math.max(rect[2]/width,rect[3]/height)*place.z
  }
  const motion = useCollagePlayback(
    picked, hd, !!(primary && edit && images.length === n),
    !!(busy || crop || promptMode || optionsMode || moving), original, fail, grades,leader,timings,hiddenSlots,
    (i,w,h)=>tileScale(playbackRects,i,w,h)*(feather?1.35:1.1),
  );
  const videoBuffers=useRef(new WeakMap<OffscreenCanvas,HTMLCanvasElement>());
  // The renderer is shared, so keep only one reusable output per adjusted clip.
  function clipLayer(src:OffscreenCanvas,i:number):CanvasImageSource{
    const p=places[i];
    if(!p.crop&&!p.adjustments)return src;
    const result=processed(src,p);
    let copy=videoBuffers.current.get(src);
    if(!copy){copy=document.createElement("canvas");videoBuffers.current.set(src,copy)}
    if(copy.width!==result.width)copy.width=result.width;
    if(copy.height!==result.height)copy.height=result.height;
    const ctx=copy.getContext("2d")!;
    ctx.globalCompositeOperation="copy";
    ctx.drawImage(result,0,0);
    return copy;
  }
  function stillCache(hidden:Set<number>){return makeCache(i=>i<0||(!hidden.has(i)&&!picked[i]?.video))}
  const displayed=useRef(new WeakMap<OffscreenCanvas,{version:number,place:Placement,image:CanvasImageSource}>())
  function liveLayers(){
    return images.map((img,i)=>{
      if(hiddenSlots.has(i))return null;
      const src=motion.frames.current.get(i);
      if(!src)return adjusted(img,i);
      const version=motion.versions.current.get(src),prev=displayed.current.get(src),place=places[i]
      // The same decoded pixels can serve many lead frames and layout changes.
      if(prev&&prev.version===version&&prev.place.crop===place.crop&&prev.place.adjustments===place.adjustments)return prev.image
      if(tiles.current[i])tiles.current[i].source=undefined;
      const image=clipLayer(src,i)
      displayed.current.set(src,{version,place,image})
      return image;
    })
  }

  const [exportJob, setExportJob] = useState<AbortController | null>(null);
  const openSaved = useRef<() => void>(undefined);
  const [saved, notify] = useState(false);
  const draft = useRef<string | undefined>(draftId);
  const baseline = useRef("");
  const [openingDraft, opening] = useState(!!draftId);
  const restoring = useRef<any>(null);
  const recipe = {
    cuts,
    index,
    custom,
    savedOuter,
    savedGap,
    savedBottom,
    savedRound,
    background,
    feather,
    byLayout,
    places,
    shapes,
    order: stack.order,
  };
  // Keep image and layer references, not copies of decoded pixels.
  type Version = {
    recipe: typeof recipe;
    items: typeof stack.items;
    picked: Photo[];
    images: HTMLImageElement[];
    key: string;
    typing: number;
  };
  const versions = useRef<Version[]>([]);
  const cursor = useRef(-1);
  const [historyMenu, showHistory] = useState<"" | "actions" | "versions">("");
  React.useLayoutEffect(() => {
    if (!edit) {
      versions.current = [];
      cursor.current = -1;
      return;
    }
    if (sliding || moving || resizingText || !images.length || images.length !== n) return;
    const list = versions.current,
      prior = list[cursor.current];
    const key = fingerprint();
    if (prior?.key === key) return;
    const typing = dialog.current?.querySelector(".coTextTools textarea:focus")
      ? stack.id
      : 0;
    const next = { recipe, items: stack.items, picked, images, key, typing };
    list.length = cursor.current + 1;
    if (
      typing &&
      prior?.typing === typing &&
      cursor.current > 0 &&
      prior.key !== baseline.current
    )
      list[cursor.current] = next;
    else {
      list.push(next);
      if (list.length > 51) list.splice(1, 1);
      cursor.current = list.length - 1;
    }
  }, [
    edit,
    sliding,
    moving,
    resizingText,
    index,
    custom,
    savedOuter,
    savedGap,
    savedBottom,
    savedRound,
    background,
    feather,
    byLayout,
    places,
    shapes,
    stack.order,
    stack.items,
    picked,
    cuts,
    images,
  ]);
  function goToVersion(i: number) {
    const v = versions.current[i];
    if (!v) return;
    showHistory("");
    cursor.current = i;
    const r = v.recipe;
    pick(v.picked);
    setImages(v.images);
    stack.applyVersion(r.order, v.items);
    applyRecipe(r);
    setAll(false);
    focusFrame(false);
    setFilter("ทั้งหมด");
    if (preview) togglePreview();
  }
  function applyRecipe(r: typeof recipe) {
    setCuts(r.cuts??{lead:"",byId:{}});
    setIndex(r.index);
    resize(r.custom);
    setOuter(r.savedOuter);
    setGap(r.savedGap);
    setBottom(r.savedBottom);
    setRound(r.savedRound);
    setColor(r.background);
    setFeather(r.feather);
    setByLayout(r.byLayout);
    setPlaces(r.places);
    shape(r.shapes);
  }
  function fingerprint() {
    return JSON.stringify(
      [recipe, picked.map((p) => p.id), stack.items],
      (key, v) => (key === "image" ? !!v : v),
    );
  }
  useEffect(() => {
    if (!draftId) return;
    let live = true;
    setBusy("กำลังเปิดแบบร่าง");
    getDraft(draftId)
      .then(async (data) => {
        if (!live) return;
        const sources: Photo[] = await Promise.all(data.sources.map(async (source) => {
          const { id, name, file } = source;
          if (source.gallery) {
            const photo = photos.find(p => p.id === id);
            const item={ src: "", ...photo, ...source };
            if(JSON.stringify(item.videoGrade)!==JSON.stringify(photo?.videoGrade))item.previewThumb=undefined;
            return item;
          }
          return {...await localMedia(file),id,name};
        }));
        if(!live)return;
        restoring.current = data;
        setLocal(sources.filter(p => p.file));
        pick(sources);
        setBusy("");
      })
      .catch(() => {
        if (live) {
          setBusy("");
          opening(false);
          fail("เปิดแบบร่างไม่ได้");
        }
      });
    return () => {
      live = false;
    };
  }, [draftId]);
  useEffect(() => {
    if (restoring.current && n && !busy) {
      const data = restoring.current;
      restoring.current = null;
      void openPhotos(data);
    }
  }, [picked, busy]);
  const markLoaded = useRef(false);
  useEffect(() => {
    if (edit && markLoaded.current) {
      baseline.current = fingerprint();
      markLoaded.current = false;
    }
  }, [edit]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => notify(false), 1800);
    return () => clearTimeout(timer);
  }, [saved]);
  async function saveDraft(exit: boolean) {
    prompt(null);
    setBusy("กำลังบันทึกแบบร่าง");
    fail("");
    try {
      const sources = await Promise.all(picked.map(async p =>
        p.file ? { id: p.id, name: p.name, file: p.file, video:p.video } : {
          id: p.id, name: p.name, gallery: true, backup: p.backup,video:p.video,duration:p.duration,
          videoGrade:p.videoGrade, settings: p.video?undefined:p.settings ?? await load(p, false, { draftSettings: true }),
        }
      ));
      await readyFonts(stack.items);
      const cover = document.createElement("canvas");
      paint(
        cover,
        images.map(adjusted),
        current.cells,
        places,
        aspect(current.r),
        outer,
        shapes,
        gap,
        round,
        color,
        360,
        true,
        -1,
        feather,
        frames,
        bottom,
        undefined,
        stack,
      );
      const key = draft.current ?? crypto.randomUUID();
      await writeDraft(
        key,
        { recipe, sources, items: stack.serialize() },
        cover,
      );
      draft.current = key;
      baseline.current = fingerprint();
      if (exit) close();
      else notify(true);
    } catch {
      fail("บันทึกแบบร่างไม่ได้ กรุณาตรวจสอบพื้นที่ว่าง");
    } finally {
      setBusy("");
    }
  }
  function discard() {
    prompt(null);
    draft.current = undefined;
    baseline.current = "";
    setEdit(false);
    setImages([]);
    cache.current = new WeakMap();
  }
  async function openPhotos(data?: any) {
    if (busy || !n) return;
    fail("");
    const decoded: HTMLImageElement[] = [];
    // Gallery URLs are only 260px thumbnails. Render the saved recipe from
    // the original, one at a time to limit peak memory on mobile.
    const limit = Math.min(primary ? 2160 : previewSize, Math.round(Math.sqrt(18000000 / n)));
    const pool = previews.current;
    for (const [photo, cached] of pool) {
      if (!picked.includes(photo) || (!photo.file && cached.limit !== limit))
        pool.delete(photo);
    }
    const started = performance.now();
    const cachedCount = pool.size;
    setOpeningSeconds(undefined);
    try {
      for (const p of picked) {
        const cached = pool.get(p);
        if (cached) {
          decoded.push(cached.img);
          continue;
        }
        // Only time work done during this opening, excluding cache hits.
        const completed = pool.size - cachedCount;
        if (completed) {
          const secondsPerPhoto =
            (performance.now() - started) / 1000 / completed;
          setOpeningSeconds(secondsPerPhoto * (n - cachedCount));
        }
        setOpeningStage(Math.floor((100 * pool.size) / n));
        setBusy("กำลังเปิดภาพ");
        if(p.video){
          const img=await poster(p)
          pool.set(p,{limit,img});decoded.push(img);continue
        }
        const img = new Image();
        const url = p.file
          ? p.src
          : URL.createObjectURL(
              await load(p, true, {
                type: "image/png",
                quality: 100,
                ratio: 0,
                limit,
                previewLimit: limit,
                metadata: false,
              }),
            );
        try {
          img.src = url;
          await img.decode();
          pool.set(p, { limit, img });
          decoded.push(img);
        } finally {
          if (!p.file) URL.revokeObjectURL(url);
        }
      }
      setFeather(0);
      setCuts({lead:"",byId:{}});
      setImages(decoded);
      stack.reset(n);
      setBottom(0);
      setByLayout({});
      shape(picked.map(() => "สี่เหลี่ยม"));
      setPlaces(picked.map(() => initial));
      setAll(false);
      setActive(0);
      focusFrame(false);
      choose(0);
      setFilter("ทั้งหมด");
      setTab(0);
      if (data) {
        const r = data.recipe;
        await stack.restore(r.order, data.items);
        applyRecipe(r);
        setTab(-1);
      }
      markLoaded.current = true;
      setEdit(true);
    } catch {
      fail("เปิดภาพต้นฉบับไม่ได้ กรุณาเลือกรูปใหม่");
    } finally {
      opening(false);
      setBusy("");
    }
  }
  React.useLayoutEffect(() => {
    if (!edit || !feather) tiles.current = [];
    if (!edit || images.length !== n) return;
    const drag = moving ? dragging.current : null;
    let layers: CanvasImageSource[] = [];
    try {
      if (drag?.baseSize !== previewSize) layers = liveLayers();
      fail("");
    } catch {
      fail("แสดงภาพไม่ได้ ลองรีเซ็ตรูปที่แก้ไข");
      return;
    }
    if (drag) {
      // Keep the stationary layers on the main canvas throughout the gesture.
      const c = canvas.current!;
      if (drag.baseSize !== previewSize) {
        paint(c, layers, current.cells, places, aspect(current.r), outer,
          shapes, gap, round, color, previewSize, true, -1, feather, frames,
          bottom, tiles.current, { ...stack, order: stack.order.filter(k => k !== drag.k) });
        drag.baseSize = previewSize;
      }
      const overlay = floatingText.current!;
      const bounds = overlay.getBoundingClientRect(), rect = c.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio, 2);
      const w = Math.round(bounds.width * scale), h = Math.round(bounds.height * scale);
      if (!w || !h) return;
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
      }
      const top = overlay.getContext("2d")!;
      top.clearRect(0, 0, w, h);
      const item = stack.items[drag.k];
      // The saved position stays on the photo, even when the pointer leaves it.
      const x = rect.left + item.x * rect.width, y = rect.top + item.y * rect.height;
      const outside = drag.fullScreen && !drag.second && (!drag.moved || drag.px < rect.left || drag.px > rect.right ||
        drag.py < rect.top || drag.py > rect.bottom);
      const drop = trash.current.dataset.show === "drop";
      top.save();
      if (!drag.fullScreen) {
        top.beginPath();
        top.rect((rect.left - bounds.left) * scale, (rect.top - bounds.top) * scale,
          rect.width * scale, rect.height * scale);
        top.clip();
      }
      drawItem(top, {
        ...item,
        x: ((drop ? drag.px : outside ? drag.px - drag.x * rect.width : x) - bounds.left) / bounds.width,
        y: ((drop ? drag.py : outside ? drag.py - drag.y * rect.height : y) - bounds.top) / bounds.height,
        size: item.size * Math.min(rect.width, rect.height) / Math.min(bounds.width, bounds.height) * (drop ? .45 : 1),
      }, !drop);
      top.restore();
    } else {
      const cache=primary&&!moving&&!sliding?stillCache(hiddenSlots):undefined
      const renderLayers=(layers:CanvasImageSource[])=>{
        paint(
        canvas.current!,
        layers,
        current.cells,
        places,
        aspect(current.r),
        outer,
        shapes,
        gap,
        round,
        color,
        !primary && fastPreview && all && n > 1
          ? Math.max(
              960,
              Math.min(previewSize, Math.max(innerWidth, innerHeight)),
            )
          : previewSize,
        true,
        preview
          ? -1
          : drop >= 0
            ? drop
            : all
              ? -2
              : focused
                ? active
                : -1,
        feather,
        frames,
        bottom,
        tiles.current,
        stack,
        tab === 3 && textSheet !== "hidden" && !preview,
        !!primary || moving || sliding,false,cache,
      );
      if(compare&&beforeLayer.current){
        // Keep the same layout, but use the source layers before collage edits.
        paint(beforeLayer.current,images.map((img,i)=>motion.frames.current.get(i)??img),current.cells,
          places,aspect(current.r),outer,shapes,gap,round,color,Math.min(1280,previewSize),true,-1,feather,frames,bottom,undefined,
          {...stack,order:stack.order.filter(i=>i>=0)});
      }
      };
      motion.render.current=()=>renderLayers(liveLayers());
      renderLayers(layers);
    }
    const t = moving && drag ? stack.items[drag.k] : sliding && tab === 3 ? stack.items[stack.id] : null;
    if (t) {
      const c = canvas.current!;
      const surface = moving && drag ? floatingText.current! : c;
      const ctx = surface.getContext("2d")!;
      ctx.save();
      // Keep alignment hints above opaque stickers as well as text.
      if (surface !== c) {
        const bounds = surface.getBoundingClientRect(), rect = c.getBoundingClientRect();
        ctx.scale(surface.width / bounds.width, surface.height / bounds.height);
        ctx.translate(rect.left - bounds.left, rect.top - bounds.top);
        ctx.scale(rect.width / c.width, rect.height / c.height);
      }
      for (const a of [1 / 3, 0.5, 2 / 3]) {

        for (const vertical of [true, false]) {
          const aligned = (vertical ? t.x : t.y) === a;
          ctx.lineWidth = c.width / (aligned ? 210 : 600);
          ctx.setLineDash(aligned || a !== .5 ? [] : [c.width / 100, c.width / 100]);
          ctx.strokeStyle = aligned ? "#56eaff" : "#ffffff77";
          ctx.shadowColor = "#0009";
          ctx.shadowBlur = c.width / 400;
          ctx.beginPath();
          ctx.moveTo(vertical ? a * c.width : 0, vertical ? 0 : a * c.height);
          ctx.lineTo(
            vertical ? a * c.width : c.width,
            vertical ? c.height : a * c.height,
          );
          ctx.stroke();
        }
      }
      if ((drag?.second || sliding) && t.angle % 90 === 0) {
        const vertical = Math.abs(t.angle) === 90;
        const x = t.x * c.width, y = t.y * c.height;
        ctx.setLineDash([]);
        ctx.lineWidth = c.width / 210;
        ctx.strokeStyle = "#ffcf62";
        ctx.beginPath();
        ctx.moveTo(vertical ? x : 0, vertical ? 0 : y);
        ctx.lineTo(vertical ? x : c.width, vertical ? c.height : y);
        ctx.stroke();
        ctx.fillStyle = "#ffcf62";
        ctx.font = "bold " + c.width / 22 + "px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(t.angle + "°", c.width / 2, Math.min(c.height / 5, c.width / 14));
      }
      ctx.restore();
    }
  }, [
    moving,
    picked,
    cuts,
    textSheet,
    edit,
    images,
    template,
    frames,
    previewSize,
    fastPreview,
    bottom,
    stack.order,
    stack.items,
    stack.id,
    fontsVersion,
    tab,
    custom,
    outer,
    shapes,
    drop,
    places,
    gap,
    round,
    color,
    n,
    compare,preview,
    focused,
    sliding,
    all,
    feather,
    active,
  ]);
  function back() {
    if (busy) return exportJob?.abort();
    if (promptMode === "deleteFailed") return finishSaved(false);
    fail("");
    if (promptMode) prompt(null);
    else if (historyMenu) showHistory("");
    else if (crop) cropping(false);
    else if (preview) togglePreview();
    else if (edit) {
      if (baseline.current === fingerprint()) {
        if (draft.current) close();
        else discard();
      } else void saveDraft(true);
    } else close();
  }
  function startLayerMove(fullScreen: boolean) {
    dialog.current.querySelector<HTMLTextAreaElement>(".coTextTools textarea:focus")?.blur();
    if (!fullScreen) {
      setMoving(true);
      return;
    }
    // Measure the expanded stage before mapping the pointer to photo coordinates.
    flushSync(() => {
      setTab(3);
      setTextSheet("hidden");
      setMoving(true);
    });
  }

  function slideBefore(e:React.PointerEvent<HTMLDivElement>){
    const el=e.currentTarget,b=el.getBoundingClientRect()
    const value=Math.max(0,Math.min(100,100*(e.clientY-b.top)/b.height))
    el.style.setProperty("--split",value+"%")
    el.querySelector("input").value=String(value)
  }
  function isBlankTap(e: React.PointerEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) return true;
    const c = canvas.current;
    if (!preview || !c || e.target !== c) return false;
    // Touch targeting can promote a tap just outside the photo to the canvas.
    const box = c.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    if (x < 0 || y < 0 || x >= box.width || y >= box.height) return true;
    const { rects } = geometry(current.cells, box.width, box.height, outer, gap, frames, bottom);
    return hit(rects, x, y, stack.order) < 0 &&
      !stack.order.some(k => k < 0 && stack.contains(c, k, x / box.width, y / box.height));
  }

  function startGesture(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget;
    const box = canvas.getBoundingClientRect();
    if (preview || busy || images.length !== n) return;
    if (dragging.current) {
      const d = dragging.current;
      if (!d.second) {
        canvas.setPointerCapture(e.pointerId);
        if (!d.moved) startLayerMove(d.fullScreen);
        d.moved = true;
        trash.current.removeAttribute("data-show");
        d.second = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          baseAngle:
            stack.items[d.k].angle -
            (Math.atan2(e.clientY - d.py, e.clientX - d.px) * 180) / Math.PI,
          size: stack.items[d.k].size,
          distance: Math.max(1, Math.hypot(e.clientX - d.px, e.clientY - d.py)),
        };
      }
      return;
    }
    if (!pointers.current.size) {
      const x = e.clientX - box.left,
        y = e.clientY - box.top;
      const { rects } = geometry(
        current.cells,
        box.width,
        box.height,
        outer,
        gap,
        frames,
        bottom,
      );
      const photo = hit(rects, x, y, stack.order);
      for (const k of [...stack.order].reverse()) {
        if (k === photo && photo >= 0) break;
        if (k >= 0 || !stack.contains(canvas, k, x / box.width, y / box.height))
          continue;
        const t = stack.items[k];
        e.preventDefault();
        dragging.current = {
          moved: false,
          // Lock the mode for the entire gesture, including a second finger.
          fullScreen: tab < 0 || (tab === 3 && textSheet !== "open"),
          startX: e.clientX,
          startY: e.clientY,
          px: e.clientX,
          py: e.clientY,
          id: e.pointerId,
          k,
          x: x / box.width - t.x,
          y: y / box.height - t.y,
        };
        canvas.setPointerCapture(e.pointerId);
        stack.select(k);
        focusFrame(false);
        setAll(false);
        return;
      }
      lastTextTap.current = null;
      // Choose the closest interior edge, including seams outside the current selection.
      let side = -1,
        owner = -1,
        closest = 14;
      for (let i = rects.length - 1; i >= 0; i--) {
        const [a, b, c, d] = rects[i],
          cell = current.cells[i];
        const distances = [x - a, y - b, x - a - c, y - b - d];
        distances.forEach((dist, k) => {
          const axis = k % 2,
            edge = cell[axis] + (k >= 2 ? cell[axis + 2] : 0);
          const span = axis ? c : d,
            along = axis ? x - a : y - b;
          if (edge < 1e-5 || edge > 0.99999 || along < 0 || along > span)
            return;
          if (Math.abs(dist) >= Math.min(closest, (axis ? d : c) * 0.28))
            return;
          closest = Math.abs(dist);
          side = k;
          owner = i;
        });
      }
      if (side >= 0) {
        target.current = owner;
        select(owner);
        seam.current = {
          axis: side % 2,
          end: side >= 2,
          start: side % 2 ? e.clientY : e.clientX,
          cells: current.cells,
        };
      } else {
        target.current = hit(rects, x, y, stack.order);
        if (target.current < 0) {
          // Unoccupied canvas margins behave like the space outside the photo.
          if (e.isPrimary && e.button === 0)
            tapStart.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          return;
        }
        wasFocused.current = !all && focused && active === target.current;
        if (tab !== 3 || textSheet !== "hidden") select(target.current);
        press.current = [e.clientX, e.clientY];
        origin.current = places[target.current];
      }
    } else {
      if (seam.current) return;
      origin.current = null;
      setDrop(-1);
    }
    if (pointers.current.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  const pendingMove = useRef<{
    index: number;
    value: Placement;
    frame: number;
  } | null>(null);
  function flushMove() {
    const pending = pendingMove.current;
    if (!pending) return;
    pendingMove.current = null;
    cancelAnimationFrame(pending.frame);
    move(pending.index, pending.value);
  }
  useEffect(
    () => () => {
      if (pendingMove.current) cancelAnimationFrame(pendingMove.current.frame);
    },
    [],
  );
  const queuedLayer = useRef<{
    frame: number;
    k: number;
    change: Parameters<typeof stack.patch>[0];
  } | null>(null);
  function commitLayer() {
    const next = queuedLayer.current;
    if (!next) return;
    cancelAnimationFrame(next.frame);
    queuedLayer.current = null;
    stack.patch(next.change, next.k);
  }
  function moveLayer(change: Parameters<typeof stack.patch>[0], k: number) {
    queuedLayer.current = {
      k,
      change: { ...queuedLayer.current?.change, ...change },
      frame: queuedLayer.current?.frame ?? requestAnimationFrame(commitLayer),
    };
  }
  useEffect(
    () => () => {
      if (queuedLayer.current) cancelAnimationFrame(queuedLayer.current.frame);
    },
    [],
  );
  const trash = useRef<HTMLDivElement>(null);
  function nearTrash(e: React.PointerEvent) {
    const box = trash.current.lastElementChild.getBoundingClientRect();
    return Math.hypot(e.clientX - box.left - box.width / 2,
      e.clientY - box.top - box.height / 2) <= 52;
  }

  function endGesture(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragging.current;
    if (drag) commitLayer();
    if (
      drag?.second &&
      (drag.id === e.pointerId || drag.second.id === e.pointerId)
    ) {
      if (drag.id === e.pointerId) {
        drag.id = drag.second.id;
        drag.px = drag.second.x;
        drag.py = drag.second.y;
      }
      drag.second = undefined;
      const b = e.currentTarget.getBoundingClientRect(),
        t = stack.items[drag.k];
      drag.x = (drag.px - b.left) / b.width - t.x;
      drag.y = (drag.py - b.top) / b.height - t.y;
      return;
    }
    if (dragging.current?.id === e.pointerId) {
      const deleting = drag.fullScreen && e.type === "pointerup" &&
        trash.current.hasAttribute("data-show") && nearTrash(e);
      trash.current.removeAttribute("data-show");
      dragging.current = null;
      const tappedText = e.type === "pointerup" && !drag.moved && !stack.items[drag.k]?.image;
      const editText = tappedText && lastTextTap.current === drag.k && tab === 3 && textSheet === "open";
      lastTextTap.current = tappedText && !editText ? drag.k : null;
      flushSync(() => {
        setMoving(false);
        if (deleting) {
          stack.remove(drag.k);
          // Keep the same full-screen stage bounds as the drag.
          dismissTools(true);
        } else if (!drag.moved && e.type === "pointerup") {
          if (tappedText) stack.setTextTab(0);
          setTextSheet("open");
          setTab(3);
        }
      });
      if (editText) {
        const field = dialog.current?.querySelector<HTMLTextAreaElement>(
          ".coTextTools textarea",
        );
        field?.focus({ preventScroll: true });
        field?.select();
      }
      return;
    }
    if (!pointers.current.delete(e.pointerId) || pointers.current.size) return;
    setMoving(false);
    flushMove();
    const i = target.current;
    if (origin.current && e.type === "pointerup") {
      const box = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - box.left,
        y = e.clientY - box.top;
      const j = hit(
        geometry(
          current.cells,
          box.width,
          box.height,
          outer,
          gap,
          frames,
          bottom,
        ).rects,
        x,
        y,
        stack.order,
      );
      if (j >= 0 && j !== i) {
        swapPhotos(i, j);
        move(j, origin.current);
      } else if (j === i && press.current && tab === 3 && textSheet === "hidden") {
        dismissTools();
      } else if (j === i && press.current) {
        focusFrame(!wasFocused.current);
        if (!wasFocused.current && tab !== 1) setTab(2);
        else if (wasFocused.current && tab === 2) setTab(-1);
      }
    }
    origin.current = null;
    seam.current = null;
    setDrop(-1);
  }

  function updateGesture(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragging.current;
    if (d?.id === e.pointerId) {
      if (
        !d.moved &&
        Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4
      )
        return;
      d.px = e.clientX;
      d.py = e.clientY;
      if (!d.moved) startLayerMove(d.fullScreen);
      d.moved = true;
    }
    if (d?.second) {
      const s = d.second;
      if (s.id === e.pointerId) {
        s.x = e.clientX;
        s.y = e.clientY;
      }
      const angle = (s.baseAngle + Math.atan2(s.y - d.py, s.x - d.px) * 180 / Math.PI + 540) % 360 - 180;
      const axis = Math.round(angle / 90) * 90;
      moveLayer(
        {
          angle: Math.abs(angle - axis) <= 3 ? axis : angle,
          size: Math.min(
            stack.items[d.k].image ? 150 : 50,
            Math.max(
              1,
              (s.size * Math.hypot(s.x - d.px, s.y - d.py)) / s.distance,
            ),
          ),
        },
        d.k,
      );
      return;
    }
    if (d?.id === e.pointerId) {
      const b = e.currentTarget.getBoundingClientRect();
      if (d.fullScreen) trash.current.dataset.show = nearTrash(e) ? "drop" : "drag";
      const snap = (v: number, span: number) =>
        [1 / 3, 0.5, 2 / 3].find((a) => Math.abs(a - v) * span < 4) ?? clamp(v);
      moveLayer(
        {
          x: snap((e.clientX - b.left) / b.width - d.x, b.width),
          y: snap((e.clientY - b.top) / b.height - d.y, b.height),
        },
        d.k,
      );
      return;
    }
    const points = pointers.current;
    const old = points.get(e.pointerId);
    if (!old) return;
    if (origin.current && press.current) {
      if (
        Math.hypot(e.clientX - press.current[0], e.clientY - press.current[1]) <
        5
      )
        return;
      press.current = null;
    }
    setMoving(true);
    const next = { x: e.clientX, y: e.clientY };
    const other = [...points.values()].find((point) => point !== old);
    points.set(e.pointerId, next);
    const i = target.current;
    const box = e.currentTarget.getBoundingClientRect();
    const { rects, W, H } = geometry(
      current.cells,
      box.width,
      box.height,
      outer,
      gap,
      frames,
      bottom,
    );
    const drag = seam.current;
    if (drag) {
      const delta =
        ((drag.axis ? next.y : next.x) - drag.start) / (drag.axis ? H : W);
      resize(resizeCells(drag.cells, i, drag.axis, drag.end, delta));
      return;
    }
    if (origin.current) {
      const x = next.x - box.left,
        y = next.y - box.top;
      const j = hit(rects, x, y, stack.order);
      if (ghost.current)
        ghost.current.style.transform = `translate(${next.x}px,${next.y}px) translate(-50%,-60%)`;
      setDrop(j === i ? -1 : j);
      if (j !== i) return;
    }
    const image = adjusted(images[i], i);
    let [a, b, w, h] = rects[i];
    if (feather) {
      // Anchor pinch and pan to the expanded image, including the overlap.
      const r = blendRadius(rects, box.width, box.height, feather);
      const m = margins(a, b, w, h, r, box.width, box.height);
      a -= m.left;
      b -= m.top;
      w += m.left + m.right;
      h += m.top + m.bottom;
    }
    const p = pendingMove.current?.value ?? places[i];
    const { width: iw, height: ih } = image;
    const distance = (point: typeof next) =>
      other ? Math.max(1, Math.hypot(point.x - other.x, point.y - other.y)) : 1;
    const z = Math.max(1, Math.min(4, (p.z * distance(next)) / distance(old)));
    const scale = Math.max(w / iw, h / ih);
    function offset(
      value: number,
      size: number,
      span: number,
      start: number,
      from: number,
      to: number,
      second?: number,
    ) {
      const anchor =
        (second === undefined ? from : (from + second) / 2) - start;
      const delta = (to - from) / points.size;
      const overflow = size * z - span;
      return overflow > 0
        ? clamp(
            (((anchor + value * Math.max(0, size * p.z - span)) * z) / p.z -
              anchor -
              delta) /
              overflow,
          )
        : 0.5;
    }
    const value = {
      ...p,
      z,
      x: offset(p.x, iw * scale, w, box.left + a, old.x, next.x, other?.x),
      y: offset(p.y, ih * scale, h, box.top + b, old.y, next.y, other?.y),
    };
    {
      // Accumulate both fingers' deltas before committing a preview frame.
      pendingMove.current = {
        index: i,
        value,
        frame: pendingMove.current?.frame ?? requestAnimationFrame(flushMove),
      };
    }
  }

  function move(i: number, p: Placement) {
    setPlaces((old) => old.map((v, k) => (k === i ? p : v)));
  }
  // Compose motion frames through the same layout, transforms and overlay order as stills.
  function moviePainter(hidden:Set<number>){
    const cache=stillCache(hidden)
    const layers:CanvasImageSource[]=images.map((img,i)=>picked[i].video||hidden.has(i)?null:adjusted(img,i))
    const movieTiles:BlendCache[]=[]
    return (out:HTMLCanvasElement,sources:Map<number,OffscreenCanvas>,size:number,changed:ReadonlySet<number>)=>{
      for(const [i,src] of sources){
        if(hidden.has(i)||!changed.has(i))continue
        layers[i]=clipLayer(src,i)
        if(movieTiles[i])movieTiles[i].source=undefined
      }
      paint(out,layers,current.cells,places,aspect(current.r),outer,shapes,gap,round,color,size,true,-1,feather,frames,bottom,movieTiles,stack,false,false,true,cache)
    }
  }
  async function finishSaved(remove: boolean) {
    prompt(null);
    if (remove && draft.current) {
      setBusy("กำลังลบแบบร่าง");
      try {
        await deleteDrafts([draft.current]);
      } catch {
        prompt("deleteFailed");
        return;
      } finally {
        setBusy("");
      }
    }
    close();
    openSaved.current?.();
  }
  async function finish(removeDraft: boolean) {
    if (busy || promptMode !== "confirmSave") return;
    prompt(null);
    fail("");
    const job = new AbortController();
    const { signal } = job;
    setExportJob(job);
    setBusy("กำลังบันทึก");
    const output = document.createElement("canvas");
    try {
      if(primary){
        motion.releasePreview.current();
        await readyFonts(stack.items)
        const clips=new Map<number,File>()
        const {rects}=geometry(current.cells,movieW,movieH,outer,gap,frames,bottom);
        const hidden=occluded(rects)
        clips.set(leader,await original(primary))
        for(const [i,p] of picked.entries()){
          signal.throwIfAborted()
          if(p.video&&i!==leader&&!hidden.has(i))clips.set(i,await original(p))
        }
        const {movie}=await import("./collageVideo")
        setBusy("กำลังส่งออกวิดีโอ")
        setMovieProgress(0)
        const {file}=await movie(clips,grades,aspect(current.r),signal,setMovieProgress,keepInfo,moviePainter(hidden),movieEdge,movieMbps,
          (i,w,h)=>{
            // Cover the visible tile at export resolution, including manual zoom.
            if (feather || places[i].crop || grades[i]?.crop) return 1;
            const [,,cw,ch]=rects[i];
            return Math.max(cw/w,ch/h)*places[i].z*1.05;
          },timings,primary.videoGrade,hidden.has(leader))
        setMovieProgress(undefined)
        setBusy("กำลังบันทึกลงคลัง")
        signal.throwIfAborted()
        const open=await save([file],{signal,onCommit:()=>setExportJob(null)})
        if(!open)throw Error("บันทึกวิดีโอไม่ได้")
        openSaved.current=open
        await finishSaved(removeDraft)
        return
      }
      // Decode one full-size source at a time, retaining only the output canvas.
      const r = aspect(current.r);
      const size = 3072;
      output.width = Math.round(size * Math.min(1, r));
      output.height = Math.round(size / Math.max(1, r));
      const ctx = output.getContext("2d")!;

      ctx.fillStyle = color;
      if (!feather) ctx.fillRect(0, 0, output.width, output.height);
      await readyFonts(stack.items);
      let count = 0;
      for (const i of stack.order) {
        signal.throwIfAborted();
        if (i < 0) {
          drawItem(ctx, stack.items[i]);
          continue;
        }
        const p = picked[i];
        setBusy("กำลังบันทึก " + ++count + "/" + n);
        const bitmap = await createImageBitmap(
          p.file ??
            (await load(p, false, {
              type: "image/png",
              quality: 100,
              ratio: 0,
              limit: size,
              metadata: false,
            })),
        );
        try {
          signal.throwIfAborted();
          const layer: CanvasImageSource[] = [];
          layer[i] = processed(bitmap, places[i]);
          paint(
            output,
            layer,
            current.cells,
            places,
            r,
            outer,
            shapes,
            gap,
            round,
            color,
            size,
            false,
            -1,
            feather,
            frames,
            bottom,
          );
        } finally {
          bitmap.close();
        }
      }
      roundBottom(ctx, bottom, round);
      const transparent = color === "transparent" || (bottom > 0 && round > 0);
      const type = transparent ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) =>
        output.toBlob(resolve, type, 0.95),
      );
      signal.throwIfAborted();
      const source=keepInfo?await original(picked[0]):null
      const tagged=source&&blob?await preserve(source,blob,output.width,output.height):blob
      const file = tagged && new File([tagged], "StudioBN-" + Date.now() +
        (transparent ? ".png" : ".jpg"), { type,lastModified:source?.lastModified??Date.now() });
      const open = file && await save([file], {
        signal,
        onCommit: () => setExportJob(null),
      });
      if (signal.aborted) return;
      if (!open) throw Error("บันทึกภาพไม่ได้ กรุณาตรวจสอบพื้นที่ว่าง");
      openSaved.current = open;
      await finishSaved(removeDraft);
    } catch (e) {
      if (signal.aborted) return;
      fail(e.message || "บันทึกภาพไม่ได้ กรุณาลองอีกครั้ง");
    } finally {
      setMovieProgress(undefined);
      setExportJob(null);
      output.width = 1;
      setBusy("");
    }
  }
  async function replacePhoto(file: File, signal?: AbortSignal) {
    const media=await localMedia(file)
    const img=media.video?await poster(media):new Image()
    if(!media.video){img.src=media.src;await img.decode()}
    signal?.throwIfAborted()
    pick(old=>old.map((v,i)=>i===active?media:v))
    setImages((old) => old.map((v, i) => (i === active ? img : v)));
    move(active, initial);
  }
  const icons = React.useMemo(
    () =>
      templates.map((t) => {
        const id = ratios.indexOf(t.r) * options.length + t.i;
        const r = aspect(t.r),
          w = 48 * Math.min(1, r),
          h = 48 / Math.max(1, r);
        return (
          <button
            key={id}
            aria-label={"แม่แบบ " + (t.i + 1) + " " + t.r}
            aria-pressed={template === t}
            onClick={() => choose(id)}
          >
            <svg viewBox="-2 -2 52 52">
              <g
                transform={`translate(${(48 - w) / 2} ${(48 - h) / 2})`}
                stroke="currentColor"
                strokeWidth="1.8"
                fill="#24252a"
              >
                <rect width={w} height={h} rx="3" />
                {t.cells.map(([x, y, a, b], i) => (
                  <rect
                    key={i}
                    x={x * w}
                    y={y * h}
                    width={a * w}
                    height={b * h}
                    rx="1.6"
                  />
                ))}
              </g>
            </svg>
          </button>
        );
      }),
    [templates, template, options],
  );
  const grid = useRef<HTMLDivElement>(null),
    rows = useRef<HTMLDivElement>(null);
  const { count, block, handlers } = useGalleryZoom(
    grid,
    rows,
    !edit && !openingDraft,
    "StudioBN.collage.columns",
    4,
  );
  const library = React.useMemo<Photo[]>(
    () => [...local, ...photos],
    [local, photos],
  );
  const byId = React.useMemo(
    () => new Map(library.map((p) => [p.id, p])),
    [library],
  );
  const selectIds = React.useCallback(
    (ids: string[]) => {
      fail("");
      pick(ids.map((id) => byId.get(id)!));
    },
    [byId],
  );
  const ignore = React.useCallback(() => {}, []);
  useGallerySwipe(
    grid,
    !edit && !openingDraft,
    picked.map((p) => p.id),
    selectIds,
    ignore,
    block,
    12,
  );
  const entry = places[active] ?? initial;
  function hasCrop(entry: Placement) {
    return (
      !!entry.crop &&
      [
        "crop",
        "x",
        "y",
        "rotation",
        "ratio",
        "angle",
        "mirror",
        "distortion",
        ...Object.keys(shapeDefaults),
      ].some(
        (key) => Number(entry.crop[key] ?? 0) !== Number(defaults[key] ?? 0),
      )
    );
  }
  function isEdited(entry: Placement) {
    return (
      entry.z !== 1 ||
      entry.x !== initial.x ||
      entry.y !== initial.y ||
      Object.values(entry.adjustments ?? {}).some((v) => v !== 0) ||
      hasCrop(entry)
    );
  }
  const edited = all
    ? places.some((p) => Object.values(p.adjustments ?? {}).some(Boolean))
    : isEdited(entry);
  function changed(group: typeof light) {
    return (all ? places : [entry]).some((p) =>
      group.some(([key]) => !!p.adjustments?.[key]),
    );
  }
  useEffect(() => {
    if (tab !== 2) setAll(false);
  }, [tab]);
  function slider(
    label: string,
    value: number,
    set: (v: number) => void,
    min = 0,
    max = 100,
    step = 1,
    gradient?: string,
  ) {
    if (step === 1) value = Math.round(value);
    const displayed = step === 0.1 ? Math.round(value) : value;
    return (
      <div key={label} className="slider thumbOnly">
        <span>
          {label}
          <output>
            {min < 0 && displayed > 0 ? "+" : ""}
            {step === 0.01 ? value.toFixed(2) : displayed}
            {label === "ซูม" ? "%" : ""}
          </output>
        </span>
        <ThumbRange
          {...{ label, value, min, max, step, gradient, set }}
          reset={() => set(({"ความทึบ":100,"แนวนอน":50,"แนวตั้ง":50,"ขนาด":max===150?40:7,"ระยะบรรทัด":145} as Record<string,number>)[label]??Math.max(0, min))}
          end={() => {}}
        />
      </div>
    );
  }
  return createPortal(
    <dialog
      className="collage"
      data-cinema={cinema||undefined}
      data-preview={preview || undefined}
      data-floating-tabs={(floatingTabs && tab < 0) || undefined}
      ref={dialog}
      onPointerDownCapture={(e) => {
        if (e.target !== canvas.current) lastTextTap.current = null;
        if ((e.target as Element).closest(".coTop")) tapStart.current = null;
      }}
      onClick={(e) => {
        // Wait for the click so the restored toolbar cannot receive the same tap.
        if (edit && !busy && e.target === e.currentTarget) dismissTools();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        back();
      }}
    >
      {toolkit.popup}
      {cinema&&<button className="uxExit" aria-label="ออกจากพรีวิวเต็มจอ" onClick={togglePreview}/>}
      {optionsMode&&<CollageOptions clips={clipsOnly} mode={optionsMode} cuts={{...cuts,lead:primary?.id}} apply={setCuts} close={()=>configure(null)} count={n}
       layout={{slots:stack.order.filter(i=>i>=0),index,custom:current.cells,savedOuter,savedGap,savedRound,savedBottom,background,feather,byLayout:{[current.i]:byLayout[current.i]},shapes}}
       restore={({slots,...layout})=>{
         let j=0
         if(slots?.length===n)stack.applyVersion(stack.order.map(i=>i<0?i:slots[j++]),stack.items)
         applyRecipe({...recipe,...layout})
         setFilter("ทั้งหมด")
         focusFrame(false)
       }}/>}
      {!openingDraft && (
        <>
          <div className={edit ? "coTop editorHead" : "coTop galleryUtilities"}>
            <button type="button" className="backToLibrary" aria-label="กลับ" onClick={(e) => {
              e.stopPropagation();
              back();
            }}>
              <ChevronLeft />
            </button>
            <div className={edit ? "editorActions" : "coPickerActions"}>
            {edit && (
              <button
                className="historyToggle"
                disabled={preview}
                aria-label="ประวัติการแก้ไข"
                aria-expanded={!!historyMenu}
                onClick={() => showHistory(historyMenu ? "" : "actions")}
              >
                <Undo2 />
              </button>
            )}
            {edit && primary && (
              <><button className="coHD" aria-label="พรีวิว HD" aria-pressed={hd} onClick={()=>setHd(!hd)}>HD</button>
              <button className="coPlayback" aria-label={motion.playing?"หยุดวิดีโอ":"เล่นวิดีโอ"}
                onClick={()=>motion.setPlaying(!motion.playing)}>
                {motion.playing?<Pause/>:<Play/>}
              </button></>
            )}
            {edit ? (
              <button
                className="coPreview"
                aria-label={preview ? "แก้ไข" : "ดูตัวอย่าง"}
                onClick={() => {
                  togglePreview();
                }}
              >
                {preview ? <EyeOff /> : <Eye />}
              </button>
            ) : (
              <span className="coHeading">ต่อภาพ</span>
            )}
            {edit ? (
              <button
                className="coPrimary"
                aria-label="บันทึก"
                disabled={images.length !== n || !!busy}
                onClick={() => prompt("confirmSave")}
              >
                <Download />
              </button>
            ) : (
              <button
                className="coLaunch"
                disabled={n === 12}
                onClick={() => files.current?.click()}
              >
                <ImagePlus />
                เพิ่มรูปและวิดีโอ
              </button>
            )}
            {edit && (
              <button
                className="coIcon"
                aria-label="เพิ่มเติม"
                onClick={() => prompt("more")}
              >
                <Ellipsis />
              </button>
            )}
            </div>
          </div>
            {historyMenu && (
              <div
                className="historyBackdrop coHistory"
                onClick={() => showHistory("")}
              >
                <div
                  className="historyPanel"
                  onClick={(e) => e.stopPropagation()}
                >
                  {historyMenu === "actions" ? (
                    <>
                      <div className="historySteps">
                        <button
                          aria-label="ย้อนกลับ"
                          disabled={cursor.current <= 0}
                          onClick={() => goToVersion(cursor.current - 1)}
                        >
                          <Undo2 />
                        </button>
                        <button
                          aria-label="ทำซ้ำ"
                          disabled={
                            cursor.current >= versions.current.length - 1
                          }
                          onClick={() => goToVersion(cursor.current + 1)}
                        >
                          <Redo2 />
                        </button>
                      </div>
                      <button
                        disabled={cursor.current <= 0}
                        onClick={() => goToVersion(0)}
                      >
                        <RotateCcw />
                        เริ่มต้น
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
                      {versions.current
                        .map((_, i) => (
                          <button
                            key={i}
                            aria-current={i === cursor.current}
                            onClick={() => goToVersion(i)}
                          >
                            {i === cursor.current && <Check />}
                            {i ? "ครั้งที่ " + i : "เริ่มต้น"}
                          </button>
                        ))
                        .reverse()}
                    </>
                  )}
                </div>
              </div>
            )}
          {saved && (
            <div className="coSaved" role="status">
              บันทึกแบบร่างแล้ว
            </div>
          )}
          {promptMode && (
            <div className="coShade" onClick={() => promptMode === "deleteFailed" ? finishSaved(false) : prompt(null)}>
              <div
                role="dialog"
                aria-modal="true"
                aria-label={promptMode === "confirmSave" ? "ยืนยันการบันทึก" : "แบบร่าง"}
                onClick={(e) => e.stopPropagation()}
              >
                {promptMode==="confirmSave"&&<>
                  <ExportInfo keep={keepInfo} change={setKeepInfo}/>
                  {primary&&<label className="coResolution">ความละเอียด
                    <select aria-label="ความละเอียดวิดีโอ" value={movieEdge} onChange={e=>setMovieEdge(+e.target.value)}>
                      {[960,1280,1440,1920,2560,3840].map(edge=><option key={edge} value={edge}>
                        {movieDimensions(aspect(current.r),edge).join(" × ")} px
                      </option>)}
                    </select>
                  </label>}
                  {primary&&<label className="coResolution">คุณภาพไฟล์
                    <select aria-label="คุณภาพไฟล์" value={quality} onChange={e=>setQuality(+e.target.value)}>
                      <option value={0.55}>ประหยัดพื้นที่</option>
                      <option value={1}>มาตรฐาน</option>
                      <option value={2.5}>สูง</option>
                    </select>
                  </label>}
                  {primary&&<small>MP4 · {primary.name} · {clock(movieDuration)} · พื้นใสจะเป็นสีดำ</small>}
                </>}
                {promptMode === "deleteFailed" ? <>
                  <strong>บันทึกแล้ว แต่ลบแบบร่างไม่ได้</strong>
                  <button onClick={() => finishSaved(false)}>ตกลง</button>
                </> : <>
                  {promptMode === "more" ? (
                    <><button onClick={() => saveDraft(false)}>บันทึกแบบร่าง</button>
                    <UXActions vertical={false} flip={()=>{prompt(null);togglePreview();motion.setPlaying(false);split(true)}} tools={{open:()=>{prompt(null);toolkit.open()}}} full={()=>{prompt(null);full(true);togglePreview()}}/></>
                  ) : draft.current ? <>
                    <strong>หลังบันทึก ต้องการลบแบบร่างนี้ไหม?</strong>
                    <button onClick={() => finish(false)}>บันทึกและเก็บแบบร่างไว้</button>
                    <button onClick={() => finish(true)}>บันทึกและลบแบบร่าง</button>
                  </> : <>
                    <strong>บันทึก{primary?"วิดีโอ":"ภาพ"}ลงคลังไหม?</strong>
                    <button onClick={() => finish(false)}>บันทึก{primary?"วิดีโอ":"ภาพ"}</button>
                  </>}
                  <button onClick={() => prompt(null)}>ยกเลิก</button>
                </>}
              </div>
            </div>
          )}
          {error && <div role="alert">{error}</div>}
          {!edit ? (
            <>
              <input
                hidden
                multiple
                type="file"
                accept="image/*,video/*"
                ref={files}
                onChange={async(e)=>{
                  const all=Array.from(e.target.files||[])
                  e.target.value=""
                  const batch:Photo[]=[]
                  try{
                    for(const file of all.slice(0,12-n)){
                      if(file.type.startsWith("video/"))setBusy("กำลังเปิดวิดีโอ")
                      batch.push(await localMedia(file))
                    }
                    fail(batch.length<all.length?"เลือกได้สูงสุด 12 รายการ":"")
                    setLocal([...batch,...local])
                    pick([...picked,...batch])
                  }catch(e){fail(e.message)}finally{setBusy("")}
                }}
              />
              <div
                className="coGrid"
                ref={grid}
                data-columns={count}
                {...handlers}
              >
                <div ref={rows}>
                  {Array.from(
                    { length: Math.ceil(library.length / count) },
                    (_, row) => (
                      <div
                        className="photoRow"
                        style={{
                          width:
                            (Math.min(count, library.length - row * count) *
                              100) /
                              count +
                            "%",
                        }}
                        key={row}
                      >
                        {library
                          .slice(row * count, (row + 1) * count)
                          .map((p) => {
                            const ratio =
                              p.aspect ||
                              (p.width && p.height ? p.width / p.height : 1);
                            const order = picked.findIndex(
                              (v) => v.id === p.id,
                            );
                            return (
                              <button
                                key={p.id}
                                data-tile={p.id}
                                style={{
                                  flex: ratio,
                                  aspectRatio: String(ratio),
                                }}
                                aria-label={p.name}
                                aria-pressed={order >= 0}
                                disabled={order < 0 && n === 12}
                                onClick={() => {
                                  if (performance.now() < block.current) return;
                                  fail("");
                                  pick(
                                    order < 0
                                      ? [...picked, p]
                                      : picked.filter((v) => v.id !== p.id),
                                  );
                                }}
                              >
                                <img
                                  draggable={false}
                                  onLoad={(e) => {
                                    if (!p.file) return;
                                    const tile = e.currentTarget.parentElement!;
                                    const aspect =
                                      e.currentTarget.naturalWidth /
                                      e.currentTarget.naturalHeight;
                                    tile.style.flex = String(aspect);
                                    tile.style.aspectRatio = String(aspect);
                                  }}
                                  src={p.src}
                                  loading="lazy"
                                  alt=""
                                />
                                {p.video&&<span className="coMovie">▶ {clock(p.duration)}</span>}
                                {order >= 0 && <b>{order + 1}</b>}
                              </button>
                            );
                          })}
                      </div>
                    ),
                  )}
                </div>
                {!library.length && (
                  <button
                    className="coEmpty"
                    onClick={() => files.current?.click()}
                  >
                    <ImagePlus />
                    เลือกรูปหรือวิดีโอจากเครื่อง
                  </button>
                )}
              </div>
              <div className="coTray">
                <div className="coTop">
                  เลือกแล้ว {n} / 12 รายการ
                  <button
                    className="coPrimary coLaunch"
                    disabled={!n || !!busy}
                    onClick={() => openPhotos()}
                  >
                    <LayoutGrid />
                    ต่อภาพ
                  </button>
                </div>
                <div className="coRow">
                  {picked.map((p, i) => (
                    <button
                      key={p.id}
                      aria-label={"เอารูปที่ " + (i + 1) + " ออก"}
                      onClick={() => pick(picked.filter((v) => v !== p))}
                    >
                      <img src={p.src} alt="" />
                      <X />
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <img
                ref={ghost}
                className="coGhost"
                alt=""
                hidden={drop < 0}
                src={picked[active]?.src}
              />
              <div
                className="coStage"
                data-moving={(moving && dragging.current?.fullScreen) || undefined}
                onPointerDownCapture={(e) => {
                  if (
                    e.button !== 0 ||
                    !e.isPrimary ||
                    busy || !isBlankTap(e)
                  ) {
                    tapStart.current = null;
                    return;
                  }
                  tapStart.current = {
                    id: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                  };
                }}
                onPointerMoveCapture={(e) => {
                  const t = tapStart.current;
                  if (t && Math.hypot(t.x - e.clientX, t.y - e.clientY) > 6)
                    tapStart.current = null;
                }}
                onPointerCancel={() => {
                  tapStart.current = null;
                }}
                onPointerUp={(e) => {
                  const start = tapStart.current;
                  if (start?.id === e.pointerId && !busy &&
                      Math.hypot(start.x - e.clientX, start.y - e.clientY) <= 6)
                    dismissTools();
                  tapStart.current = null;
                }}
              >
                {compare&&<div className="split coCompare" data-horizontal="" onPointerDown={e=>{
                  e.currentTarget.setPointerCapture(e.pointerId);slideBefore(e)
                }} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))slideBefore(e)}}>
                  <canvas ref={beforeLayer}/>
                  <span>ก่อน</span><span>หลัง</span>
                  <div className="divider"><ChevronsLeftRight/></div>
                  <input type="range" min={0} max={100} defaultValue={50} aria-label="เปรียบเทียบก่อนและหลัง" aria-orientation="vertical" onChange={e=>e.currentTarget.parentElement.style.setProperty("--split",e.target.value+"%")}/>
                </div>}
                <canvas
                  className={color === "transparent" ? "coClear" : undefined}
                  ref={canvas}
                  style={{
                    width:primary ? `min(98cqw, calc(96cqh * ${aspect(current.r)}))` : undefined,
                    transform: preview
                        ? `translate(${view.offset[0] * (view.zoom - 1) * 50}%,${view.offset[1] * (view.zoom - 1) * 50}%) scale(${view.zoom})`
                        : "",
                  }}
                  onMouseDown={(e) => {
                    if (
                      dialog.current?.querySelector(
                        ".coTextTools textarea:focus",
                      )
                    )
                      e.preventDefault();
                  }}
                  onPointerDown={preview ? gestures.down : startGesture}
                  onPointerMove={preview ? gestures.move : updateGesture}
                  onPointerUp={preview ? gestures.up : endGesture}
                  onPointerCancel={preview ? gestures.up : endGesture}
                  onLostPointerCapture={preview ? gestures.up : endGesture}
                  onDoubleClick={() => {
                    if (preview)
                      setView({ zoom: view.zoom > 1 ? 1 : 2, offset: [0, 0] });
                  }}
                  onWheel={(e) => {
                    if (preview)
                      setView((old) => ({
                        ...old,
                        zoom: Math.max(
                          1,
                          Math.min(16, old.zoom * Math.exp(-e.deltaY * 0.002)),
                        ),
                      }));
                  }}
                />
                {tab === 3 &&
                  textSheet !== "hidden" &&
                  !moving &&
                  !preview &&
                  !typing &&
                  stack.handles(canvas.current, setResizingText)}
              </div>
                <div
                  ref={panel}
                  data-text={tab === 3 ? textSheet : undefined}
                  data-overlay={tab >= 0 || undefined}
                  className={tabsOnly ? "coPanel coCollapsed" : "coPanel"}
                  onTouchStart={(e) => {
                    swipe.current =
                      (e.target as Element).closest(
                        ".coTitle,.coTabs,.coLayouts",
                      ) && e.touches.length === 1
                        ? [e.touches[0].clientX, e.touches[0].clientY]
                        : null;
                  }}
                  onTouchMove={(e) => {
                    if (
                      !swipe.current ||
                      e.touches.length !== 1 ||
                      !(e.target as Element).closest(".coLayouts")
                    )
                      return;
                    const dx = e.touches[0].clientX - swipe.current[0],
                      dy = e.touches[0].clientY - swipe.current[1];
                    if (Math.abs(dx) > Math.abs(dy)) slide(dx);
                  }}
                  onTouchEnd={swipeEnd}
                  onTouchCancel={() => {
                    if (swipe.current) settle();
                    swipe.current = null;
                  }}
                >
                  {!tabsOnly && (
                    <div className="coTitle">
                      <span>
                        {tab === 1 && localFrame && frameTool === 0
                          ? "กรอบ · รูปที่ " + (active + 1)
                          : ["แม่แบบ", "กรอบ", "จัดรูป", "ข้อความ", "เลเยอร์"][tab]}
                      </span>
                      {tab===0&&<button onClick={()=>configure("templates")}>ของฉัน</button>}
                      {tab===0&&primary&&<button onClick={()=>configure("clips")}>ช่วงคลิป</button>}
                      {tab === 1 && localFrame && frameTool === 0 && (
                        <button onClick={() => focusFrame(false)}>ทั้งภาพ</button>
                      )}
                      {tab === 2 && n > 1 && (
                        <button
                          aria-pressed={all}
                          onClick={() => {
                            setAll(!all);
                            focusFrame(true);
                            if (photoTool === 3) setPhotoTool(0);
                          }}
                        >
                          เลือกทุกรูป
                        </button>
                      )}
                      {tab === 2 && edited && (
                        <button
                          aria-label="รีเซ็ต"
                          onClick={() =>
                            all
                              ? setPlaces((old) =>
                                  old.map((p) => ({
                                    ...p,
                                    adjustments: undefined,
                                  })),
                                )
                              : move(active, initial)
                          }
                        >
                          <RotateCcw />
                        </button>
                      )}
                      {tab === 3 && stack.items[stack.id] && (
                        <button aria-label={textSheet === "folded" ? "ขยายเมนู" : "หุบเมนู"}
                          aria-expanded={textSheet === "open"}
                          onClick={() => setTextSheet(textSheet === "folded" ? "open" : "folded")}>
                          {textSheet === "folded" ? <ChevronUp /> : <ChevronDown />}
                        </button>
                      )}
                      {tab === 3 && stack.actions()}
                      <button onClick={finishPanel}>เสร็จสิ้น</button>
                    </div>
                  )}
                  {tabsOnly ? null : tab === 0 ? (
                    <>
                      <div className="coRow" ref={ratioRow}>
                        {["ทั้งหมด", ...ratios].map((r) => (
                          <button
                            key={r}
                            aria-pressed={filter === r}
                            onClick={() => changeRatio(r)}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <div className="coViewport">
                        <div className="coTrack" ref={track}>
                          {pages.map(
                            (r, i) =>
                              Math.abs(i - page) <= 1 && (
                                <div
                                  key={r}
                                  className={
                                    i === page
                                      ? "coLayouts"
                                      : "coLayouts coNeighbor"
                                  }
                                  inert={i !== page}
                                  style={{ left: (i - page) * 100 + "%" }}
                                >
                                  {i === 0
                                    ? mixed.map(
                                        (t) =>
                                          icons[
                                            ratios.indexOf(t.r) *
                                              options.length +
                                              t.i
                                          ],
                                      )
                                    : icons.slice(
                                        (i - 1) * options.length,
                                        i * options.length,
                                      )}
                                </div>
                              ),
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <SliderActivity.Provider value={setSliding}>
                      {tab === 3 ? (
                        stack.tools(slider)
                      ) : tab === 4 ? (
                        stack.list(images, focused ? active : stack.id, select)
                      ) : tab === 1 ? (
                        <div
                          className="coBorders coTools"
                          data-compact={frameTool !== 0 || undefined}
                        >
                          <div className="coSettings" key={frameTool}>
                            {frameTool === 0 ? (
                              <>
                                {slider(
                                  "กรอบนอก",
                                  selectedFrame?.outer ??
                                    (localFrame ? 0 : outer),
                                  (v) => adjustFrame("outer", v),
                                )}
                                {slider(
                                  "ขอบล่าง",
                                  selectedFrame?.bottom ?? (localFrame ? 0 : bottom),
                                  (v) => adjustFrame("bottom", v),
                                  0,
                                  300,
                                )}
                                {slider(
                                  "กรอบใน",
                                  selectedFrame?.gap ?? (localFrame ? 0 : gap),
                                  (v) => adjustFrame("gap", v),
                                  0,
                                  65,
                                )}
                                {n > 1 &&
                                  !localFrame &&
                                  slider("ไร้รอยต่อ", feather, (v) => {
                                    focusFrame(false);
                                    setFeather(v);
                                  })}
                                {slider(
                                  "มุมมน",
                                  selectedFrame?.round ?? round,
                                  (v) => adjustFrame("round", v),
                                  0,
                                  50,
                                )}
                              </>
                            ) : frameTool === 1 ? (
                              <div className="coRow">
                                {["สี่เหลี่ยม", "วงรี", "ข้าวหลามตัด"].map(
                                  (name, i) => (
                                    <button
                                      aria-label={name}
                                      key={name}
                                      aria-pressed={shapes[active] === name}
                                      onClick={() => {
                                        focusFrame(true);
                                        setFeather(0);
                                        shape(
                                          shapes.map((v, i) =>
                                            i === active ? name : v,
                                          ),
                                        );
                                      }}
                                    >
                                      {React.createElement(
                                        [Square, Circle, Diamond][i],
                                      )}
                                    </button>
                                  ),
                                )}
                              </div>
                            ) : (
                              <>
                                <ColorPalette
                                  title="สีพื้นหลัง"
                                  allowTransparent
                                  choices={Object.fromEntries(
                                    [
                                      "#ffffff",
                                      "#111111",
                                      "#eee2ce",
                                      "#ffbaba",
                                      "#abcace",
                                      "#a3c1ff",
                                    ].map((c) => [c, c]),
                                  )}
                                  active={background}
                                  fallback="#ffffff"
                                  update={(c) => setColor(c ?? null)}
                                />
                              </>
                            )}
                          </div>
                          <div className="coActions">
                            {[Frame, Shapes, Palette].map((Icon, i) => (
                              <button
                                key={i}
                                data-edited={frameMarks[i]}
                                aria-pressed={frameTool === i}
                                onClick={() => setFrameTool(i)}
                              >
                                <Icon />
                                {["ระยะห่าง", "รูปร่าง", "พื้นหลัง"][i]}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div
                          className="coPhoto coTools"
                          data-compact={photoTool >= 2 || undefined}
                        >
                          <div className="coSettings" key={photoTool}>
                            {photoTool === 3
                              ? slider(
                                  "ซูม",
                                  Math.round(entry.z * 100),
                                  (v) => move(active, { ...entry, z: v / 100 }),
                                  100,
                                  400,
                                )
                              : [light, colors, blurControls][photoTool].map(
                                  ([
                                    key,
                                    label,
                                    min = -100,
                                    max = 100,
                                    step = 1,
                                    gradient,
                                  ]) =>
                                    slider(
                                      String(label),
                                      entry.adjustments?.[key] ?? 0,
                                      (v) =>
                                        setPlaces((old) =>
                                          old.map((p, i) => {
                                            if (!all && i !== active) return p;
                                            const adjustments = { ...p.adjustments, [key]: v };
                                            if (!v) delete adjustments[key];
                                            // A neutral photo should use its original pixels.
                                            return {
                                              ...p,
                                              adjustments: Object.values(adjustments).some(Boolean)
                                                ? adjustments : undefined,
                                            };
                                          }),
                                        ),
                                      +min,
                                      +max,
                                      +step,
                                      gradient as string,
                                    ),
                                )}
                          </div>
                          <div className="coActions">
                            {[Sun, Thermometer, Aperture, ZoomIn].map((Icon, i) => (
                              <button
                                key={i}
                                aria-pressed={photoTool === i}
                                data-edited={
                                  [
                                    changed(light),
                                    changed(colors),
                                    changed(blurControls),
                                    entry.z !== 1 ||
                                      entry.x !== 0.5 ||
                                      entry.y !== 0.5,
                                  ][i] || undefined
                                }
                                onClick={() => {
                                  if (i === 3) setAll(false);
                                  setPhotoTool(i);
                                }}
                              >
                                <Icon />
                                {["แสง", "สี", "เบลอ", "ซูม"][i]}
                              </button>
                            ))}
                            <button
                              data-edited={hasCrop(entry) || undefined}
                              onClick={() => {
                                setAll(false);
                                cropping(true);
                              }}
                            >
                              <Crop aria-hidden="true" />
                              ครอป
                            </button>
                            <button
                              onClick={() => {
                                setAll(false);
                                files.current?.click();
                              }}
                            >
                              <ImagePlus aria-hidden="true" />
                              แทนที่
                            </button>
                            <input
                              ref={files}
                              hidden
                              type="file"
                              accept="image/*,video/*"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                try {
                                  await replacePhoto(file);
                                } catch {
                                  fail("เปิดรูปไม่ได้");
                                }
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </SliderActivity.Provider>
                  )}
                  <div className="coTabs">
                    {toolkit.order.map(i=>{const Icon=[LayoutGrid,Frame,SlidersHorizontal,Type,Layers][i];return (
                        <button
                          key={i}
                          data-edited={
                            i === 1
                              ? frameMarks.some(Boolean)
                              : i === 3
                                ? stack.order.some((k) => k < 0)
                                : i === 2 && places.some(isEdited)
                          }
                          aria-label={
                            ["แม่แบบ", "กรอบ", "จัดรูป", "ข้อความ", "เลเยอร์"][i]
                          }
                          data-favorite={toolkit.star(i)||undefined} aria-pressed={!tabsOnly && tab === i}
                          onClick={() => {
                            if ((tabsOnly || tab !== i) && i === 3) {
                              setTextSheet("open");
                              focusFrame(false);
                              setAll(false);
                              stack.focusText();
                            }
                            if (tab !== i && i === 2) focusFrame(true);
                            setTab(!tabsOnly && tab === i ? -1 : i);
                          }}
                        >
                          <Icon aria-hidden="true" />
                        </button>
                      )},
                    )}
                  </div>
                </div>
            </>
          )}
        </>
      )}
      {moving && dragging.current && <canvas className="coFloatingText" ref={floatingText} aria-hidden="true" />}
      <div className="coTrash" ref={trash} aria-hidden="true">
        <i><Trash2 size={25}/></i>
      </div>
      {(busy || openingDraft) && (
        <div className="busy" role="status">
          <AIProgress
            kind="process"
            cancel={exportJob ? () => exportJob.abort() : undefined}
            label={openingDraft ? "กำลังเปิดแบบร่าง" : busy}
            estimatedSeconds={edit ? undefined : openingSeconds}
            measured={movieProgress}
            stage={edit ? 0 : openingStage}
          />
        </div>
      )}
      {crop && images[active] && (
        <CollageCrop
          photo={motion.frames.current.get(active) ?? images[active]}
          initial={entry.crop}
          adjustments={entry.adjustments}
          done={(value) => {
            if (value)
              move(active, {
                ...initial,
                adjustments: entry.adjustments,
                crop: value,
              });
            cropping(false);
          }}
        />
      )}
    </dialog>,
    document.body,
  );
}
