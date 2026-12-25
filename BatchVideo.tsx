import {
  profiles,
  autoMbps,
  lastExport,
  estimateBytes,
  checkSpace,
  type Profile,
} from "./exportProfiles";
import { dimensions } from "./videoGrade";
import { timing } from "./videoTiming";
import React, { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { bounds } from "./geometry";
import { defaults } from "./engine";
import { format } from "./PhotoStorage";
import { X, Download, Share } from "lucide-react";
import "./batchVideo.css";

export function BatchVideo({ items, load, luts, close }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController>(null);
  const urls = useRef<string[]>([]);
  const [running, run] = useState(false),
    [progress, tick] = useState(0);
  const [prefs] = useState(lastExport);
  const [choice, pick] = useState<Profile | "last">("original");
  const config =
    choice === "last"
      ? prefs
      : {
          ...profiles[choice],
          hevc: false,
          webm: false,
          smart: choice === "original",
        };
  const sizes = items.map((p) => {
    const g = p.videoRecovery ?? p.videoGrade ?? {};
    const seconds = g.trim?.ranges?.length
      ? g.trim.ranges.reduce((sum, r) => sum + r.to - r.from, 0)
      : g.trim
        ? g.trim.end - g.trim.start
        : p.duration;
    const box = bounds({ ...defaults, ...g.crop }, p);
    const [w, h] = dimensions(
      box.w,
      box.h,
      config.short || Math.min(box.w, box.h),
    );
    const sourceMbps =
      (8 * (p.originalBytes || p.size || p.bytes || 0)) / p.duration / 1e6;
    return estimateBytes(
      timing(g, seconds).duration,
      config.rate || autoMbps(sourceMbps, p.width, p.height, w, h),
    );
  });

  const [index, select] = useState(0),
    [keep, metadata] = useState(prefs.keep);
  const [results, add] = useState<
    {
      file?: File;
      url?: string;
      error?: string;
      frames?: number;
      duration?: number;
    }[]
  >([]);
  const remaining = sizes.slice(results.length).reduce((a, b) => a + b, 0);
  const [notice, notify] = useState("");
  useEffect(() => {
    const d = dialog.current;
    d.showModal();
    return () => {
      controller.current?.abort();
      d.close();
      urls.current.forEach((x) => URL.revokeObjectURL(x));
    };
  }, []);
  async function start() {
    if (controller.current) return;
    const job = (controller.current = new AbortController());
    run(true);
    notify("");
    try {
      await checkSpace(remaining);
      for (let i = results.length; i < items.length; i++) {
        const p = items[i];
        tick(0);
        select(i);
        try {
          job.signal.throwIfAborted();
          const { encode } = await import("./videoExport");
          const file = await load(p, false, { originalFile: true });
          const grade = p.videoRecovery ?? p.videoGrade ?? { global: {} };
          const cube = luts.find((l) => l.name === grade.lutName);
          if (grade.lutName && !cube) throw Error("ไม่พบ LUT " + grade.lutName);
          const box = bounds({ ...defaults, ...grade.crop }, p);
          const [w, h] = dimensions(
            box.w,
            box.h,
            config.short || Math.min(box.w, box.h),
          );
          const rate = autoMbps(
            (file.size * 8) / p.duration / 1e6,
            p.width,
            p.height,
            w,
            h,
          );
          const out = await encode(
            file,
            { ...grade, cube },
            w,
            h,
            grade.crop || grade.stabilization?.power
              ? [p.width, p.height]
              : [w, h],
            config.rate || rate,
            config.webm,
            job.signal,
            tick,
            keep,
            undefined,
            config.fps || undefined,
            undefined,
            config.smart && !config.rate && !config.short,
            true,
            config.hevc,
          );
          job.signal.throwIfAborted();
          const result = new File(
            [out.file],
            i +
              1 +
              "-" +
              p.name.replace(/\.[^.]+$/, "") +
              "-StudioBN." +
              (config.webm ? "webm" : "mp4"),
            { type: out.file.type, lastModified: out.file.lastModified },
          );
          const url = URL.createObjectURL(result);
          urls.current.push(url);
          add((old) => [
            ...old,
            { file: result, url, frames: out.frames, duration: out.duration },
          ]);
        } catch (e) {
          if (job.signal.aborted) break;
          add((old) => [...old, { error: p.name + " · " + e.message }]);
        }
      }
    } catch (e) {
      notify(e.message);
    } finally {
      run(false);
      controller.current = null;
    }
  }
  const files = results.flatMap((x) => (x.file ? [x.file] : []));
  return createPortal(
    <dialog
      ref={dialog}
      className="batchVideo"
      onCancel={(e) => {
        e.preventDefault();
        if (running) controller.current.abort();
        else close();
      }}
    >
      <header>
        <strong>ส่งออกวิดีโอ · {items.length} คลิป</strong>
        <button disabled={running} aria-label="ปิดหน้าส่งออก" onClick={close}>
          <X />
        </button>
      </header>
      <label>
        พรีเซ็ตทั้งคิว
        <select
          disabled={running || !!results.length}
          value={choice}
          onChange={(e) => pick(e.target.value as Profile | "last")}
        >
          {Object.entries(profiles).map(([id, x]) => (
            <option key={id} value={id}>
              {x.label}
            </option>
          ))}
          <option value="last">ค่าล่าสุดจากหน้าแก้ไข</option>
        </select>
      </label>
      <p>
        {config.webm ? "WebM" : config.hevc ? "HEVC" : "H.264"} ·{" "}
        {config.short ? "ด้านสั้นสูงสุด " + config.short + " px" : "ตามขนาดหลังครอป"}{" "}
        · {config.fps ? config.fps + " fps" : "เฟรมเรตเดิม"}
      </p>
      {!!remaining && <p>คิวที่เหลือประมาณ {format(remaining)}</p>}
      <label>
        <input
          type="checkbox"
          checked={keep}
          disabled={running || !!results.length}
          onChange={(e) => metadata(e.target.checked)}
        />{" "}
        ใช้ข้อมูลเดิม
      </label>
      {running && (
        <p role="status">
          คลิป {index + 1}/{items.length} · {progress}%
          <progress value={progress} max={100} />
        </p>
      )}
      {results.map(({ file, url, error, frames, duration }, i) =>
        file ? (
          <a key={i} href={url} download={file.name}>
            <Download size={16} />
            {file.name} · {format(file.size)} · {frames} เฟรม ·{" "}
            {duration.toFixed(2)} วินาที
          </a>
        ) : (
          <p key={i}>{error}</p>
        ),
      )}
      {notice && <p>{notice}</p>}
      {running ? (
        <button onClick={() => controller.current?.abort()}>ยกเลิก</button>
      ) : (
        results.length < items.length && (
          <button onClick={start}>
            {results.length ? "ส่งออกต่อ" : "เริ่มส่งออก"}
          </button>
        )
      )}
      {!running && !!files.length && navigator.canShare?.({ files }) && (
        <button
          onClick={() =>
            navigator.share({ files }).catch((e) => {
              if (e.name !== "AbortError") notify("กรุณาดาวน์โหลดแยกแต่ละคลิป");
            })
          }
        >
          <Share size={16} />
          แชร์ทั้งหมด
        </button>
      )}
    </dialog>,
    document.body,
  );
}
