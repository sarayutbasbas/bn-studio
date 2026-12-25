import { ValueEditor } from "./EditorUX";
import { drawGlass, glassSize, glassPixels, maskRadius } from "./BrushGlass";
import { usePhotoGestures } from "./PhotoGestures";
import { createPortal } from "react-dom";
import React, { useRef, useState, useEffect } from "react";

export const SliderActivity = React.createContext<(active: boolean) => void>(
  () => {},
);

// Parent editors recreate action closures on each update. Keep unchanged
// tracks mounted and route events to the latest committed actions.
export function ThumbRange({set, reset, end, ...props}: React.ComponentProps<typeof RangeTrack>) {
  const actions=useRef({set,reset,end});
  React.useLayoutEffect(()=>{actions.current={set,reset,end}});
  const stable=React.useMemo(()=>({
    set:(...args)=>actions.current.set(...args),
    reset:()=>actions.current.reset(),
    end:(...args)=>actions.current.end(...args),
  }),[]);
  return <MemoTrack {...props} {...stable}/>;
}
const MemoTrack=React.memo(RangeTrack);
function RangeTrack({
  min,
  max,
  step,
  value,
  label,
  gradient,
  set,
  reset,
  end,
  onPress = undefined,
}) {
  const drag = useRef<any>(null);
  const activity = React.useContext(SliderActivity);
  const input = useRef<HTMLInputElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const videoDialog = useRef<Element | null>(null);
  const lastTap = useRef(-Infinity);
  const [editing, edit] = useState(false);
  React.useLayoutEffect(() => {
    const row = input.current?.closest(".thumbOnly");
    const output =
      row?.querySelector<HTMLElement>("output") ??
      row?.previousElementSibling?.querySelector<HTMLElement>("output");
    if (!output) return;
    const original = ["role", "tabindex", "data-number", "aria-label"].map(
      name => [name, output.getAttribute(name)] as const
    );
    output.setAttribute("role", "button");
    output.tabIndex = 0;
    output.dataset.number = "";
    output.setAttribute("aria-label", "พิมพ์ค่า " + label);
    function open(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      edit(true);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Enter" || e.key === " ") open(e);
    }
    output.addEventListener("click", open);
    output.addEventListener("keydown", key);
    return () => {
      output.removeEventListener("click", open);
      output.removeEventListener("keydown", key);
      for (const [name, value] of original) {
        if (value === null) output.removeAttribute(name);
        else output.setAttribute(name, value);
      }
    };
  }, [label]);
  const center =
    min < 0 && max > 0 ? 0 : min + Math.round((max - min) / 2 / step) * step;
  function haptic(from: number, to: number) {
    if ((from < center && to >= center) || (from > center && to <= center)) {
      try {
        navigator.vibrate?.(9);
      } catch {}
    }
  }
  function flush(d) {
    d.frame = 0;
    if (d.sent !== d.next) {
      d.sent = d.next;
      d.apply(d.next, true);
    }
  }
  const [preview, showPreview] = useState(false);
  function finish() {
    onPress?.(false);
    showPreview(false);
    const d = drag.current;
    if (d?.active) {
      cancelAnimationFrame(d.frame);
      flush(d);
      activity(false);
    }
    d?.detach?.();
    if (d) end();
    drag.current = null;
  }
  useEffect(() => {
    // Only the active pointer needs a window blur listener.
    return () => {
      if (drag.current?.active) {
        cancelAnimationFrame(drag.current.frame);
        activity(false);
      }
      onPress?.(false);
      drag.current?.detach?.();
    };
  }, [onPress]);
  const fraction = (value - min) / (max - min);
  return (
    <div
      className="rangeTrack"
      data-adjusting={preview || undefined}
      onPointerDown={(e) => {
        if (editing || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        videoDialog.current = e.currentTarget.closest(".videoEdit");
        onPress?.(true);
        drag.current = {
          detach:()=>window.removeEventListener("blur",finish),
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          value,
          sent: value,
          next: value,
          width: e.currentTarget.clientWidth - 18,
          center:
            e.currentTarget.getBoundingClientRect().left +
            9 +
            fraction * (e.currentTarget.clientWidth - 18),
          thumb: (e.target as Element).classList.contains("thumbGrip"),
        };
        window.addEventListener("blur",finish);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y;
        if (!d.active) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < (d.thumb ? 1 : 4)) return;
          if (!d.thumb && Math.abs(dx) <= Math.abs(dy)) {
            finish();
            return;
          }
          d.active = true;
          lastTap.current = -Infinity;
          activity(true);
          if (videoDialog.current) showPreview(true);
          if (
            e.currentTarget.closest("main[data-overlay-controls] aside") &&
            matchMedia("(max-width:760px)").matches
          )
            showPreview(true);
        }
        const ticks = Math.round(
          (d.value - min + (dx * (max - min)) / d.width) / step,
        );
        const next = Math.min(
          max,
          Math.max(min, +(min + ticks * step).toFixed(5)),
        );
        if (next === d.next) return;
        haptic(d.next, next);
        // Track the finger immediately, coalescing expensive edits per display frame.
        input.current!.value = String(next);
        grip.current!.style.left = ((next - min) / (max - min)) * 100 + "%";
        d.next = next;
        d.apply = set;
        if (!d.frame) d.frame = requestAnimationFrame(() => flush(d));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (
          d?.id === e.pointerId &&
          !d.active &&
          (d.thumb || Math.abs(d.x - d.center) <= 9)
        ) {
          const twice = e.timeStamp - lastTap.current < 350;
          lastTap.current = twice ? -Infinity : e.timeStamp;
          if (twice) reset();
        } else if (
          d &&
          d.id === e.pointerId &&
          !d.active &&
          Math.abs(d.x - d.center) > 9
        )
          set(
            Math.min(
              max,
              Math.max(
                min,
                +(d.value + Math.sign(d.x - d.center) * 3 * step).toFixed(5),
              ),
            ),
            false,
          );
        finish();
      }}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onContextMenu={(e) => e.preventDefault()}
    >
      {editing && (
        <ValueEditor
          {...{ label, min, max, step, value, set, reset, end }}
          close={() => edit(false)}
        />
      )}
      {preview &&
        createPortal(
          <div className="adjustPreview" aria-hidden="true">
            <output>
              {label}: {value > 0 && min < 0 ? "+" : ""}
              {step === 0.01 ? value.toFixed(2) : value}
            </output>
          </div>,
          videoDialog.current ?? document.body,
        )}
      <input
        ref={input}
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={
          {
            "--progress": fraction * 100 + "%",
            backgroundImage:
              "linear-gradient(90deg," + (gradient || "#55575b,#55575b") + ")",
          } as React.CSSProperties
        }
        onChange={(e) => {
          haptic(value, +e.target.value);
          set(+e.target.value, true);
        }}
        onKeyUp={end}
        onBlur={end}
      />
      <div className="thumbPath">
        <div
          ref={grip}
          className="thumbGrip"
          style={{ left: fraction * 100 + "%" }}
        />
      </div>
    </div>
  );
}

