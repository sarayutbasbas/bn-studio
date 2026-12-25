import {ValueEditor} from "./EditorUX";
import React, { useLayoutEffect, useRef, useState } from "react";
import { bounds, cropSpace } from "./geometry";

const limit = (v, min, max) => Math.min(max, Math.max(min, v));
const angleOf = (v) => Math.round(limit(v, -45, 45) * 10) / 10;
export function CropStage({ canvas, photo, a, change, locked, orientInStage }) {
  const [typing,type]=useState(false);
  const root = useRef<HTMLDivElement>(null),
    fingers = useRef(new Map<number, number[]>()),
    start = useRef<any>(null);
  const [[width, stageHeight], resize] = useState([0, 0]);
  // The mobile orientation controls float over the lower edge of the stage.
  const inset = matchMedia("(max-width:760px)").matches ? 42 : 0;
  const height = stageHeight - inset;
  useLayoutEffect(() => {
    const el = root.current!;
    const obs = new ResizeObserver(() =>
      resize([el.clientWidth, el.clientHeight]),
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const { W, H, w, h, left, top } = bounds(a, photo);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });

  const fit = Math.max(0.001, Math.min((width - 40) / W, (height - 106) / H));
  const scale = fit * view.zoom;
  const cx = width / 2,
    cy = height / 2 - 12;
  const angle = a.angle || 0;
  const x = left + (w - W) / 2,
    y = top + (h - H) / 2;
  // Reconstruct the view from saved source coordinates once the stage has dimensions.
  const fitted = useRef<any>(null);
  useLayoutEffect(() => {
    if (
      !width ||
      !height ||
      (fitted.current?.photo === photo &&
        fitted.current.rotation === a.rotation)
    )
      return;
    fitted.current = { photo, rotation: a.rotation };
    setView({ zoom: selectionZoom(w, h), x, y });
  }, [width, height, photo, a.rotation]);
  // A preset, slider or undo can put a previously zoomed selection off screen.
  // Frame drags are constrained below so they never have to move the image.
  useLayoutEffect(() => {
    if (!width || !height || start.current || view.zoom === 1) return;
    const zoom = Math.min(
      view.zoom,
      (width - 32) / w / fit,
      (height - 98) / h / fit,
    );
    const visibleX = (width - 28) / (2 * fit * zoom) - w / 2;
    const visibleY = (height - 94) / (2 * fit * zoom) - h / 2;
    const vx = limit(view.x, x - visibleX, x + visibleX);
    const vy = limit(view.y, y - visibleY, y + visibleY);
    if (a.crop >= 100 && !a.ratio && !angle) setView({ zoom: 1, x: 0, y: 0 });
    else if (zoom !== view.zoom || vx !== view.x || vy !== view.y)
      setView({ zoom, x: vx, y: vy });
  }, [width, height, w, h, x, y, fit, view, a.crop]);
  const originalLabel = [
    [1, 1],
    [2, 3],
    [3, 4],
    [4, 5],
    [9, 16],
    [10, 16],
    [5, 7],
  ]
    .map(([u, v]) => (W > H ? [v, u] : [u, v]))
    .find(([u, v]) => Math.abs(W / H - u / v) < 0.002);
  const frame = {
    left: cx + (x - view.x - w / 2) * scale,
    top: cy + (y - view.y - h / 2) * scale,
    width: w * scale,
    height: h * scale,
  };
  const turn = orientInStage ? a.rotation : 0;
  const flip = orientInStage && a.mirror ? -1 : 1;
  const lastPose = useRef<any>(null);
  const motion = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = canvas.current;
    el.style.width = (orientInStage ? photo.width : W) + "px";
    el.style.height = (orientInStage ? photo.height : H) + "px";
    const base = `translate(${-view.x * scale}px,${-view.y * scale - 12 - inset / 2}px) rotate(${angle}deg) scale(${scale})`;
    const pose = (prefix, sign, degrees) => prefix + ' scaleX(' + sign + ') rotate(' + degrees + 'deg)';
    el.style.transform = pose(base, flip, turn);
    const prev = lastPose.current;
    lastPose.current = {base, turn, flip, photo, orientInStage};
    if (prev?.photo === photo && prev.orientInStage && orientInStage &&
        (prev.turn !== turn || prev.flip !== flip) && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animations.current.forEach(anim => anim.cancel());
      motion.current?.cancel();
      const delta = (turn - prev.turn + 540) % 360 - 180;
      motion.current = el.animate([
        {transform: pose(prev.base, prev.flip, turn - delta)},
        {transform: pose(base, flip, turn)}
      ], {duration: 125, easing: "ease-out"});
    }
    return () => {
      el.style.width = "";
      el.style.height = "";
      el.style.transform = "";
    };
  }, [W, H, scale, angle, view, turn, flip, photo, orientInStage, inset]);
  const preview = useRef<any>(null);
  const animations = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const prev = preview.current;
    if (!prev) return;
    preview.current = null;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: 260, easing: "cubic-bezier(.22,.75,.22,1)" };
    const el = canvas.current;
    const box = root.current!.querySelector(".cropFrame")!;
    animations.current = [
      el.animate(
        [{ transform: prev.transform }, { transform: el.style.transform }],
        timing,
      ),
      box.animate(
        [
          prev.frame,
          Object.fromEntries(
            Object.entries(frame).map(([key, n]) => [key, n + "px"]),
          ),
        ],
        timing,
      ),
    ];
  }, [view]);
  useLayoutEffect(
    () => () => {
      motion.current?.cancel();
      animations.current.forEach((anim) => anim.cancel());
    },
    [],
  );
  const pts = fingers.current;
  function measure() {
    const [[x, y], [u, v] = [x, y]] = Array.from(pts.values());
    return {
      x: (x + u) / 2,
      y: (y + v) / 2,
      d: Math.max(1, Math.hypot(x - u, y - v)),
    };
  }
  function down(e) {
    if (e.button !== 0) return;
    animations.current.forEach((anim) => anim.cancel());
    motion.current?.cancel();
    e.currentTarget.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    start.current = {
      ...measure(),
      edge: pts.size === 1 ? e.target.dataset.edge : "",
      a,
      w,
      h,
      scale,
      centerX: x,
      centerY: y,
      angle,
      view,
    };
  }
  function zoomTo(g, multiplier, angle, dx, dy, group) {
    const crop = limit(
      g.a.crop / multiplier,
      10,
      Math.min(100, g.view.zoom * g.a.crop),
    );
    const next = { ...g.a, crop, angle };
    const space = cropSpace(next, photo);
    const { w, h } = bounds(next, photo);
    const zoom = limit((g.view.zoom * g.a.crop) / crop, 1, 10);
    const place = space.place(
      w,
      h,
      g.centerX - (dx * g.view.zoom) / zoom,
      g.centerY - (dy * g.view.zoom) / zoom,
    );
    const result = bounds({ ...next, ...place }, photo);
    setView({
      zoom,
      x:
        result.left +
        (w - W) / 2 -
        ((g.centerX - g.view.x) * g.view.zoom) / zoom,
      y:
        result.top +
        (h - H) / 2 -
        ((g.centerY - g.view.y) * g.view.zoom) / zoom,
    });
    change({ ...place, crop, angle }, group);
  }
  function move(e) {
    if (!pts.has(e.pointerId) || !start.current) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const g = start.current,
      p = measure();
    const dx = (p.x - g.x) / g.scale,
      dy = (p.y - g.y) / g.scale;
    if (pts.size === 2) {
      zoomTo(g, p.d / g.d, g.angle, dx, dy, true);
      return;
    }
    const space = cropSpace(g.a, photo);
    const visible = (px, py, w, h) =>
      (Math.abs(px - g.view.x) + w / 2) * g.scale <= width / 2 - 12 &&
      (Math.abs(py - g.view.y) + h / 2) * g.scale <= height / 2 - 45;
    if (!g.edge) {
      // Translate the image under the fixed frame, including at 1x.
      zoomTo(g, 1, g.angle, dx, dy, true);
      return;
    }
    const ex = g.edge.includes("w") ? -1 : +g.edge.includes("e");
    const ey = g.edge.includes("n") ? -1 : +g.edge.includes("s");
    let dw = dx * ex,
      dh = dy * ey;
    if (locked) {
      const factor =
        (dw * g.w + dh * g.h) / (ex * ex * g.w * g.w + ey * ey * g.h * g.h);
      dw = g.w * factor;
      dh = g.h * factor;
    }
    // Keep the opposite edge anchored. Stop along the drag path at the
    // first source edge, rather than sliding the image under the handle.
    let low = 0,
      high = 1;
    for (let i = 0; i < 22; i++) {
      const t = (low + high) / 2,
        tw = g.w + t * dw,
        th = g.h + t * dh;
      const [u, v] = space.source(
        g.centerX + (ex * t * dw) / 2,
        g.centerY + (ey * t * dh) / 2,
      );
      const [mx, my] = space.margin(tw, th);
      if (
        visible(
          g.centerX + (ex * t * dw) / 2,
          g.centerY + (ey * t * dh) / 2,
          tw,
          th,
        ) &&
        tw >= 1 &&
        th >= 1 &&
        tw >= 0.1 * space.maxWidth(tw / th) &&
        (locked || (tw / th >= 0.1 && tw / th <= 10)) &&
        Math.abs(u) <= mx + 1e-6 &&
        Math.abs(v) <= my + 1e-6
      )
        low = t;
      else high = t;
    }
    if (low < 1e-5) return;
    const tw = g.w + low * dw,
      th = g.h + low * dh;
    const ratio = locked ? space.r : tw / th;
    const crop = limit(
      (100 * (locked ? Math.min(tw, th * ratio) : tw)) / space.maxWidth(ratio),
      10,
      100,
    );
    const next = bounds({ ...g.a, ratio, crop }, photo);
    const patch = {
      crop,
      ratio: locked ? g.a.ratio : ratio,
      cropLabel: locked ? g.a.cropLabel : "",
      cropSource: locked ? g.a.cropSource : "free",
      ...space.place(
        next.w,
        next.h,
        g.centerX + (ex * (next.w - g.w)) / 2,
        g.centerY + (ey * (next.h - g.h)) / 2,
      ),
    };
    g.resized = bounds({ ...g.a, ...patch }, photo);
    change(patch, true);
  }
  function selectionZoom(sw, sh) {
    return limit(Math.min((width - 40) / sw, (height - 106) / sh) / fit, 1, 10);
  }
  function fitSelection(b, g) {
    const centerX = b.left + (b.w - W) / 2,
      centerY = b.top + (b.h - H) / 2;
    const zoom = selectionZoom(b.w, b.h);
    preview.current = {
      transform: canvas.current.style.transform,
      frame: {
        left: cx + (centerX - g.view.x - b.w / 2) * g.scale + "px",
        top: cy + (centerY - g.view.y - b.h / 2) * g.scale + "px",
        width: b.w * g.scale + "px",
        height: b.h * g.scale + "px",
      },
    };
    setView({ zoom, x: centerX, y: centerY });
  }
  // A new aspect preset or a finished
  // resize fits the selection, without changing the saved source coordinates.
  const preset = useRef(a.ratio);
  useLayoutEffect(() => {
    if (preset.current === a.ratio) return;
    preset.current = a.ratio;
    if (start.current || !width || !height) return;
    if (a.ratio) fitSelection({ w, h, left, top }, { view, scale });
    else setView({ zoom: 1, x: 0, y: 0 });
  }, [a.ratio]);
  function release(e) {
    if (!pts.delete(e.pointerId)) return;
    const g = start.current;
    start.current = null;
    if (!g?.resized || pts.size || e.type !== "pointerup") return;
    fitSelection(g.resized, g);
  }
  function zoomBy(factor) {
    zoomTo({ a, view, centerX: x, centerY: y }, 1 / factor, angle, 0, 0, false);
  }
  const dial = useRef<any>(null);
  return (
    <div ref={root} className="cropSurface">
      <div
        className="stageOverlay cropLayer"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onWheel={(e) => zoomBy(Math.exp(e.deltaY * 0.001))}
      >
        <div className="cropFrame" style={frame}>
          {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((edge, i) => (
            <i
              data-edge={edge}
              key={edge}
              style={{
                left: [0, 50, 100, 100, 100, 50, 0, 0][i] + "%",
                top: [0, 0, 0, 50, 100, 100, 100, 50][i] + "%",
              }}
            />
          ))}
        </div>
      </div>
      <b className="ratioFlag">
        {!locked ? "อิสระ" : a.cropSource === "ig"
          ? "Instagram " + a.cropLabel
          : a.cropSource === "tiktok"
            ? "TikTok"
            : !a.ratio
              ? originalLabel
                ? "ต้นฉบับ (" + originalLabel.join(" × ") + ")"
                : "ต้นฉบับ"
              : a.cropLabel?.replace(":", " × ") || "ปรับเอง"}
      </b>
      <div
        className="cropDial"
        style={{ top: Math.min(height - 39, frame.top + frame.height + 3) }}
      >
        <div
          className="dialArc"
          onPointerDown={(e) => {
            if(typing || (e.target as Element).closest("output"))return;
            motion.current?.cancel();
            e.currentTarget.setPointerCapture(e.pointerId);
            dial.current = { x: e.clientX, angle };
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              change(
                {
                  freeAngle: true,
                  angle: angleOf(
                    dial.current.angle + (e.clientX - dial.current.x) / 4,
                  ),
                },
                true,
              );
          }}
          onDoubleClick={() => change({ angle: 0 })}
        >
          <svg viewBox="0 0 220 36">
            <g transform={`rotate(${-angle} 110 -180)`}>
              {Array.from({ length: 161 }, (_, i) => (
                <path
                  key={i}
                  transform={`rotate(${i - 80} 110 -180)`}
                  d={i % 5 ? "M110 29v1" : "M110 26v7"}
                  stroke="white"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              ))}
            </g>
          </svg>
          <input
            type="range"
            aria-label="ปรับมุม"
            min="-45"
            max="45"
            step=".1"
            value={angle}
            onChange={(e) =>
              change({ freeAngle: true, angle: +e.target.value }, true)
            }
          />
          <output role="button" data-number="" tabIndex={0} aria-label="พิมพ์ค่ามุม" onClick={()=>type(true)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" ")type(true)}}>{Number(angle.toFixed(1))}°</output>
          {typing&&<ValueEditor label="ปรับมุม" value={angle} min={-45} max={45} step={.1} set={v=>change({freeAngle:true,angle:v})} reset={()=>change({angle:0})} end={()=>{}} close={()=>type(false)}/>}
        </div>
      </div>
    </div>
  );
}
