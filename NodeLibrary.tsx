import React, { useEffect, useState } from "react";
import type { Table } from "dexie";
import { Camera, Layers, Trash2, Plus } from "lucide-react";
import { nodes, selectNode, MAX_NODES, type ColorNode } from "./gradeStack";
import { pipeline, type Grade } from "./videoGrade";
import { useEditorDialog } from "./EditorDialog";

type Stack = { id?: number; name: string; list: ColorNode[]; index: number };
export type LibraryProps = {
  library: Table<Stack, number>;
  snapshots: Stack[];
  saveSnapshots: (rows: Stack[]) => Promise<void>;
  notify: (text: string) => void;
};
export function NodeLibrary({
  library,
  snapshots,
  saveSnapshots,
  notify,
  grade,
  change,
}: LibraryProps & { grade: Grade; change: (grade: Grade) => void }) {
  const [mode, open] = useState<"clip" | "shared" | null>(null);
  const [shared, load] = useState<Stack[]>([]);
  const [busy, setBusy] = useState(false);
  const { ask, dialog } = useEditorDialog();
  const local = mode === "clip",
    rows = local ? snapshots : shared;
  const title = local ? "Snapshot" : "พรีเซ็ตโหนด";
  async function run(job: () => Promise<void>) {
    setBusy(true);
    try {
      await job();
    } catch {
      notify("เข้าถึงคลังโหนดไม่ได้ โปรดตรวจพื้นที่ว่าง");
    } finally {
      setBusy(false);
    }
  }
  async function add() {
    const answer = await ask({
      title: "บันทึก " + title,
      label: "ชื่อ",
      value: title + " " + (rows.length + 1),
      action: "บันทึก",
    });
    if (!answer) return;
    const item = {
      name: answer.name,
      list: structuredClone(nodes(grade)),
      index: grade.upstream?.length ?? 0,
    };
    await run(async () => {
      if (local) await saveSnapshots([item, ...rows]);
      else {
        const id = await library.add(item);
        load([{ ...item, id }, ...rows]);
      }
      notify("บันทึก " + title + " แล้ว");
    });
  }
  async function remove(row: Stack) {
    if (
      !(await ask({
        title: "ลบ " + title + "?",
        message: row.name,
        action: "ลบ",
        destructive: true,
      }))
    )
      return;
    await run(async () => {
      const next = rows.filter((x) => x !== row);
      if (local) await saveSnapshots(next);
      else {
        await library.delete(row.id!);
        load(next);
      }
    });
  }
  return (
    <aside className="nodeLibrary">
      <header className="nodeTools">
        <button
          disabled={busy}
          aria-pressed={local}
          onClick={() => open(local ? null : "clip")}
        >
          <Camera />
          Snapshot
        </button>
        <button
          disabled={busy}
          aria-pressed={mode === "shared"}
          onClick={() => {
            if (mode === "shared") open(null);
            else
              run(async () => {
                load(await library.reverse().toArray());
                open("shared");
              });
          }}
        >
          <Layers />
          พรีเซ็ตโหนด
        </button>
      </header>
      {mode && (
        <>
          <button disabled={busy} onClick={add}>
            <Plus />
            บันทึก {title}
          </button>
          {rows.map((row, i) => (
            <div key={row.id ?? i}>
              <button
                disabled={busy}
                onClick={() => {
                  if (!row.list?.[row.index] || row.list.length > MAX_NODES)
                    return notify("ชุดโหนดไม่รองรับ");
                  if (nodes(grade).some((n) => n.locked))
                    return notify("ปลดล็อกโหนดก่อนใช้ชุดสี");
                  change(
                    selectNode(grade, structuredClone(row.list), row.index),
                  );
                  open(null);
                }}
              >
                <span>{row.name}</span> · {row.list.length}
              </button>
              <button
                disabled={busy}
                aria-label={"ลบ " + row.name}
                onClick={() => remove(row)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </>
      )}
      {dialog}
    </aside>
  );
}

// Sample only a settled paused frame. Never invalidate the editor's GPU cache.
export function useNodeThumbs(
  video: React.RefObject<HTMLVideoElement | null>,
  grade: Grade,
) {
  const [images, show] = useState<string[]>([]);
  const pipe = React.useRef<ReturnType<typeof pipeline> | null>(null);
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  useEffect(
    () => () => {
      pipe.current?.dispose();
      pipe.current = null;
      canvas.current
        ?.getContext("webgl2")
        ?.getExtension("WEBGL_lose_context")
        ?.loseContext();
      canvas.current = null;
    },
    [],
  );
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let timer: number;
    function stop() {
      clearTimeout(timer);
    }
    function schedule() {
      stop();
      timer = window.setTimeout(() => {
        if (!v.paused || v.seeking || v.readyState < 2) return;
        try {
          const ratio = 128 / Math.max(v.videoWidth, v.videoHeight);
          const w = Math.max(1, Math.round(v.videoWidth * ratio)),
            h = Math.max(1, Math.round(v.videoHeight * ratio));
          const c = (canvas.current ??= document.createElement("canvas"));
          const p = (pipe.current ??= pipeline(c, w, h));
          p.context.drawImage(v, 0, 0, w, h);
          const list = nodes(grade),
            result: string[] = [],
            time = v.currentTime;
          function step() {
            if (!v.paused || v.seeking || time !== v.currentTime) return;
            try {
              const i = result.length;
              p.render(
                selectNode({ global: {} }, list.slice(0, i + 1), i),
                time,
                true,
              );
              result.push(c.toDataURL("image/jpeg", 0.82));
              if (result.length < list.length)
                timer = window.setTimeout(step, 32);
              else show(result);
            } catch {
              show([]);
            }
          }
          step();
        } catch {
          show([]);
        }
      }, 850);
    }
    const events = ["pause", "seeked", "loadeddata"];
    events.forEach((e) => v.addEventListener(e, schedule));
    v.addEventListener("play", stop);
    schedule();
    return () => {
      stop();
      events.forEach((e) => v.removeEventListener(e, schedule));
      v.removeEventListener("play", stop);
    };
  }, [video, grade]);
  return images;
}
