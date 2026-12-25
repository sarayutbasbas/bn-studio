import React, { useState, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import {
  Star,
  X,
  GripVertical,
  RotateCcw,
  Check,
  SlidersHorizontal,
  Maximize,
  Rows2,
  Columns2,
} from "lucide-react";
import "./editorUX.css";

function Popup({ close, children, title, tools = false }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    d.showModal();
    d.querySelector("input")?.select();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-label={title}
      className={tools ? "uxPopup uxTools" : "uxPopup"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {tools ? (
        <div className="uxToolsHead">
          <h2>{title}</h2>
          <button aria-label="ปิด" onClick={close}><X /></button>
        </div>
      ) : <strong>{title}</strong>}
      {children}
    </dialog>,
    document.body,
  );
}
export function ValueEditor({
  label,
  value,
  min,
  max,
  step,
  set,
  reset,
  end,
  close,
}) {
  const [text, write] = useState(String(+Number(value).toFixed(5)));
  const number = Number(text.trim().replace(",", "."));
  const valid =
    text.trim() !== "" &&
    Number.isFinite(number) &&
    number >= min &&
    number <= max;
  return (
    <Popup title={label} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          set(
            Math.max(
              min,
              Math.min(
                max,
                +(min + Math.round((number - min) / step) * step).toFixed(6),
              ),
            ),
            false,
          );
          end();
          close();
        }}
      >
        <div className="uxNumber">
          {min < 0 && (
            <button
              type="button"
              aria-label="เปลี่ยนเครื่องหมาย"
              onClick={() =>
                write(text.startsWith("-") ? text.slice(1) : "-" + text)
              }
            >
              ±
            </button>
          )}
          <input
            autoFocus
            inputMode="decimal"
            aria-label={"ค่า " + label}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
        </div>
        <small>
          {min} ถึง {max} · ทีละ {step}
        </small>
        <footer>
          <button
            type="button"
            onClick={() => {
              reset();
              end();
              close();
            }}
          >
            รีเซ็ต
          </button>
          <button type="button" onClick={close}>
            ยกเลิก
          </button>
          <button disabled={!valid}>เสร็จสิ้น</button>
        </footer>
      </form>
    </Popup>
  );
}
export function useToolOrder(mode: string, ids: number[], names: string[]) {
  const key = "StudioBN.tools." + mode;
  const [data, save] = useState<{ order: number[]; stars: number[] }>(() => {
    try {
      const x = JSON.parse(localStorage.getItem(key) || "null");
      if (Array.isArray(x?.order) && Array.isArray(x.stars))
        return {
          order: [...new Set<number>([...x.order, ...ids])].filter((i) =>
            ids.includes(i),
          ),
          stars: x.stars.filter((i) => ids.includes(i)),
        };
    } catch {}
    return { order: ids, stars: [] };
  });
  const [open, show] = useState(false);
  const star = (i: number) => data.stars.includes(i);
  const order = React.useMemo(() => {
    const pinned = new Set(data.stars);
    return data.order.slice().sort((a, b) => +pinned.has(b) - +pinned.has(a));
  }, [data]);
  function update(next: typeof data) {
    save(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  function startDrag(event: React.PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const row = handle.parentElement!;
    const list = row.parentElement!;
    const rows = Array.from(list.children) as HTMLElement[];
    const bounds = list.getBoundingClientRect();
    const height = row.getBoundingClientRect().height;
    const origin = event.clientY + list.scrollTop;
    const group = order.map((id, n) => star(id) === star(order[index]) ? n : -1).filter(n => n >= 0);
    const low = group[0] - index, high = group[group.length - 1] - index;
    let y = event.clientY, by = 0, frame = 0;
    const pointer = event.pointerId;
    handle.setPointerCapture(pointer);
    row.classList.add("dragging");
    function draw() {
      const delta = Math.max(low * height, Math.min(high * height, y + list.scrollTop - origin));
      row.style.transform = 'translateY(' + delta + 'px)';
      by = Math.round(delta / height);
      rows.forEach((item, n) => {
        if (n === index) return;
        const shift = n > index && n <= index + by ? -height :
          n < index && n >= index + by ? height : 0;
        item.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
      });
    }
    function scroll() {
      const before = list.scrollTop;
      if (y < bounds.top + 30) list.scrollTop -= 6;
      else if (y > bounds.bottom - 30) list.scrollTop += 6;
      if (before !== list.scrollTop) {
        draw();
        frame = requestAnimationFrame(scroll);
      }
    }
    handle.onpointermove = e => {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      draw();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scroll);
    };
    handle.onpointerup = handle.onlostpointercapture = handle.onpointercancel = e => {
      if (e.pointerId !== pointer) return;
      cancelAnimationFrame(frame);
      row.classList.remove("dragging");
      rows.forEach(item => item.style.transform = "");
      handle.onpointermove = handle.onpointerup = handle.onlostpointercapture = handle.onpointercancel = null;
      if (e.type === "pointerup" && by) move(order[index], by);
    };
  }
  function move(i: number, by: number) {
    const pos = order.indexOf(i);
    const next = order.slice();
    next.splice(pos, 1);
    next.splice(pos + by, 0, i);
    update({ ...data, order: next });
  }
  return {
    order,
    star,
    open: () => show(true),
    popup: open && (
      <Popup tools title="เครื่องมือโปรด" close={() => show(false)}>
        <div className="uxList">
          {order.map((id, i) => (
            <div key={id}>
              <button
                aria-label={"รายการโปรด " + names[id]}
                aria-pressed={star(id)}
                onClick={() =>
                  update({
                    ...data,
                    stars: star(id)
                      ? data.stars.filter((n) => n !== id)
                      : [...data.stars, id],
                  })
                }
              >
                <Star fill={star(id) ? "currentColor" : "none"} />
              </button>
              <span>{names[id]}</span>
              <button
                className="uxGrip"
                aria-label={"ลากเพื่อจัดลำดับ " + names[id]}
                aria-keyshortcuts="ArrowUp ArrowDown"
                onPointerDown={e => startDrag(e, i)}
                onKeyDown={e => {
                  const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                  if (!by) return;
                  e.preventDefault();
                  if (order[i + by] != null && star(order[i + by]) === star(id)) {
                    move(id, by);
                    const button = e.currentTarget;
                    requestAnimationFrame(() => button.scrollIntoView({ block: "nearest" }));
                  }
                }}
              >
                <GripVertical />
              </button>
            </div>
          ))}
        </div>
        <footer>
          <button aria-label="คืนค่าเดิม" onClick={() => update({ order: ids, stars: [] })}>
            <RotateCcw />
          </button>
          <button aria-label="เสร็จสิ้น" onClick={() => show(false)}><Check /></button>
        </footer>
      </Popup>
    ),
  };
}
export function UXActions({
  tools = undefined,
  full = undefined,
  vertical = undefined,
  flip = undefined,
}) {
  return (
    <>
      {full && <button onClick={full}>
        <Maximize />
        พรีวิวเต็มจอ
      </button>}
      {flip && (
        <button onClick={flip}>
          {vertical ? <Columns2 /> : <Rows2 />}เปรียบเทียบ
          {vertical ? "ซ้าย–ขวา" : "บน–ล่าง"}
        </button>
      )}
      {tools && <button onClick={tools.open}>
        <SlidersHorizontal />
        เครื่องมือโปรด
      </button>}
    </>
  );
}