export function useMaskInput({
  canvas,
  enabled,
  layer,
  brush,
  frame,
  zoom,
  offset,
  commitView,
  commit,
  liveBrush,
  onOriginal,
}) {
  // Pinch the existing composited canvas, including its mask. Publish the
  // final coordinates once, after the last finger leaves the viewport.
  const view = usePhotoGestures({
    zoom,
    offset,
    enabled,
    maskMode: true,
    brushMode: !!brush,
    commit: commitView,
    before: () => {},
    adjacent: null,
    step: undefined,
    onVertical: undefined,
  });
  const pointers = useRef(new Set<number>()),
    session = useRef<any>({});
  const holdTimer = useRef<number>(0);
  function stopHold() {
    clearTimeout(holdTimer.current);
    clearTimeout(session.current.dab);
    if (session.current.original) {
      session.current.original = false;
      onOriginal?.(false);
    }
  }
  const [pending, preview] = useState<any>(null);
  useEffect(() => {
    pointers.current.clear();
    session.current = {};
    preview(null);
    function blur() {
      view.cancel();
      stopHold();
      pointers.current.clear();
      session.current = {};
      preview(null);
    }
    window.addEventListener("blur", blur);
    return () => {
      view.cancel();
      window.removeEventListener("blur", blur);
      stopHold();
    };
  }, [enabled, layer, brush]);
  const points = pointers.current;
  function release(e) {
    if (!points.delete(e.pointerId)) return;
    view.up(e);
    stopHold();
    const s = session.current;
    if (!points.size) {
      session.current = {};
      preview(null);
      if (e.type === "pointerup" && s.stroke?.kind === "brush")
        commit(s.stroke);
    }
  }
  const handlers = enabled
    ? {
        onPointerDown(e) {
          const el = canvas.current;
          if (
            e.button !== 0 ||
            (e.target !== el && e.target !== e.currentTarget)
          )
            return;
          view.down(e, el);
          points.add(e.pointerId);
          stopHold();
          if (points.size >= 2) {
            preview(null);
            session.current = {};
          } else if (brush?.kind === "brush" && layer && e.target === el) {
            const stroke = {
              ...brush,
              // Keep selection width constant on screen as the photo zooms.
              radius: brush.screenSize ? brush.radius / zoom : brush.radius,
              erase: !!brush.erase !== !!layer.invert,
              frame,
              points: [position(e)],
            };
            session.current = {
              stroke: { ...stroke, points: stroke.points.slice() },
            };
            // A pinch starts with one pointer. Avoid drawing and immediately
            // discarding a dab when the second finger arrives.
            const active = session.current;
            if (!onOriginal)
              active.dab = window.setTimeout(() => {
                if (
                  session.current === active &&
                  active.stroke.points.length === 1
                )
                  preview(stroke);
              }, 48);
          } else session.current = {};
          if (onOriginal && points.size === 1) {
            const s = session.current;
            s.origin = [e.clientX, e.clientY];
            holdTimer.current = window.setTimeout(() => {
              if (session.current !== s || points.size !== 1) return;
              preview(null);
              session.current = { original: true };
              onOriginal(true);
            }, 260);
          }
        },
        onPointerMove(e) {
          if (!points.has(e.pointerId)) return;
          const s = session.current;
          if (s.original) return;
          if (s.origin) {
            if (
              Math.hypot(e.clientX - s.origin[0], e.clientY - s.origin[1]) <= 6
            )
              return;
            clearTimeout(holdTimer.current);
            delete s.origin;
          }
          view.move(e);
          if (points.size === 1 && s.stroke) {
            const p = position(e);
            const lastPoint = s.stroke.points.at(-1);
            if (lastPoint[0] === p[0] && lastPoint[1] === p[1]) return;
            s.stroke.points.push(p);
            if (!s.frameId)
              s.frameId = requestAnimationFrame(() => {
                s.frameId = 0;
                if (session.current !== s) return;
                const next = { ...s.stroke, points: s.stroke.points.slice() };
                // Keep menu layout and React reconciliation out of the pointer loop.
                if (next.warp || !liveBrush.current) preview(next);
                else liveBrush.current(next);
              });
          }
        },
        onPointerUp: release,
        onPointerCancel: release,
        onLostPointerCapture: release,
      }
    : {};
  function position(e) {
    const b = canvas.current.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height].map(
      (v) => Math.min(1, Math.max(0, v)),
    );
  }
  return { handlers, pending };
}

