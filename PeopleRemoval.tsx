import { fetchEdit } from "./AccessCode";
import {compactPhoto} from "./EditStorage";
import { drawGlass, glassSize, glassPixels } from "./BrushGlass";
import { ResetButton } from "./ResetButton";
import {
  loadBrush,
  segmentStroke,
  editSelection,
  BrushMode,
} from "./PeopleBrush";
import { refineEdges } from "./MaskEdges";
import { AIProgress, recordDuration } from "./AIProgress";
import React, { useState, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  ScanSearch,
  Eraser,
  Redo2,
  UsersRound,
  UserRound,

  ChevronLeft,
  ChevronRight,
  Undo2,
} from "lucide-react";
import { appHeaders, providers } from "./AccessCode";
import { coverage, bitsOf, detectPeople, Person } from "./PeopleMasks";
import { BrushHeader, MaskFoldButton, MaskBrushModes } from "./MaskBrushControls";
import { ThumbRange } from "./MaskInput";
import "./people.css";

function surface(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("เตรียมภาพไม่ได้"))),
      type,
      0.96,
    ),
  );
}
const scanning = new WeakMap<ImageBitmap | HTMLCanvasElement, AbortController>();
const detections = new WeakMap<ImageBitmap | HTMLCanvasElement, Promise<Person[]>>();
function scan(source: ImageBitmap | HTMLCanvasElement) {
  const existing = detections.get(source);
  if (existing) return existing;
  const k = Math.min(1, 1536 / Math.max(source.width, source.height));
  const W = Math.max(1, Math.round(source.width * k)),
    H = Math.max(1, Math.round(source.height * k));
  const w = Math.max(1, Math.round((512 * W) / Math.max(W, H))),
    h = Math.max(1, Math.round((512 * H) / Math.max(W, H)));
  const controller = new AbortController();
  scanning.set(source, controller);
  const started = performance.now();
  const promise = detectPeople(source, w, h, controller.signal);
  detections.set(source, promise);
  promise.then(
    () => {
      recordDuration("detect", started);
      scanning.delete(source);
    },
    () => {
      if (scanning.get(source) === controller) {
        detections.delete(source);
        scanning.delete(source);
      }
    },
  );
  return promise;
}

