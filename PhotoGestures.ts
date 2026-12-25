import type { pullPreviewLayer } from "./Sheets";
import { dragPhoto } from "./SlidePhoto";
import { useEffect, useRef } from "react";

export const maxZoom = 16;
const bound = (n, limit) => Math.max(-limit, Math.min(limit, n));
type Point = { x: number; y: number };
type View = { scale: number; x: number; y: number };
type Session = {
  points: Map<number, Point>;
  origin: Point;
  started: number;
  multi: boolean;
  moved: boolean;
  vertical?: "up" | "down";
  pull?: ReturnType<typeof pullPreviewLayer>;
  held?: boolean;
  width: number;
  height: number;
  center: Point;
  view: View;
  base: View;
  distance: number;
  midpoint: Point;
  frame: number;
  hold: number;
  drag?: ReturnType<typeof dragPhoto>;
  el: HTMLCanvasElement;
};

export function usePhotoGestures({
  zoom,
  offset,
  commit,
  step,
  onVertical,
  dragLayers = undefined as undefined | (() => HTMLElement[]),
  onTransform = undefined as undefined | ((scale:number, transform:string)=>void),
  onTap = undefined as undefined | (() => void),
  adjacent,
  before,
  enabled,
  brushMode = false,
  maskMode = false,
}) {
  const current = useRef<Session | null>(null);
  function cancel() {
    const g = current.current;
    if (!g) return;
    clearTimeout(g.hold);
    if(g.held)before(false);
    cancelAnimationFrame(g.frame);
    g.pull?.cancel();
    g.drag?.reset();
    g.el.style.transform = maskMode
      ? `translate(${offset[0]*(zoom-1)*50}%,${offset[1]*(zoom-1)*50}%) scale(${zoom})`
      : "";
    onTransform?.(zoom,g.el.style.transform);
    current.current = null;
  }
  useEffect(() => cancel, [enabled, brushMode, maskMode]);
  function down(e, el = e.currentTarget) {
    if (!enabled || e.button !== 0) return;
    // Route both the photo and its letterbox margins through the same gesture session.
    (maskMode ? e.currentTarget : el).setPointerCapture(e.pointerId);
    const p = { x: e.clientX, y: e.clientY };
    if (!current.current) {
      const b = el.getBoundingClientRect(),
        width = b.width / zoom,
        height = b.height / zoom;
      const view = {
        scale: zoom,
        x: (offset[0] * width * (zoom - 1)) / 2,
        y: (offset[1] * height * (zoom - 1)) / 2,
      };
      current.current = {
        points: new Map(),
        origin: p,
        started: performance.now(),
        multi: false,
        moved: false,
        width,
        height,
        center: {
          x: b.left + b.width / 2 - view.x,
          y: b.top + b.height / 2 - view.y,
        },
        view,
        base: view,
        distance: 1,
        midpoint: p,
        frame: 0,
        hold:
          brushMode || maskMode ? 0 : window.setTimeout(() => {
            if (current.current) current.current.held = true;
            before(true);
          }, 260),
        el,
      };
    }
    const g = current.current;
    g.points.set(e.pointerId, p);
    if (g.points.size > 1) {
      clearTimeout(g.hold);
      before(false);
      g.drag?.reset();
      g.drag = undefined;
      g.pull?.cancel();
      g.pull = undefined;
      g.multi = true;
      const [a, b] = [...g.points.values()];
      g.base = g.view;
      g.distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      g.midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  function move(e) {
    const g = current.current,
      prev = g?.points.get(e.pointerId);
    if (!g || !prev) return;
    const p = { x: e.clientX, y: e.clientY };
    g.points.set(e.pointerId, p);
    if (brushMode && g.points.size !== 2) return;
    if (!g.moved && Math.hypot(p.x - g.origin.x, p.y - g.origin.y) > 5) {
      clearTimeout(g.hold);
      before(false);
      g.moved = true;
    }
    let { scale, x, y } = g.view;
    if (g.points.size === 2) {
      const [a, b] = [...g.points.values()];
      scale = Math.max(
        1,
        Math.min(
          maxZoom,
          (g.base.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.distance,
        ),
      );
      // Keep the image point under the original midpoint between both fingers.
      x =
        (a.x + b.x) / 2 -
        g.center.x -
        ((g.midpoint.x - g.center.x - g.base.x) * scale) / g.base.scale;
      y =
        (a.y + b.y) / 2 -
        g.center.y -
        ((g.midpoint.y - g.center.y - g.base.y) * scale) / g.base.scale;
    } else if (g.points.size === 1 && scale > 1) {
      x += p.x - prev.x;
      y += p.y - prev.y;
    } else if (!maskMode && !g.multi && g.moved) {
      const dx = p.x - g.origin.x;
      const dy = p.y - g.origin.y;
      if (!g.vertical && onVertical && !g.held && !g.drag && Math.abs(dy) > 10 && Math.abs(dy) > 1.4 * Math.abs(dx)) {
        g.vertical = dy>0 ? "down" : "up";
        if (dy>0) g.pull=onVertical(true);
      }
      g.pull?.move(dy);
      if (g.vertical || !adjacent) return;
      if (!g.drag && Math.abs(dx) > Math.abs(p.y - g.origin.y))
        g.drag = dragPhoto(g.el, adjacent, dragLayers?.());
      g.drag?.move(dx);
      return;
    } else return;
    x = bound(x, (g.width * (scale - 1)) / 2);
    y = bound(y, (g.height * (scale - 1)) / 2);
    if (scale===g.view.scale && x===g.view.x && y===g.view.y) return;
    g.view = {scale,x,y};
    if (!g.frame)
      g.frame = requestAnimationFrame(() => {
        g.frame = 0;
        const { x, y, scale } = g.view;
        g.el.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
        onTransform?.(scale,g.el.style.transform);
      });
  }
  function up(e) {
    const g = current.current;
    if (!g || !g.points.delete(e.pointerId)) return;
    clearTimeout(g.hold);
    before(false);
    if (g.points.size) return;
    cancelAnimationFrame(g.frame);
    current.current = null;
    const { scale, x, y } = g.view;
    if (!g.multi && (brushMode || !g.moved)) {
      if (!brushMode && !g.moved && !g.held && e.type === "pointerup") onTap?.();
      return;
    }
    if (g.multi || scale > 1) {
      const z = scale < 1.015 ? 1 : scale;
      const o =
        z === 1
          ? [0, 0]
          : [(2 * x) / (g.width * (z - 1)), (2 * y) / (g.height * (z - 1))];
      g.el.style.transform = `translate(${o[0] * (z - 1) * 50}%,${o[1] * (z - 1) * 50}%) scale(${z})`;
      onTransform?.(z,g.el.style.transform);
      if(z!==zoom || o[0]!==offset[0] || o[1]!==offset[1]) commit(z, o);
    } else if (!maskMode) {
      const dx = e.clientX - g.origin.x,
        dy = e.clientY - g.origin.y;
      if (g.vertical) {
        const released=e.type==="pointerup" && Math.abs(dy)>1.4*Math.abs(dx);
        if (g.pull) {
          if (released) g.pull.move(dy);
          g.pull.finish(released);
        } else if (released && g.vertical==="up" && dy<=-48) onVertical?.(false);
        return;
      }
      if (
        Math.abs(dx) > Math.max(42, Math.min(86, g.width * 0.15)) &&
        Math.abs(dx) > 1.6 * Math.abs(dy) &&
        e.type === "pointerup"
      ) {
        g.drag?.move(dx);
        step(dx < 0 ? 1 : -1, g.drag?.finish(true));
      } else g.drag?.finish(false);
    }
  }
  return { down, move, up, cancel, multi: () => !!current.current?.multi };
}
