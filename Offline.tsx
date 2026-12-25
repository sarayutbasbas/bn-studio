import {galleryDrafts} from "./CollageDrafts";
import {format,payload,editSize,originalSize,previewSize} from "./PhotoStorage";
import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Info, X, CheckCircle2, CircleDashed } from "lucide-react";
import wasm from "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";

const vision = ["internal", "nosimd_internal"].flatMap((kind) =>
  ["js", "wasm"].map((ext) => `/vision/vision_wasm_${kind}.${ext}`),
);
declare const __MODEL_BYTES__: Record<string, number>;
const expected = { ...__MODEL_BYTES__, [wasm]: __MODEL_BYTES__.runtime };
const features: [string, string[], string][] = [
  ["ใบหน้าและริมฝีปาก", ["/face.task", ...vision], "ใช้คู่กับแยกผิวเพื่อเก็บขอบหน้า"],
  ["แยกผิวและเส้นผม", ["/hair.tflite", ...vision], "เก็บขอบผิวและเปลี่ยนสีผม"],
  [
    "บิวตี้และรูปร่าง",
    ["/pose.task", ...vision, "/face.task", "/hair.tflite"],
    "รวมการตรวจจับใบหน้าและผิว",
  ],
  ["ตรวจผู้คนในรีทัช", ["/people.tflite", "/magic_touch.tflite", "/pose.task", ...vision], "ลบผู้คนด้วย OpenAI ต้องใช้อินเทอร์เน็ต"],
  ["เลือกคนและท้องฟ้า", ["/scene.onnx", wasm], "มาสก์อัตโนมัติ"],
  ["ตัวแบบและพื้นหลัง", ["/subject.onnx", "/pose.task", "/scene.onnx", "/hair.tflite", "/magic_touch.tflite", ...vision, wasm], "มาสก์และช่วยแยกโฟกัส"],
  ["เลนส์เบลอและโฟกัส", ["/depth.onnx", wasm, "/subject.onnx"], "รวมการแยกตัวแบบ"],
];
const files = [...new Set(features.flatMap(([, paths]) => paths))];
let database;
const models = "studio-models";
const listeners = new Set<() => void>();
let status = {
  online: navigator.onLine,
  loading: false,
  checked: false,
  app: false,
  ready: new Set<string>(),
  error: "",
};
function publish(patch: Partial<typeof status>) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
let active: AbortController | null = null;
async function check(download: string[] = [], remove: string[] = []) {
  if (active) return;
  const controller = (active = new AbortController());
  const { signal } = controller;
  try {
    const cache = await caches.open(models);
    if (remove.length) {
      publish({ loading: true });
      for (const req of await cache.keys())
        if (remove.includes(new URL(req.url).pathname)) await cache.delete(req);
    }
    const ready = new Set(
      (await cache.keys()).map((req) => new URL(req.url).pathname),
    );
    const shell = await caches.match("/index.html", { ignoreSearch: true });
    const app =
      !!shell &&
      (await shell.text()).includes(
        document.querySelector<HTMLMetaElement>('meta[name="studio-build"]')!
          .content,
      );
    publish({ app, ready, checked: true, error: "" });
    if (!download.length || !navigator.onLine || signal.aborted || !app) return;
    for (const path of download) {
      if (ready.has(path)) continue;
      if (signal.aborted || !navigator.onLine) break;
      publish({ loading: true });
      try {
        // The controlling worker uses CacheFirst. Drain the response and verify
        // the cache write before marking this dependency available offline.
        const response = await fetch(path, { signal });
        if (
          !response.ok ||
          response.headers.get("content-type")?.includes("text/html")
        )
          throw Error();
        const data = await response.blob();
        if (!data.size || signal.aborted) break;
        if (!(await cache.match(path)))
          await cache.put(
            path,
            new Response(data, {
              headers: {
                "Content-Type": data.type || "application/octet-stream",
              },
            }),
          );
        ready.add(path);
        publish({ ready: new Set(ready) });
      } catch {
        if (signal.aborted || !navigator.onLine) break;
        publish({ error: "โหลดบางไฟล์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตและพื้นที่ว่าง" });
      }
    }
  } catch {
    publish({ checked: true, error: "ตรวจสอบแคชไม่ได้ในเบราว์เซอร์นี้" });
  } finally {
    active = null;
    publish({ loading: false });
    if (signal.aborted && navigator.onLine) void check();
  }
}
export function startOffline(db) {
  database = db;
  if (!navigator.serviceWorker || !window.caches) {
    publish({ checked: true, error: "เบราว์เซอร์นี้ไม่รองรับการเก็บแอปออฟไลน์" });
    return;
  }
  const start = () => void check();
  window.addEventListener("online", () => {
    publish({ online: true });
    start();
  });
  window.addEventListener("offline", () => {
    publish({ online: false });
    active?.abort();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) start();
  });
  navigator.serviceWorker.ready
    .then(start)
    .catch(() => publish({ error: "เตรียมแอปออฟไลน์ไม่สำเร็จ" }));
}
async function librarySize() {
  let count=0,originals=0,previews=0,edits=0,aiImages=0,history=0,extras=0
  const missing:{id:string;video:boolean}[]=[]
  let recoveryBytes=0,recoveries=0
  let videos=0,videoBytes=0,videoEdits=0
  const drafts=await galleryDrafts().catch(()=>[])
  const draftBytes=drafts.reduce((n,p)=>n+p.originalBytes,0)
  const items=new Map<string,{name:string,size:number}>()
  await database.photos.each(row=>{
    if(row.video){
      videos++
      const bytes=row.originalBytes??0
      const settings=payload(row.videoGrade), recovery=payload(row.videoRecovery)
      recoveryBytes+=recovery
      if(row.videoRecovery)recoveries++
      if(row.originalBytes==null)missing.push({id:row.id,video:true})
      videoBytes+=bytes
      videoEdits+=settings
      previews+=previewSize(row)
      items.set(row.id,{name:row.name,size:bytes+settings+recovery+previewSize(row)})
      return
    }
    if(row.originalBytes==null)missing.push({id:row.id,video:false})
    originals+=row.originalBytes??0
    count++
    const size=previewSize(row)
    previews+=size
    items.set(row.id,{name:row.name,size:size+(row.originalBytes??0)})
  })
  // Avoid materializing original media and video chunks just to count bytes.
  for(const {id,video} of missing){
    const row=await database.files.get(id)
    let size=row?.size??originalSize(row)
    if(!size&&row?.chunks){
      for(let i=0;i<row.chunks;i++)size+=originalSize(await database.files.get([id,i]))
    }
    const item=items.get(id)
    item.size+=size
    if(video)videoBytes+=size
    else originals+=size
  }
  await database.edits.each(row=>{
    const item=items.get(row.id)
    if(!item)return
    const size=editSize(row)
    edits+=size.current
    aiImages+=size.ai
    history+=size.history
    item.size+=size.total
  })
  const largest=Array.from(items.values()).concat(drafts.map(d=>({name:d.name,size:d.originalBytes}))).sort((a,b)=>b.size-a.size).slice(0,3)
  for (const table of [database.presets, database.luts])
    await table.each((row) => {
      extras += payload(row);
    });
  return { recoveries,recoveryBytes,videos,videoBytes,videoEdits,drafts:drafts.length,draftBytes,count, originals, previews, edits, aiImages, history, extras, largest };
}
async function measure() {
  const bytes = new Map<string, number>();
  let app = 0,
    ai = 0;
  for (const name of await caches.keys()) {
    if (name !== models && !name.startsWith("workbox-precache")) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const size =
        (!response.headers.has("content-encoding") &&
          Number(response.headers.get("content-length"))) ||
        (await response.blob()).size;
      if (name === models) {
        ai += size;
        const path = new URL(request.url).pathname;
        bytes.set(path, (bytes.get(path) || 0) + size);
      } else app += size;
    }
  }
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  return { app, ai, bytes, total: estimate?.usage, quota:estimate?.quota };
}
declare const __STUDIO_VERSION__: string;
type Memory = { bytes: () => number; clear: () => boolean };
function Resources({ memory, sizes, busy, online }: {
  memory: Memory; sizes?: Awaited<ReturnType<typeof measure>>;
  busy: boolean; online: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [includeApp, setIncludeApp] = useState(false);
  const [notice, notify] = useState("");
  const [, refresh] = useState(0);
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const total = sizes && sizes.app + sizes.ai;
  async function clearCache() {
    if (active || !sizes || (includeApp && !navigator.onLine)) return;
    setConfirm(false);
    notify("");
    const controller = new AbortController();
    active = controller;
    publish({loading: true, error: ""});
    try {
      if (includeApp) {
        // Workbox repopulates its precache on installation, not on a cache miss.
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.scope === location.origin + "/" && !(await reg.unregister()))
          throw Error();
        for (const key of await caches.keys()) {
          if (key.startsWith("workbox-precache-") && key.endsWith(location.origin + "/"))
            await caches.delete(key);
        }
      }
      await caches.delete(models);
      notify(includeApp
        ? "ล้างแคชแล้ว เปิดแอปอีกครั้งขณะออนไลน์เพื่อติดตั้งไฟล์หลัก"
        : "ล้างแคช AI แล้ว เปิดใช้เครื่องมือ AI ขณะออนไลน์เพื่อโหลดใหม่");
    } catch {
      publish({error: "ล้างแคชไม่ครบ กรุณาตรวจสอบพื้นที่อีกครั้ง"});
    } finally {
      active = null;
      publish({loading: false});
      await check();
    }
  }
  return <article className="studioResources">
    <div>แคชตัวแอปและ AI รวม<b>{format(total)}</b></div>
    <div>RAM พรีวิวและผืนภาพ<b>{format(memory.bytes())}</b></div>
    {heap && <div>หน่วยความจำ JavaScript<b>{format(heap.usedJSHeapSize)}</b></div>}
    <p>RAM แสดงเฉพาะส่วนที่ประเมินได้ เบราว์เซอร์เป็นผู้คืนหน่วยความจำจริง</p>
    <div>
      <button onClick={() => {
        const freed = memory.clear();
        refresh(n => n + 1);
        notify(freed ? "ปล่อยภาพพรีวิวและทรัพยากรกราฟิกแล้ว" : "รอให้งานปัจจุบันเสร็จก่อน");
      }}>คืน RAM ให้ระบบ</button>
      <button disabled={busy || !total} onClick={() => {
        setIncludeApp(!sizes?.ai && online);
        notify("");
        setConfirm(true);
      }}>ล้างแคช</button>
    </div>
    {confirm && <article className="confirmStorage">
      <b>ล้างแคช {format(includeApp ? total : sizes?.ai)}?</b>
      <p>ลบไฟล์ AI ที่ดาวน์โหลดไว้ รูป งานแต่ง พรีเซ็ต และการตั้งค่าจะยังอยู่</p>
      <label><input type="checkbox" checked={includeApp} disabled={!online}
        onChange={e => setIncludeApp(e.target.checked)} />ลบไฟล์ตัวแอปออฟไลน์ด้วย</label>
      <p>{online ? "หากลบไฟล์ตัวแอป ต้องเปิดอีกครั้งขณะออนไลน์ก่อนใช้ออฟไลน์" : "เชื่อมต่ออินเทอร์เน็ตก่อนลบไฟล์ตัวแอป"}</p>
      <div>
        <button onClick={() => setConfirm(false)}>ยกเลิก</button>
        <button className="removeModel" disabled={busy || (includeApp ? !online : !sizes?.ai)}
          onClick={clearCache}>ยืนยันล้างแคช</button>
      </div>
    </article>}
    {notice && <p role="status">{notice}</p>}
  </article>;
}
function AboutDialog({ close, memory }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const state = useSyncExternalStore(subscribe, () => status);
  const [sizes, setSizes] = useState<Awaited<ReturnType<typeof measure>>>();
  const [library, setLibrary] =
    useState<Awaited<ReturnType<typeof librarySize>>>();
  const [libraryError, setLibraryError] = useState(false);
  useEffect(() => {
    void librarySize()
      .then(setLibrary)
      .catch(() => setLibraryError(true));
  }, []);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    void check();
    return () => el.close();
  }, []);
  useEffect(() => {
    let live = true;
    if (state.loading) return;
    const timer = setTimeout(
      () =>
        measure()
          .then((s) => {
            if (live) { setSizes(s); fail(false); }
          })
          .catch(() => {
            if (live) fail(true);
          }),
      0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [state.ready, state.loading]);
  const ready = state.ready;
  const sum = (paths: string[]) =>
    paths.reduce(
      (n, path) => n + (sizes?.bytes.get(path) ?? expected[path] ?? 0),
      0,
    );
  const stored = Array.from(ready);
  const unused = stored.filter((path) => !files.includes(path));
  const busy = state.loading || !state.checked;
  function remove(name, paths) {
    const affected = features
      .filter(
        ([title, list]) =>
          title !== name &&
          list.every((p) => ready.has(p)) &&
          list.some((p) => paths.includes(p)),
      )
      .map(([title]) => title);
    if (
      window.confirm(
        "ลบไฟล์ออฟไลน์ของ" +
          name +
          " ประมาณ " +
          format(sum(paths)) +
          "?" +
          (affected.length
            ? "\nฟีเจอร์ที่ต้องโหลดไฟล์ใหม่ด้วย ได้แก่ " + affected.join(" และ ")
            : "") +
          "\nรูปและงานแต่งจะยังอยู่ ใช้ออนไลน์เพื่อดาวน์โหลดอีกครั้ง",
      )
    )
      void check([], paths);
  }
  return (
    <dialog
      className="editorDialog studioAbout"
      ref={dialog}
      aria-labelledby="aboutTitle"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <div className="aboutHeading">
          <h2 id="aboutTitle">เกี่ยวกับ StudioBN</h2>
          <button className="popupClose" aria-label="ปิดข้อมูลแอป" onClick={close}>
            <X />
          </button>
        </div>
        <p>v{__STUDIO_VERSION__}</p>
        <div className="usageBox">
          <small>พื้นที่ที่ใช้ในเครื่องโดยประมาณ</small>
          <strong>{format(sizes?.total)}</strong>
          {sizes?.quota!=null && sizes.total!=null && <div>เหลือในโควตาเบราว์เซอร์<b>{format(Math.max(0,sizes.quota-sizes.total))}</b></div>}
          {sizes?.quota>0&&sizes.total>=sizes.quota*.9&&<p role="status">พื้นที่ใกล้เต็ม ควรสำรองงานก่อนนำเข้าไฟล์เพิ่ม</p>}
          <div>
            รูปต้นฉบับ {library ? library.count + " รูป" : ""}
            <b>{format(library?.originals)}</b>
          </div>
          <div>
            วิดีโอ {library?.videos} คลิป<b>{format(library?.videoBytes)}</b>
          </div>
          <div>งานแต่งวิดีโอ<b>{format(library?.videoEdits)}</b></div>
          <div>ข้อมูลกู้คืนวิดีโอ {library?.recoveries} คลิป<b>{format(library?.recoveryBytes)}</b></div>
          <div>ร่างต่อภาพ {library?.drafts} รายการ<b>{format(library?.draftBytes)}</b></div>
          <div>
            ภาพย่อและพรีวิว<b>{format(library?.previews)}</b>
          </div>
          <div>
            งานแต่งและมาสก์ปัจจุบัน<b>{format(library?.edits)}</b>
          </div>
          <div>
            แฟลชและภาพลบคน AI<b>{format(library?.aiImages)}</b>
          </div>
          <div>ประวัติย้อนกลับและทำซ้ำ<b>{format(library?.history)}</b></div>
          <div>
            พรีเซ็ตและ LUT ส่วนตัว<b>{format(library?.extras)}</b>
          </div>
          <div>
            ตัวแอปและเครื่องมือหลัก<b>{format(sizes?.app)}</b>
          </div>
          <div>
            ไฟล์ AI ออฟไลน์<b>{format(sizes?.ai)}</b>
          </div>
        </div>
        {library?.largest.length>0&&<div className="largestPhotos"><b>สื่อที่ใช้พื้นที่มากที่สุด</b>{library.largest.map((item,i)=><div key={i}><span>{item.name}</span><b>{format(item.size)}</b></div>)}</div>}
        <p>
          {libraryError
            ? "อ่านขนาดคลังรูปไม่ได้"
            : !library
              ? "กำลังวัดขนาดคลังรูป…"
              : ""}
          {failed
            ? "อ่านขนาดแคชไม่ได้"
            : sizes && sizes.total == null
              ? "เบราว์เซอร์ไม่รายงานพื้นที่รวม"
              : "ยอดรวมจากเบราว์เซอร์รวมรูปและงานแต่ง ขนาดไฟล์ก่อนบีบอัดและค่าประมาณอาจรวมกันไม่ตรงกับยอดนี้"}
        </p>
        <Resources memory={memory} sizes={sizes} busy={busy} online={state.online} />
        <div className="aboutHeading">
          <b>จัดการ AI ออฟไลน์</b>
          <span>{state.online ? "ออนไลน์" : "ออฟไลน์"}</span>
        </div>
        <p>
          ตัวเลขใต้ชื่อคือพื้นที่ที่ใช้ / ขนาดเต็ม รวมไฟล์ที่ใช้ร่วมกัน ยอด AI ด้านบนนับไฟล์ร่วมครั้งเดียว
          ปุ่มลบแสดงพื้นที่ที่จะคืนโดยประมาณ ลบแล้วรูปและงานแต่งยังอยู่
          เมื่อใช้ฟีเจอร์ออนไลน์จะโหลดไฟล์ที่ขาดอีกครั้ง
        </p>
        <p aria-live="polite">
          {state.loading
            ? "กำลังจัดการไฟล์…"
            : !state.checked
              ? "กำลังตรวจสอบ…"
              : !state.app
                ? "รอตัวแอปบันทึกลงแคช"
                : "เครื่องมือหลักพร้อมใช้ออฟไลน์"}
        </p>
        {features.map(([name, paths, note]) => {
          const missing = paths.filter((p) => !ready.has(p));
          const present = paths.filter((p) => ready.has(p));
          const ok = state.app && !missing.length;
          const runtime = paths.includes(wasm) ? [wasm] : vision;
          const keepRuntime = features.some(
            ([, other]) =>
              other[0] !== paths[0] &&
              ready.has(other[0]) &&
              other.includes(runtime[0]),
          );
          const removable = [paths[0], ...(keepRuntime ? [] : runtime)].filter(
            (p) => ready.has(p),
          );
          return (
            <div key={name} className="offlineRow">
              <div>
                <b>{name}</b>
                <div>{note}</div>
                <span data-ready={ok}>
                  {ok ? <CheckCircle2 /> : <CircleDashed />}
                  {format(sum(present))} / {format(sum(paths))}
                </span>
              </div>
              <div className="modelButtons">
                {!!missing.length && (
                  <button
                    disabled={busy || !state.online || !state.app}
                    aria-label={"โหลด " + name}
                    onClick={() => check(paths)}
                  >
                    โหลด {format(sum(missing))}
                  </button>
                )}
                {ready.has(paths[0]) && (
                  <button
                    disabled={busy}
                    className="removeModel"
                    aria-label={"ลบ " + name}
                    onClick={() => remove(name, removable)}
                  >
                    ลบ {format(sum(removable))}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {state.error && <p role="alert">{state.error}</p>}
        {unused.length > 0 && sizes && (
          <button
            className="outline full"
            disabled={busy}
            onClick={() => remove("ไฟล์รุ่นเก่า", unused)}
          >
            ลบไฟล์รุ่นเก่า {format(sum(unused))}
          </button>
        )}
        {files.some((p) => !ready.has(p)) && (
          <button
            className="outline full"
            disabled={busy || !state.online || !state.app}
            onClick={() => check(files)}
          >
            โหลดทั้งหมดเพิ่ม {format(sum(files.filter((p) => !ready.has(p))))}
          </button>
        )}
        {stored.length > 0 && sizes && (
          <button
            className="outline full removeModel"
            disabled={busy}
            onClick={() => remove("AI ทั้งหมด", stored)}
          >
            ลบไฟล์ AI ทั้งหมด {format(sizes.ai)}
          </button>
        )}
      </div>
    </dialog>
  );
}
export function About({ memory }: { memory: Memory }) {
  const [visible, show] = useState(false);
  return (
    <>
      <button
        aria-label="About"
        title="เกี่ยวกับ StudioBN"
        onClick={() => show(true)}
      >
        <Info />
      </button>
      {visible &&
        createPortal(<AboutDialog memory={memory} close={() => show(false)} />, document.body)}
    </>
  );
}
