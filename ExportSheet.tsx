import {ExportInfo} from "./ExportInfo";
import { AIProgress, recordDuration } from "./AIProgress";
import { FramePalette } from "./LipPalette";
import { layout } from "./frames";
import { ThumbRange } from "./MaskInput";
import React, { useEffect, useState } from "react";
import {
  X,
  ChevronLeft,
  Share,
  Check,
  Download,
  Settings,
  Square,
  Camera,
  SlidersHorizontal,
} from "lucide-react";

import { zipSync } from "fflate";
const ratios = {
  ต้นฉบับ: 0,
  ด้านเท่า: -1,
  "1:1": 1,
  "2:3": 2 / 3,
  "3:2": 1.5,
  "4:5": 0.8,
  "3:4": 0.75,
  "5:4": 1.25,
  "9:16": 9 / 16,
  "16:9": 16 / 9,
};
function save(blob, name) {
  let link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
function canShare(files: File[]) {
  try {
    return (
      typeof navigator.share === "function" &&
      (navigator.canShare?.({ files }) ?? true)
    );
  } catch {
    return false;
  }
}
const appleMobile =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function downloadFile(files: File[]) {
  if (files.length === 1) return files[0];
  const data = {};
  for (const f of files) data[f.name] = new Uint8Array(await f.arrayBuffer());
  return new File(
    [zipSync(data, { level: 0 }).slice().buffer as ArrayBuffer],
    "StudioBN.zip",
    { type: "application/zip" },
  );
}

export function ExportResult({ files, download, close, share, video = false }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const href = URL.createObjectURL(download);
    setUrl(href);
    return () => {
      setTimeout(() => URL.revokeObjectURL(href), 60000);
    };
  }, [download]);
  return (
    <div className="exportResult">
      {video && url ? (
        <video src={url} controls playsInline preload="metadata" aria-label="วิดีโอที่พร้อมบันทึก" />
      ) : files.length === 1 && url && <img alt="รูปที่พร้อมบันทึก" src={url} />}
      <p>
        {download.name} · {(download.size / 1048576).toFixed(2)} MB
      </p>
      {appleMobile && (
        <p>
          {video
            ? canShare(files) ? "เลือก “บันทึกวิดีโอ” ในเมนูแชร์" : "ดาวน์โหลดวิดีโอลงในไฟล์"
            : canShare(files)
            ? "เลือก “บันทึกรูปภาพ” ในเมนูแชร์"
            : files.length === 1
              ? "แตะรูปค้างไว้เพื่อบันทึก หรือดาวน์โหลดลงในไฟล์"
              : "ดาวน์โหลดไฟล์ ZIP เพื่อเก็บรูปทั้งหมด"}
        </p>
      )}
      {canShare(files) && (
        <button className="blue full" onClick={() => share(files)}>
          <Share />
          เปิดเมนูแชร์
        </button>
      )}
      {url && (
        <a href={url} download={download.name} className="downloadLink">
          <Download />
          ดาวน์โหลด{video ? "" : files.length > 1 ? " ZIP" : "ไฟล์รูปภาพ"}
        </a>
      )}
      <button className="full outline" onClick={close}>
        เสร็จสิ้น
      </button>
    </div>
  );
}
function Thumbnail({ p, load, frame }) {
  const [src, set] = useState("");
  useEffect(() => {
    let disposed = false,
      url = "";
    load(p, true, frame)
      .then((blob) => {
        if (!disposed) {
          url = URL.createObjectURL(blob);
          set(url);
        }
      })
      .catch(() => {});
    return () => {
      disposed = true;
      URL.revokeObjectURL(url);
    };
  }, [p]);
  return <img src={src || p.src} alt={p.name} />;
}
export const defaultFrame = {
  ratio: 0,
  color: "#ffffff",
  thickness: 2,
  limit: 0,
  type: "image/jpeg",
  quality: 95,
  metadata: true,
};
export default function ExportSheet({
  photos,
  pic,
  load,
  close,
  recipe,

  batch,
  capturedFrame=false,
}) {
  const [selected, S] = useState(() =>
      batch ? photos.map((p) => p.id) : [pic.id],
    ),
    [page, P] = useState("แชร์ภาพถ่าย"),
    [frame, F] = useState(() => {
      const selectedPhotos = batch ? photos : [pic];
      return selectedPhotos.some(p=>/^StudioBN-\d+\.png$/i.test(p?.name))
        ? {...defaultFrame,type:"image/png"} : defaultFrame;
    }),
    [busy, B] = useState(""),
    [error, E] = useState(""),
    [ready, R] = useState<{ files: File[]; download: File } | null>(null),
    [preview, V] = useState(""), [cropRatio, setCropRatio] = useState(0);
  const items = photos.filter((p) => selected.includes(p.id)),
    first = items[0];
  function patch(p) {
    F({ ...frame, ...p });
  }
  const home = page === "แชร์ภาพถ่าย",
    border = page === "ตัวเลือกเส้นขอบ";
  useEffect(() => {
    if (!border || !first || busy || ready) return;
    let stop = false,
      url = "";
    Promise.all([load(first, true, { ...frame, ratio: 0, limit: 900 }),
      first.id===pic?.id&&!batch ? recipe : load(first,true,{draftSettings:true})])
      .then(([blob,settings]) => {
        if (!stop) {
          setCropRatio(settings?.ratio || 0);
          url = URL.createObjectURL(blob);
          V(url);
        }
      })
      .catch((e) => !stop && E(e.message));
    return () => {
      stop = true;
      URL.revokeObjectURL(url);
    };
  }, [border, first, busy, ready]);
  useEffect(() => {
    if (home)
      document
        .querySelector(".roll .chosen")
        ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [page]);
  async function shareFiles(files: File[]) {
    E("");
    try {
      await navigator.share({ files });
      close();
    } catch (err) {
      if (err.name !== "AbortError")
        E("ยังเปิดเมนูแชร์ไม่ได้ กรุณาแตะปุ่มแชร์หรือดาวน์โหลดด้านล่าง");
    }
  }
  async function output(share = false) {
    E("");
    try {
      let files: File[] = [];
      for (const p of items) {
        B("กำลังส่งออก " + (files.length + 1) + " / " + items.length);
        let blob = await load(p, false, frame);
        let name =
          p.name.replace(/^StudioBN-AI-(\d{13})(?=\.[^.]+$)/, "$1").replace(/\.[^.]+$/, "") +
          "-StudioBN" +
          (items.length > 1 ? "-" + (files.length + 1) : "") +
          (blob.type === "image/png" ? ".png" : ".jpg");
        files.push(new File([blob], name, { type: blob.type,lastModified:frame.metadata?p.captured:Date.now() }));
      }
      const download = await downloadFile(files);
      R({ files, download });
      if ((share || appleMobile) && canShare(files)) {
        B("");
        await shareFiles(files);
      } else save(download, download.name);
    } catch (e) {
      E(e.message);
    } finally {
      B("");
    }
  }
  function back() {
    if (ready) R(null);
    else if (home) close();
    else P("แชร์ภาพถ่าย");
    E("");
  }
  function borders(insta = false) {
    patch({
      ratio: insta ? 0.8 : frame.ratio || -1,
      ...(insta ? { limit: 1350, type: "image/jpeg" } : {}),
    });
    P("ตัวเลือกเส้นขอบ");
  }
  const action = (Icon, name, fn) => (
    <button className="exportAction" disabled={!items.length} onClick={fn}>
      <Icon />
      {name}
    </button>
  );
  return (
    <div className={capturedFrame?"back sheetBack veShade":"back sheetBack"} onClick={() => !busy && back()}>
      <div
        className="sheet exportSheet"
        role="dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheetHead">
          <button className="backToLibrary" aria-label={home?"ปิด":"กลับ"} disabled={!!busy} onClick={back}>
            {home ? <X /> : <ChevronLeft />}
          </button>
          <h3>{ready ? "ไฟล์พร้อมบันทึก" : page}</h3>
          {home && !ready ? (
            <button
              className="outline"
              onClick={() =>
                S(items.length === photos.length ? [] : photos.map((p) => p.id))
              }
            >
              {items.length === photos.length ? "ล้างทั้งหมด" : "เลือกทั้งหมด"}
            </button>
          ) : (
            !ready && (
              <button
                className="backToLibrary"
                aria-label={border?"แชร์ภาพพร้อมเส้นขอบ":"ยืนยัน"}
                disabled={!!busy}
                onClick={() => output(border)}
              >
                {border ? <Share /> : <Check />}
              </button>
            )
          )}
        </div>
        {!busy&&!ready&&<ExportInfo keep={frame.metadata} change={metadata=>patch({metadata})}/>}
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <div className="busy"><AIProgress kind="process" label={busy}/></div>
        ) : ready ? (
          <ExportResult {...ready} close={close} share={shareFiles} />
        ) : home ? (
          <>
            <div className="roll">
              {photos.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={selected.includes(p.id)}
                  className={selected.includes(p.id) ? "chosen" : ""}
                  onClick={() =>
                    S(
                      selected.includes(p.id)
                        ? selected.filter((id) => id !== p.id)
                        : [...selected, p.id],
                    )
                  }
                >
                  {p.id === pic.id ? (
                    <Thumbnail {...{ p, load, frame }} />
                  ) : (
                    <img src={p.src} alt={p.name} />
                  )}
                  <i>{selected.includes(p.id) && <Check />}</i>
                </button>
              ))}
            </div>
            <div className="destinations">
              {action(Camera, "Instagram", () => borders(true))}
              {action(Share, "แชร์", () => output(true))}
            </div>
            <div className="saveRow">
              {action(
                Download,
                "บันทึกลงในอุปกรณ์" +
                  (items.length > 1 ? " (" + items.length + " · ZIP)" : ""),
                () => output(),
              )}
              <button
                disabled={!items.length}
                aria-label="ตั้งค่าการส่งออก"
                onClick={() => P("ส่งออกเป็น")}
              >
                <Settings />
              </button>
            </div>
            {action(Square, "เพิ่มเส้นขอบและแชร์…", () => borders())}
            {!batch && !capturedFrame && (
              <button
                onClick={() =>
                  save(
                    new Blob([JSON.stringify(recipe, null, 2)], {
                      type: "application/json",
                    }),
                    "StudioBN.json",
                  )
                }
              >
                <SlidersHorizontal />
                บันทึกการตั้งค่าภาพปัจจุบัน
              </button>
            )}
          </>
        ) : border ? (
          <>
            <FrameControls src={preview || first.src} frame={{...frame,cropRatio}} patch={patch} />
            <button className="full outline" onClick={() => output()}>
              บันทึกพร้อมเส้นขอบ
            </button>
          </>
        ) : (
          <>
            <label>
              รูปแบบไฟล์
              <select
                value={frame.type}
                onChange={(e) => patch({ type: e.target.value })}
              >
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG</option>
              </select>
            </label>
            <label>
              ด้านยาวสูงสุด
              <select
                value={frame.limit}
                onChange={(e) => patch({ limit: +e.target.value })}
              >
                <option value="0">เต็มความละเอียด</option>
                {[1080, 1350, 2048, 4096].map((n) => (
                  <option key={n} value={n}>
                    {n} px
                  </option>
                ))}
              </select>
            </label>
            {frame.type === "image/jpeg" && (
              <div className="slider thumbOnly">
                <span>
                  คุณภาพ JPEG<output>{frame.quality}</output>
                </span>
                <ThumbRange
                  label="คุณภาพ JPEG"
                  min={1}
                  max={100}
                  value={frame.quality}
                  step={1}
                  gradient=""
                  set={(v) => patch({ quality: v })}
                  reset={() => patch({ quality: 95 })}
                  end={() => {}}
                />
              </div>
            )}
            <button className="full outline" onClick={() => borders()}>
              ตัวเลือกเส้นขอบ
            </button>
            <button className="blue full" onClick={() => output()}>
              ดาวน์โหลดรูปภาพ
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function LiveFrame({ src, frame }) {
  const [size, set] = useState([1, 1]);
  const [width, height, w, h] = layout(size[0], size[1], {
    ...frame,
    limit: 0,
  });
  return (
    <div
      style={{
        background: frame.color,
        aspectRatio: width + "/" + height,
        height: "auto",
        maxWidth: "100%",
        position: "relative",
        alignSelf: "center",
        maxHeight: "100%",
        width: "min(100%, " + (34 * width) / height + "dvh)",
      }}
    >
      <img
        src={src}
        onLoad={(e) =>
          set([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])
        }
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%,-50%)",
          width: (w / width) * 100 + "%",
          height: (h / height) * 100 + "%",
        }}
      />
    </div>
  );
}

export function FrameControls({ src, frame, patch }) {
  return (
    <>
      <div className="borderPreview">
        <LiveFrame src={src} frame={frame} />
      </div>
      <p>สีกรอบ</p>
      <FramePalette frame={frame} patch={patch} />
      <div className="slider thumbOnly">
        <span>
          ความหนา<output>{frame.thickness}</output>
        </span>
        <ThumbRange
          label="ความหนา"
          min={0}
          max={30}
          value={frame.thickness}
          step={1}
          gradient=""
          set={(v) => patch({ thickness: v, ratio: frame.ratio || -1 })}
          reset={() => patch({ thickness: 2 })}
          end={() => {}}
        />
      </div>
      <p>ขนาดเส้นขอบ</p>
      <div className="ratios">
        {Object.entries(ratios).map(([name, ratio]) => (
          <button
            key={name}
            className={frame.ratio === ratio ? "selected" : ""}
            onClick={() => patch({ ratio })}
          >
            <i
              style={{
                aspectRatio: ratio > 0 ? ratio : 1,
                height: ratio > 1 ? 32 / ratio : 32,
              }}
            >
              {ratio === 0 && <X />}
            </i>
            {name}
          </button>
        ))}
      </div>
    </>
  );
}