type Region = { x: number; y: number; width: number; height: number };
type Result = Blob | { blob: Blob; region: Region };
// A single contextual crop keeps local detail while sending fewer unrelated pixels.
async function prepareRemoval(
  photo: HTMLCanvasElement,
  selection: HTMLCanvasElement,
) {
  const W = photo.width,
    H = photo.height,
    w = selection.width,
    h = selection.height;
  const pixels = selection.getContext("2d")!.getImageData(0, 0, w, h).data;
  let left = w,
    right = 0,
    top = h,
    bottom = 0;
  for (let i = 0; i < w * h; i++)
    if (pixels[i * 4 + 3]) {
      const x = i % w,
        y = Math.floor(i / w);
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  if (left >= right) throw Error("กรุณาเลือกพื้นที่ที่ต้องการลบ");
  const side = Math.max(
    512,
    Math.ceil(
      Math.max(((right - left) * W) / w, ((bottom - top) * H) / h) * 1.6,
    ),
  );
  const width = Math.min(W, side),
    height = Math.min(H, side);
  const x = Math.max(
    0,
    Math.min(W - width, Math.round(((left + right) * W) / w / 2 - width / 2)),
  );
  const y = Math.max(
    0,
    Math.min(H - height, Math.round(((top + bottom) * H) / h / 2 - height / 2)),
  );
  const scale = Math.min(1, 1088 / Math.max(width, height));
  const image = surface(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  image
    .getContext("2d")!
    .drawImage(photo, x, y, width, height, 0, 0, image.width, image.height);
  const mask = surface(image.width, image.height).getContext("2d")!;
  mask.fillRect(0, 0, image.width, image.height);
  mask.globalCompositeOperation = "destination-out";
  mask.drawImage(
    selection,
    (x * w) / W,
    (y * h) / H,
    (width * w) / W,
    (height * h) / H,
    0,
    0,
    image.width,
    image.height,
  );
  const [jpg, png] = await Promise.all([
    encode(image, "image/jpeg"),
    encode(mask.canvas, "image/png"),
  ]);
  return { jpg, png, region: { x, y, width, height } };
}

export function PeopleRemoval({ source, saved, commit }) {
  const [open,set]=useState<"people"|"objects"|"review"|null>(null);
  const reviewing=open==="review";
  return (
    <>
      <div className="removalActions" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
        {saved?.images?.length>0 &&
          <button className="peopleLaunch" onClick={()=>set("review")}>
            <Undo2 size={18}/>{saved.objects?"ปรับวัตถุ":"ปรับแต่งผู้คน"}
          </button>}
        <button className="peopleLaunch" onClick={()=>set("people")}>
          <UsersRound size={18}/>{saved?"ลบคน":"ลบผู้คนส่วนเกิน"}
        </button>
        <button className="objectLaunch" onClick={()=>set("objects")}>
          <Eraser size={18}/>ลบวัตถุ AI
        </button>
      </div>
      {open && createPortal(
        <Editor source={source} objects={reviewing?!!saved.objects:open==="objects"}
          base={reviewing?saved.base:saved?.patch} saved={reviewing?saved:null}
          close={()=>set(null)} commit={commit}/>,document.body)}
    </>
  );
}
function drawPatch(ctx:CanvasRenderingContext2D,patch:ImageData){
  const layer=surface(patch.width,patch.height);
  layer.getContext("2d")!.putImageData(patch,0,0);
  ctx.drawImage(layer,0,0,ctx.canvas.width,ctx.canvas.height);
  layer.width=0;
}
function Editor({ source, saved, close, commit, objects, base }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const job = useRef<AbortController | null>(null);
  const photo = useMemo(() => {
    const k = Math.min(1, 1536 / Math.max(source.width, source.height));
    const c = surface(
      Math.max(1, Math.round(source.width * k)),
      Math.max(1, Math.round(source.height * k)),
    );
    c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
    if(base)drawPatch(c.getContext("2d")!,base);
    return c;
  }, [source,base]);
  const { width: W, height: H } = photo;
  const w = Math.max(1, Math.round((512 * W) / Math.max(W, H))),
    h = Math.max(1, Math.round((512 * H) / Math.max(W, H)));
  const [people, setPeople] = useState<Person[]>(saved?.people ?? []);
  const initialPeople=useRef<Person[]>([]);
  const [ids, select] = useState<number[]>(saved?.ids ?? []);
  const [images, setImages] = useState<Result[]>(saved?.images ?? []);
  const [index, page] = useState(saved?.index ?? 0);
  const [restored, restore] = useState<number[]>(saved?.restored ?? []);
  const [marked, mark] = useState<number[]>([]);
  const [busy, status] = useState(saved || objects ? "" : "กำลังค้นหาผู้คน");
  const [percent, progress] = useState(0);
  const [error, warn] = useState("");
  const [menu, toggle] = useState(false);
  const [ready, setReady] = useState(false);
  const patch = useRef<ImageData | null>(null);
  const review = !!images.length;
  const [folded,setFolded] = useState(false);
  useEffect(()=>{if (error || busy || review) setFolded(false)},[error,busy,review]);
  const active = ids.filter((i) => !restored.includes(i));
  function flip(list: number[], i: number) {
    return list.includes(i) ? list.filter((v) => v !== i) : [...list, i];
  }
  useEffect(() => {
    dialog.current!.showModal();
    if (!saved && !objects) {
      const controller = (job.current = new AbortController());
      scan(base?photo:source)
        .then((list) => {
          if (controller.signal.aborted) return;
          initialPeople.current=list;
          setPeople(list);
          select(list.map((_, i) => i).slice(1));
          if (!list.length) warn("ไม่พบคนในภาพ ลองระบายจุดที่ต้องการลบ");
          else if (list.length === 1) warn("พบ 1 คน · แตะไอคอนเพื่อเลือกลบ");
        })
        .catch(() => warn("ตรวจคนอัตโนมัติไม่ได้ ลองระบายบนภาพ"))
        .finally(() => {
          if (!controller.signal.aborted) status("");
        });
    }
    return () => job.current?.abort();
  }, []);
  useEffect(() => {
    let stale = false;
    const ctx = view.current!.getContext("2d")!;
    patch.current = null;
    setReady(false);
    if (!review || !active.length) {
      ctx.drawImage(photo, 0, 0);
      setReady(true);
      return;
    }
    const entry = images[index];
    const { blob, region } =
      entry instanceof Blob
        ? { blob: entry, region: { x: 0, y: 0, width: W, height: H } }
        : entry;
    createImageBitmap(blob)
      .then((bitmap) => {
        try {
          if (stale) return;
          const layer = surface(W, H).getContext("2d")!;
          layer.drawImage(
            bitmap,
            region.x,
            region.y,
            region.width,
            region.height,
          );
          // Refine the upsampled matte against the original, never the generated background.
          const matte = surface(W, H).getContext("2d")!;
          matte.drawImage(coverage(people, active, w, h, "blend"), 0, 0, W, H);
          const mask = matte.getImageData(0, 0, W, H);
          const alpha = new Uint8ClampedArray(W * H);
          for (let i = 0; i < alpha.length; i++)
            alpha[i] = mask.data[i * 4 + 3];
          const refined = refineEdges(
            alpha,
            photo.getContext("2d")!.getImageData(0, 0, W, H).data,
            W,
            H,
          );
          for (let i = 0; i < alpha.length; i++)
            mask.data[i * 4 + 3] = refined[i];
          matte.putImageData(mask, 0, 0);
          layer.globalCompositeOperation = "destination-in";
          layer.drawImage(matte.canvas, 0, 0);
          matte.canvas.width = 0;
          patch.current = layer.getImageData(0, 0, W, H);
          ctx.drawImage(photo, 0, 0);
          ctx.drawImage(layer.canvas, 0, 0);
          setReady(true);
        } finally {
          bitmap.close();
        }
      })
      .catch(() => {
        if (!stale) warn("เปิดผลลัพธ์ไม่ได้");
      });
    return () => {
      stale = true;
    };
  }, [images, index, restored, photo, ids]);
  useEffect(() => {
    const ctx = overlay.current!.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    const show = review ? marked : ids;
    if (!show.length) return;
    const mask = coverage(people, show, w, h);
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      ctx.drawImage(mask, dx, dy);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = review ? 1 : 0.54;
    ctx.drawImage(mask, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }, [people, ids, marked, review]);
  const [mode, setMode] = useState<BrushMode>(objects?"add":"detect");
  const [diameter, resize] = useState(22);
  const [sizing, setSizing] = useState(false);
  const [finding, setFinding] = useState(false);
  const [history, remember] = useState<{ people: Person[]; ids: number[] }[]>(
    [],
  );
  const [future, setFuture] = useState<typeof history>([]);
  const lens = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<any>(null);
  const segmenter = useRef<ReturnType<typeof loadBrush> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      segmenter.current?.then((m) => m.close()).catch(() => {});
      segmenter.current = null;
    };
  }, []);
  function saveSelection(next: Person[], chosen: number[]) {
    setFuture([]);
    remember((prev) => [...prev.slice(-29), { people, ids }]);
    setPeople(next);
    select(chosen);
    warn("");
  }
  function stepSelection(forward: boolean) {
    const from = forward ? future : history;
    const next = from.at(-1);
    if (!next || finding || stroke.current) return;
    const pop = forward ? setFuture : remember;
    const push = forward ? remember : setFuture;
    push(prev => [...prev, { people, ids }]);
    pop(from.slice(0, -1));
    setPeople(next.people);
    select(next.ids);
    warn("");
  }
  function stopStroke() {
    if (stroke.current)
      overlay.current
        ?.getContext("2d")
        ?.putImageData(stroke.current.base, 0, 0);
    stroke.current = null;
    if (lens.current) lens.current.hidden = true;
  }
  async function paint(e) {
    if (finding || busy || review) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(w - 1, ((e.clientX - rect.left) * w) / rect.width),
    );
    const y = Math.max(
      0,
      Math.min(h - 1, ((e.clientY - rect.top) * h) / rect.height),
    );
    const target = overlay.current!.getContext("2d")!;
    const radius = (diameter * w) / rect.width / 2;
    if (e.type === "pointerdown") {
      if (stroke.current || !e.isPrimary) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const brush = surface(w, h).getContext("2d")!;
      brush.fillStyle = brush.strokeStyle = "white";
      brush.lineWidth = radius * 2;
      brush.lineCap = "round";
      brush.lineJoin = "round";
      brush.beginPath();
      brush.arc(x, y, radius, 0, Math.PI * 2);
      brush.fill();
      stroke.current = {
        x,
        y,
        brush,
        id: e.pointerId,
        path: [],
        base: target.getImageData(0, 0, w, h),
        moved: false,
      };
    }
    const s = stroke.current;
    if (!s || s.id !== e.pointerId) return;
    const { brush, path } = s;
    if (Math.hypot(s.x - x, s.y - y) > 4) s.moved = true;
    const last = path.at(-1);
    if (last) {
      brush.beginPath();
      brush.moveTo(last.x, last.y);
      brush.lineTo(x, y);
      brush.stroke();
    }
    path.push({ x, y });
    if (e.type !== "pointerup") {
      target.putImageData(s.base, 0, 0);
      target.save();
      target.globalCompositeOperation =
        mode === "erase" ? "destination-out" : "source-over";
      target.globalAlpha = mode === "erase" ? 1 : 0.7;
      target.drawImage(brush.canvas, 0, 0);
      target.restore();
      const glass = lens.current!;
      glass.hidden = false;
      glass.style.right =
        e.clientY < glassSize + 65 && e.clientX < window.innerWidth / 2 ? "12px" : "auto";
      glass.style.left = glass.style.right === "auto" ? "12px" : "auto";
      drawGlass(glass, [view.current!, overlay.current!], x/w, y/h,
        rect.width, rect.height, brush.lineWidth * rect.width / (2*w));
      return;
    }
    stopStroke();
    if (mode === "detect" && !s.moved) {
      const hit = people.findIndex(
        (p) => bitsOf(p, w * h)[Math.floor(s.y) * w + Math.floor(s.x)],
      );
      if (hit >= 0) {
        saveSelection(people, flip(ids, hit));
        return;
      }
    }
    const rgba = brush.getImageData(0, 0, w, h).data;
    const drawn = Uint8Array.from({ length: w * h }, (_, i) =>
      rgba[i * 4 + 3] > 100 ? 1 : 0,
    );
    let detected: Uint8Array | null = null;
    if (mode === "detect" && s.moved) {
      setFinding(true);
      try {
        const model = await (segmenter.current ??= loadBrush());
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
        if (!alive.current) return;
        detected = segmentStroke(model, photo, path, drawn, w, h);
      } catch {
        segmenter.current?.then((m) => m.close()).catch(() => {});
        segmenter.current = null;
      } finally {
        if (alive.current) setFinding(false);
      }
      if (!alive.current) return;
    }
    const next = editSelection(people, ids, mode, drawn, w, detected);
    saveSelection(next.people, next.ids);
    if (mode === "detect" && s.moved && !detected)
      warn("แยกขอบไม่ชัด ใช้แนวที่ระบายไว้ ปรับเพิ่มหรือลบได้");
  }
  async function generate() {
    if (
      stroke.current ||
      finding ||
      (job.current && busy) ||
      images.length >= 2 ||
      !ids.length
    )
      return;
    const controller = (job.current = new AbortController()),
      signal = controller.signal;
    warn("");
    const started = performance.now();
    progress(0);
    status(objects?"กำลังลบวัตถุและเติมพื้นหลัง":"กำลังลบผู้คนที่เลือก");
    try {
      const { jpg, png, region } = await prepareRemoval(
        photo,
        coverage(people, ids, w, h, "send"),
      );
      signal.throwIfAborted();
      const body = new FormData();
      body.set("mode", "people");
      body.set("image", jpg, "photo.jpg");
      body.set("mask", png, "mask.png");
      body.set(
        "prompt",
        objects ? "Remove the selected object only inside the transparent mask. Reconstruct the occluded background with matching perspective, texture, light, grain and depth of field. Preserve all unmasked people, faces, details and framing. Do not introduce new objects, people or text." :
        "Inpaint only the transparent masked regions. Completely erase masked people, including every trace of clothing, sleeves, fabric outlines, blurred color fringes, hair, limbs, belongings, bicycles, reflections and contact shadows. Continue lines, foliage, paving and textures through the gaps. Match nearby grain, lens blur, lighting and color at each boundary. No ghost limbs, repeated patterns or new people. Preserve unmasked people and foreground edges exactly. Keep the original framing and camera position. " +
          (review
            ? "Use an alternate natural continuation of the nearby textures."
            : "Match adjacent contours and textures."),
      );
      const response = await fetchEdit(providers.OpenAI.endpoint, {
        method: "POST",
        body,
        headers: appHeaders,
        signal,
      });
      if (!response.ok)
        throw Error(
          response.headers.get("content-type")?.startsWith("text/plain")
            ? await response.text()
            : "ลบพื้นที่ที่เลือกไม่ได้ โปรดตรวจสอบการเชื่อมต่อ",
        );
      const blob = await compactPhoto(await response.blob());
      signal.throwIfAborted();
      if (!blob.size || !blob.type.startsWith("image/"))
        throw Error("เปิดผลลัพธ์ไม่ได้");
      signal.throwIfAborted();
      recordDuration("people", started);
      progress(100);
      await new Promise((r) => requestAnimationFrame(r));
      signal.throwIfAborted();
      setReady(false);
      page(images.length);
      setImages([...images, { blob, region }]);
      mark([]);
    } catch (e) {
      if (!signal.aborted) warn(e.message);
    } finally {
      if (!signal.aborted) status("");
    }
  }
  function undo(list: number[]) {
    restore(list);
    mark([]);
    toggle(false);
  }
  function next() {
    if (images.length === 1) generate();
    else page(1 - index);
  }
  return (
    <dialog
      className="peopleDialog" data-mask-folded={!review && folded || undefined}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="peopleStage">
        <div
          style={{
            width: "min(100%, " + (W / H) * 100 + "cqh)",
            aspectRatio: W + "/" + H,
          }}
        >
          <canvas ref={view} width={W} height={H} />
          <canvas
            ref={overlay}
            width={w}
            height={h}
            onPointerDown={!busy && !review ? paint : undefined}
            onPointerMove={paint}
            onPointerUp={paint}
            onPointerCancel={stopStroke}
            onLostPointerCapture={stopStroke}
          />
          {sizing && !busy && !review && (
            <i className="brushRing sizePreview" aria-hidden="true"
              style={{position:"absolute", width:diameter}} />
          )}
          {!busy &&
            !finding &&
            (review || mode === "detect") &&
            (review
              ? active
              : people
                  .map((_, i) => i)
                  .filter((i) => !ids.includes(i) && people[i].runs.length)
            ).map((i) => (
              <button
                key={i}
                className="personPin"
                aria-label={(objects?"เลือกวัตถุที่ ":"เลือกคนที่ ") + (i + 1)}
                aria-pressed={marked.includes(i)}
                style={{
                  left: "clamp(18px," + people[i].x * 100 + "%,100% - 18px)",
                  top: "clamp(18px," + people[i].y * 100 + "%,100% - 18px)",
                }}
                onClick={() => {
                  if (review) mark(flip(marked, i));
                  else {
                    warn("");
                    saveSelection(people, flip(ids, i));
                  }
                }}
              >
                <UserRound />
              </button>
            ))}
        </div>
      </div>
      <canvas
        ref={lens}
        hidden
        className="peopleLens"
        aria-hidden="true"
        style={{width:glassSize,height:glassSize}}
        width={glassPixels}
        height={glassPixels}
      />
      <section>
        {busy ? (
          <AIProgress
            kind={busy === "กำลังค้นหาผู้คน" ? "detect" : "people"}
            label={busy}
            stage={percent}
            cancel={() => {
              job.current?.abort();
              if (review) status("");
              else close();
            }}
          />
        ) : (
          <>
            <BrushHeader
              leading={!review && (
                <MaskBrushModes
                  erase={mode === "detect" ? null : mode === "erase"}
                  disabled={finding}
                  setErase={erase => { setMode(erase ? "erase" : "add"); warn(""); }}
                >
                  <button aria-label="ตรวจจับ" disabled={finding} aria-pressed={mode === "detect"}
                    onClick={() => { setMode("detect"); warn(""); }}>
                    <ScanSearch />
                  </button>
                </MaskBrushModes>
              )}
              cancel={close}
              reset={review ? active.length>0 && <ResetButton name={objects?"การลบวัตถุ":"การลบผู้คน"}
                message="เรียกคืนทุกส่วนที่เลือกโดยไม่สร้างภาพใหม่" reset={()=>undo(ids)}/>
                : !finding && history.length>0 && <ResetButton name={objects?"การเลือกวัตถุ":"การเลือกผู้คน"}
                  reset={()=>saveSelection(initialPeople.current,initialPeople.current.map((_,i)=>i).slice(1))}/>}
              title={objects?(review?"ปรับวัตถุ":"ลบวัตถุ AI"):review ? "ปรับแต่งผู้คน" : "ลบผู้คน (" + ids.length + ")"}
              disabled={review ? !ready : finding}
              done={review ? () => {
                if(active.length && patch.current){
                  if(base){
                    const merged=surface(W,H).getContext("2d")!;
                    drawPatch(merged,base);
                    drawPatch(merged,patch.current);
                    patch.current=merged.getImageData(0,0,W,H);
                  }
                  commit({people,ids,images,index,restored,objects,base,patch:patch.current});
                }else commit(base?{patch:base}:null);
                close();
              } : ids.length ? generate : close}
            >
              {!review && <>
                <MaskFoldButton folded={folded} onFold={()=>setFolded(v=>!v)}/>
                <button aria-label="ย้อนกลับการระบาย" disabled={!history.length || finding} onClick={()=>stepSelection(false)}>
                  <Undo2 />
                </button>
                <button aria-label="ทำซ้ำการระบาย" disabled={!future.length || finding} onClick={()=>stepSelection(true)}>
                  <Redo2 />
                </button>
              </>}
            </BrushHeader>
            <div className="peopleControls">
            {error && <p role="alert">{error}</p>}
            {review ? (
              <>
                <div className="peopleRow variants">
                  <button aria-label="แบบก่อนหน้า" onClick={next}>
                    <ChevronLeft />
                  </button>
                  {index + 1}/2
                  <button aria-label="แบบถัดไป" onClick={next}>
                    <ChevronRight />
                  </button>
                  <button onClick={() => toggle(!menu)}>
                    <Undo2 size={18} />
                    เรียกคืน
                  </button>
                  {menu && (
                    <div className="peopleMenu">
                      <button
                        disabled={!marked.length}
                        onClick={() => undo([...restored, ...marked])}
                      >
                        เรียกคืนที่เลือกไว้
                      </button>
                      <button onClick={() => undo(ids)}>{objects?"เรียกคืนวัตถุทั้งหมด":"เรียกคืนผู้คนทั้งหมด"}</button>
                      {!!restored.length && (
                        <button onClick={() => undo([])}>
                          ลบอีกครั้งจากผลเดิม
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <span>
                  แตะไอคอนเพื่อเลือกเรียกคืน
                  {images.length === 1 ? " · ลูกศรจะสร้างแบบที่ 2 ด้วย OpenAI" : ""}
                </span>
              </>
            ) : (
              <>
                <div className="slider thumbOnly">
                  <span>ขนาดแปรง{ids.length ? " · เลือก "+ids.length+(objects?" จุด":" คน") : ""}<output>{diameter}</output></span>
                  <ThumbRange label="ขนาดแปรง" min={3} max={48} step={1} value={diameter}
                    gradient="" onPress={setSizing} set={n => resize(n)} reset={() => resize(22)} end={() => {}} />
                </div>
                <span role="status">
                  {finding
                    ? "กำลังตรวจจับตามแนวที่ระบาย…"
                    : mode === "detect"
                      ? (objects?"ลากผ่านวัตถุเพื่อตรวจจับ":"ลากผ่านคนเพื่อตรวจจับ · แตะเพื่อเลือกหรือยกเลิก")
                      : mode === "add"
                        ? "ระบายเพื่อเพิ่มพื้นที่ลบ"
                        : "ระบายเพื่อลบพื้นที่ออกจากมาสก์"}
                </span>
                {!!ids.length && <span>กดเสร็จสิ้นเพื่อส่งรูปไปยัง OpenAI ทีละแบบ</span>}
              </>
            )}
            </div>
          </>
        )}
      </section>
    </dialog>
  );
}