export function BrushLens({
  canvas,
  point,
  diameter,
  fixed = false,
  follow = null,
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  function paint([u, v]) {
    const src = canvas.current;
    const glass = ref.current;
    if (!src || !glass) return;
    const box = src.getBoundingClientRect();
    const x = box.left + u * box.width;
    const y = box.top + v * box.height;
    const edge = glassSize / 2 + 10;
    const gap = edge + 40;
    const top = fixed
      ? edge + 48
      : y >= edge + gap || y > innerHeight / 2
        ? y - gap
        : y + gap;
    glass.style.left =
      (fixed ? edge : Math.max(edge, Math.min(innerWidth - edge, x))) + "px";
    glass.style.top = Math.max(edge, Math.min(innerHeight - edge, top)) + "px";
    drawGlass(
      glass,
      [src],
      u,
      v,
      box.width,
      box.height,
      maskRadius(diameter, box.width, box.height),
    );
  }
  React.useLayoutEffect(() => {
    if (follow) follow.current = paint;
    paint(point);
    return () => {
      if (follow) follow.current = null;
    };
  }, [canvas, point, diameter, follow, fixed]);
  return createPortal(
    <canvas
      className="brushLens"
      aria-hidden="true"
      ref={ref}
      style={{ width: glassSize, height: glassSize }}
      width={glassPixels}
      height={glassPixels}
    />,
    document.body,
  );
}
