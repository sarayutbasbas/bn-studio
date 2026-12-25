import { Lock, LockOpen, Sparkles } from "lucide-react";
import { NodeLibrary, useNodeThumbs, type LibraryProps } from "./NodeLibrary";
import { ThumbRange } from "./MaskInput";
import { useEditorDialog } from "./EditorDialog";
import { tones, toneIds, type Tone } from "./cinematicTones";
import { MAX_NODES } from "./gradeStack";
import React from "react";
import { ResetButton } from "./ResetButton";
import {
  GripVertical,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Pencil,
} from "lucide-react";
import { nodes, selectNode, type ColorNode } from "./gradeStack";
import type { Grade } from "./videoGrade";

export function VideoNodes({
  grade,
  autoGrade,
  opacity,
  change,
  select,
  close,
  video,
  lock,
  ...libraryProps
}: LibraryProps & {
  video: React.RefObject<HTMLVideoElement | null>;
  lock: (i: number) => void;
  opacity: (index: number, value: number) => void;
  grade: Grade;
  autoGrade: (tone?: "auto" | Tone) => void;
  change: (g: Grade) => void;
  select: (g: Grade) => void;
  close: () => void;
}) {
  const images = useNodeThumbs(video, grade);
  const { ask, dialog } = useEditorDialog();
  const list = nodes(grade),
    index = grade.upstream?.length ?? 0;
  function update(next: ColorNode[], i: number) {
    change(selectNode(grade, next, i));
  }
  const box = React.useRef<HTMLDivElement>(null);
  // Keep the selected row visible when adding, reordering or reopening the sheet.
  React.useLayoutEffect(()=>{
    const row=box.current?.children[index], panel=box.current?.parentElement;
    if(!row||!panel)return;
    const bounds=row.getBoundingClientRect(), view=panel.getBoundingClientRect();
    if(bounds.top<view.top)panel.scrollTop+=bounds.top-view.top-6;
    else if(bounds.bottom>view.bottom)panel.scrollTop+=bounds.bottom-view.bottom+6;
  },[index,list.length]);
  const drag = React.useRef<{
    id: number;
    from: number;
    to: number;
    start: number;
    y: number;
    scroll: number;
    step: number;
    raf: number;
  } | null>(null);
  React.useEffect(() => () => cancelAnimationFrame(drag.current?.raf ?? 0), []);
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= list.length) return;
    const selected = list[index];
    const next = list.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    update(next, next.indexOf(selected));
  }
  function paint() {
    const d = drag.current,
      el = box.current;
    if (!d || !el) return;
    const scroller = el.parentElement;
    const { top, bottom, height } = scroller.getBoundingClientRect(),
      edge = Math.min(32, height / 4);
    const before = scroller.scrollTop;
    const overflow = d.y - Math.max(top + edge, Math.min(d.y, bottom - edge));
    scroller.scrollTop += Math.max(-10, Math.min(10, overflow / 3));
    const dy = d.y - d.start + scroller.scrollTop - d.scroll;
    d.to = Math.max(
      0,
      Math.min(list.length - 1, d.from + Math.round(dy / d.step)),
    );
    Array.from(el.children).forEach((row, i) => {
      const offset =
        i === d.from
          ? dy
          : i > d.from && i <= d.to
            ? -d.step
            : i < d.from && i >= d.to
              ? d.step
              : 0;
      (row as HTMLElement).style.transform = "translateY(" + offset + "px)";
    });
    d.raf = before !== scroller.scrollTop ? requestAnimationFrame(paint) : 0;
  }
  function finish(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const drop = e.type === "pointerup";
    cancelAnimationFrame(d.raf);
    if (drop) {
      d.y = e.clientY;
      paint();
      cancelAnimationFrame(d.raf);
    }
    drag.current = null;
    Array.from(box.current.children).forEach((row) => {
      row.removeAttribute("data-lift");
      (row as HTMLElement).style.transform = "";
    });
    box.current.removeAttribute("data-sorting");
    if (drop) move(d.from, d.to);
  }
  function add(copy: boolean) {
    if (list.length >= MAX_NODES) return;
    const item = copy
      ? {
          ...structuredClone(list[index]),
          locked: false,
          name: (grade.name || "Node " + (index + 1)) + " สำเนา",
        }
      : { global: {} };
    list.splice(index + 1, 0, item);
    update(list, index + 1);
  }
  return (
    <>
      <div className="veTitle title nodeHead">
        <b>
          โหนดสี{" "}
          <span>
            {list.length}/{MAX_NODES}
          </span>
        </b>
        <button
          className="outline autoGrade"
          aria-label="AI Cinematic"
          disabled={list.length >= MAX_NODES}
          onClick={() => autoGrade()}
        >
          <Sparkles size={16} aria-hidden="true" /> AI
        </button>
        {(list.length > 1 ||
          grade.name ||
          grade.disabled ||
          grade.preset ||
          grade.curves ||
          Object.keys(grade.global).length > 0) && (
          <ResetButton
            name="โหนดสี"
            label="ล้างโหนดสีทั้งหมด"
            message="ล้างโหนดสีทั้งหมดแล้วเริ่มใหม่ด้วยโหนดเดียว"
            reset={() => update([{ global: {} }], 0)}
          />
        )}
        <button className="outline finishSecondary" onClick={close}>
          เสร็จสิ้น
        </button>
      </div>
      <section className="veControls nodeSheet" aria-label="ลำดับการเกลี่ยสี">
        <div className="nodeList" ref={box}>
          {list.map((node, i) => (
            <div
              key={i}
              data-current={i === index}
              data-muted={!!node.disabled}
            >
              <button
                className="nodeGrip"
                aria-label={"ย้ายโหนด " + (i + 1)}
                aria-keyshortcuts="ArrowUp ArrowDown"
                disabled={node.locked || list.length < 2}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  const to = i + (e.key === "ArrowUp" ? -1 : 1);
                  move(i, to);
                  box.current.children[to]
                    ?.querySelector<HTMLButtonElement>(".nodeGrip")
                    ?.focus();
                }}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0 || drag.current) return;
                  const el = box.current;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const step =
                    el.children[1].getBoundingClientRect().top -
                    el.children[0].getBoundingClientRect().top;
                  drag.current = {
                    id: e.pointerId,
                    from: i,
                    to: i,
                    start: e.clientY,
                    y: e.clientY,
                    scroll: el.parentElement.scrollTop,
                    step,
                    raf: 0,
                  };
                  el.dataset.sorting = "";
                  e.currentTarget.parentElement.dataset.lift = "";
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || d.id !== e.pointerId) return;
                  d.y = e.clientY;
                  if (!d.raf) d.raf = requestAnimationFrame(paint);
                }}
                onPointerUp={finish}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
              >
                <GripVertical />
              </button>
              <button
                className="nodeName"
                aria-label={"เลือกโหนด " + (i + 1)}
                aria-pressed={i === index}
                onClick={() => {
                  select(selectNode(grade, list, i));
                }}
              >
                {images[i] ? (
                  <img alt="" src={images[i]} />
                ) : (
                  <span>{String(i + 1).padStart(2, "0")}</span>
                )}
                {node.name || "Node " + (i + 1)}
              </button>
              <button
                aria-label={
                  (node.locked ? "ปลดล็อก" : "ล็อก") + "โหนด " + (i + 1)
                }
                aria-pressed={!!node.locked}
                className="nodeLock"
                onClick={() => lock(i)}
              >
                {node.locked ? <Lock /> : <LockOpen />}
              </button>
              <button
                disabled={node.locked}
                aria-label={(node.disabled ? "เปิด" : "ปิด") + "โหนด " + (i + 1)}
                onClick={() => {
                  list[i] = { ...node, disabled: !node.disabled };
                  update(list, index);
                }}
              >
                {node.disabled ? <EyeOff /> : <Eye />}
              </button>
              <button
                className="nodeDelete"
                aria-label={"ลบโหนด " + (i + 1)}
                disabled={node.locked || list.length === 1}
                onClick={async () => {
                  if (
                    !(await ask({
                      title: "ลบโหนดสี?",
                      message:
                        "ต้องการลบ “" +
                        (node.name || "Node " + (i + 1)) +
                        "” หรือไม่",
                      action: "ลบ",
                      destructive: true,
                    }))
                  )
                    return;
                  list.splice(i, 1);
                  update(
                    list,
                    Math.min(i < index ? index - 1 : index, list.length - 1),
                  );
                }}
              >
                <Trash2 />
              </button>
              <div className="nodeStrength thumbOnly">
                {node.locked ? (
                  <div className="rangeTrack" inert>
                    <input
                      disabled
                      type="range"
                      value={node.global.nodeOpacity ?? 100}
                      aria-label="ล็อกความเข้ม"
                      style={{
                        backgroundImage: `linear-gradient(90deg,#8ab5ef ${node.global.nodeOpacity ?? 100}%,#55575b 0)`,
                      }}
                    />
                  </div>
                ) : (
                  <ThumbRange
                    min={0}
                    max={100}
                    step={1}
                    value={node.global.nodeOpacity ?? 100}
                    label={"ความเข้มโหนด " + (i + 1)}
                    gradient={
                      "#8ab5ef 0% var(--progress),#55575b var(--progress) 100%"
                    }
                    set={(value) => opacity(i, value)}
                    reset={() => opacity(i, 100)}
                    end={() => {}}
                  />
                )}
                <output>{node.global.nodeOpacity ?? 100}%</output>
              </div>
            </div>
          ))}
        </div>
        {dialog}
        <div className="nodeActions">
          <button
            disabled={list.length >= MAX_NODES}
            onClick={() => add(false)}
          >
            <Plus />
            เพิ่มโหนด
          </button>
          <button disabled={list.length >= MAX_NODES} onClick={() => add(true)}>
            <Copy />
            ทำสำเนา
          </button>
        </div>
        <NodeLibrary {...libraryProps} grade={grade} change={change} />
        <label className="nodeRename">
          <Pencil />
          <input
            disabled={grade.locked}
            key={index + "-" + grade.name}
            aria-label="ชื่อโหนด"
            placeholder={"Node " + (index + 1)}
            maxLength={48}
            defaultValue={grade.name ?? ""}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name !== (grade.name ?? ""))
                change({ ...grade, name: name || undefined });
            }}
          />
        </label>
        <h3 className="nodeLooksTitle">Cinematic Tones</h3>
        <div className="cineLooks" role="group" aria-label="Cinematic Tones">
          {toneIds.map((t) => (
            <button
              key={t}
              disabled={list.length >= MAX_NODES}
              onClick={() => autoGrade(t)}
            >
              <i
                aria-hidden="true"
                style={{
                  background:
                    "linear-gradient(120deg," +
                    tones[t].palette.split(" ").join(",") +
                    ")",
                }}
              />
              {tones[t].name}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
