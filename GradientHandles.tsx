import React, { useRef, useLayoutEffect, useState } from "react";
import { bounds } from "./geometry";
import { maskCanvas } from "./engine";
export function GradientHandles({
  setMoving,
  canvas,
  photo,
  a,
  m,
  update,
  zoom,
  offset,
}) {
  const [box, set] = useState<any>(null),
    drag = useRef<any>(null);
  useLayoutEffect(() => {
    const el = canvas.current;
    function size() {
      const b = el.getBoundingClientRect(),
        p = el.parentElement.getBoundingClientRect();
      set({
        left: b.left - p.left,
        top: b.top - p.top,
        width: b.width,
        height: b.height,
      });
    }
    const observer = new ResizeObserver(size);
    observer.observe(el);
    observer.observe(el.parentElement);
    size();
    // The parent finalizes the zoom offset in its own layout effect.
    const frame = requestAnimationFrame(size);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [zoom, offset]);
  const [draft, setDraft] = useState(null);
  const preview = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => () => setMoving(null), [setMoving]);
  useLayoutEffect(() => {
    if (!draft || !preview.current) return;
    // Paint only the moving selection at screen resolution.
    const scale = Math.min(1, 800 / Math.max(photo.width, photo.height));
    const img = {
      width: Math.round(photo.width * scale),
      height: Math.round(photo.height * scale),
    };
    const { w, h } = bounds(a, img);
    const el = preview.current;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(maskCanvas({ ...m, strokes: draft }, w, h, a, img), 0, 0);
    ctx.globalCompositeOperation = m.invert ? "source-out" : "source-in";
    ctx.fillStyle = "#ff0a52";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }, [draft, a, m, photo]);
  function finish(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (g.strokes) {
      setMoving(null);
      setDraft(null);
      update(g.strokes);
    }
  }
  if (!box || !box.width) return null;
  const current = bounds(a, photo);
  return (
    <>
      {draft && (
        <div
          style={{
            position: "absolute",
            ...box,
            pointerEvents: "none",
            opacity: (0.54 * (m.opacity ?? 100)) / 100,
          }}
        >
          <canvas ref={preview} style={{ width: "100%", height: "100%" }} />
        </div>
      )}
      <svg
        className="gradientHandles"
        style={{
          position: "absolute",
          ...box,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      >
        {(draft ?? m.strokes).map((s, index) => {
          if (s.kind === "brush" || s.points.length < 2) return null;
          const base = s.frame ? bounds(s.frame, photo) : current;
          const matrix = new DOMMatrix()
            .scale(box.width / current.w, box.height / current.h)
            .multiply(current.matrix)
            .multiply(base.matrix.inverse())
            .scale(base.w, base.h);
          const point = ([x, y]) => matrix.transformPoint({ x, y });
          const start = point(s.points[0]),
            end = point(s.points[1]),
            radial = s.kind === "radial";
          const x = radial ? start.x : (start.x + end.x) / 2,
            y = radial ? start.y : (start.y + end.y) / 2;
          const rx = radial
            ? Math.abs(s.points[1][0] - s.points[0][0]) *
              Math.hypot(matrix.a, matrix.b)
            : Math.hypot(box.width, box.height);
          const ry = radial
            ? Math.abs(s.points[1][1] - s.points[0][1]) *
              Math.hypot(matrix.c, matrix.d)
            : Math.hypot(end.x - start.x, end.y - start.y) / 2;
          const angle = radial
            ? Math.atan2(matrix.b, matrix.a) +
              (s.rotation || 0) *
                Math.sign(matrix.a * matrix.d - matrix.b * matrix.c)
            : Math.atan2(end.y - start.y, end.x - start.x) - Math.PI / 2;
          function handle(cx, cy, key, region: React.ReactNode = null) {
            return (
              <g
                style={{
                  pointerEvents: "all",
                  touchAction: "none",
                  cursor: "move",
                }}
                onPointerDown={(e) => {
                  if (drag.current) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    id: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    points: s.points,
                    angle,
                    rx,
                    ry,
                    rotation: s.rotation || 0,
                  };
                }}
                onPointerMove={(e) => {
                  const g = drag.current;
                  if (!g || g.id !== e.pointerId) return;
                  const dx = e.clientX - g.x,
                    dy = e.clientY - g.y;
                  const inv = matrix.inverse();
                  let points = g.points.map((p) => [...p]),
                    rotation = g.rotation;
                  if (key === "move")
                    points = points.map(([u, v]) => [
                      u + dx * inv.a + dy * inv.c,
                      v + dx * inv.b + dy * inv.d,
                    ]);
                  else if (!radial) {
                    const i = key === "top" ? 0 : 1;
                    points[i][0] += dx * inv.a + dy * inv.c;
                    points[i][1] += dx * inv.b + dy * inv.d;
                  } else if (key === "rotate") {
                    const b =
                      e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                    rotation =
                      (Math.atan2(
                        e.clientY - b.top - y,
                        e.clientX - b.left - x,
                      ) -
                        Math.PI / 2 -
                        Math.atan2(matrix.b, matrix.a)) *
                      Math.sign(matrix.a * matrix.d - matrix.b * matrix.c);
                  } else {
                    const u = dx * Math.cos(g.angle) + dy * Math.sin(g.angle),
                      v = dy * Math.cos(g.angle) - dx * Math.sin(g.angle);
                    if (key === "left" || key === "right")
                      points[1][0] =
                        points[0][0] +
                        Math.max(6, g.rx + (key === "left" ? -u : u)) /
                          Math.hypot(matrix.a, matrix.b);
                    else
                      points[1][1] =
                        points[0][1] +
                        Math.max(6, g.ry + (key === "top" ? -v : v)) /
                          Math.hypot(matrix.c, matrix.d);
                  }
                  if (!g.strokes) setMoving(m);
                  g.strokes = m.strokes.map((item, i) =>
                    i === index ? { ...item, points, rotation } : item,
                  );
                  setDraft(g.strokes);
                }}
                onPointerUp={finish}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
              >
                {region ?? (
                  <>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={16}
                      fill="transparent"
                      stroke="none"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={key === "move" ? 7 : 5}
                      fill={key === "move" ? "#4088ee" : "white"}
                      stroke="white"
                      strokeWidth={1.5}
                    />
                  </>
                )}
              </g>
            );
          }
          return (
            <g
              key={index}
              transform={`translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})`}
              fill="none"
              stroke="white"
              style={{
                filter: draft ? "none" : "drop-shadow(0 1px 1px #0008)",
              }}
            >
              {radial ? (
                <>
                  {handle(
                    0,
                    0,
                    "move",
                    <ellipse rx={rx} ry={ry} fill="transparent" />,
                  )}
                  <line y1={ry} y2={ry + 34} />
                  {handle(-rx, 0, "left")}
                  {handle(rx, 0, "right")}
                  {handle(0, ry + 34, "rotate")}
                </>
              ) : (
                [-ry, 0, ry].map((v, i) => (
                  <React.Fragment key={i}>
                    <line x1={-rx} x2={rx} y1={v} y2={v} />
                    {handle(
                      0,
                      v,
                      ["top", "move", "bottom"][i],
                      <line
                        x1={-rx}
                        x2={rx}
                        y1={v}
                        y2={v}
                        stroke="transparent"
                        strokeWidth={22}
                      />,
                    )}
                  </React.Fragment>
                ))
              )}
              {handle(0, -ry, "top")}
              {handle(0, ry, "bottom")}
              {handle(0, 0, "move")}
            </g>
          );
        })}
      </svg>
    </>
  );
}
