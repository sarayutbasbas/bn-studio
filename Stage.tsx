import { CropStage } from "./CropStage";
import React, { useRef, useState, useLayoutEffect } from "react";
import { bounds, drawBase } from "./geometry";
import { ChevronsLeftRight } from "lucide-react";
export function Stage({
  canvas,
  photo,
  originalPhoto,

  a,
  compare,
  verticalCompare = false,
  cropping,
  orientInStage,
  brush,
  source,
  change,
  locked,
  zoom,
  offset,
}) {
  const [box, set] = useState<any>(null),
    [percent, P] = useState(50),
    original = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!compare) P(50);
    if (cropping) return;
    const c = canvas.current;
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      // ResizeObserver does not fire for the editor's animated transforms.
      if (
        c.getAnimations().some((animation) => animation.playState === "running")
      )
        frame = requestAnimationFrame(update);
      const b = c.getBoundingClientRect(),
        parent = c.parentElement.getBoundingClientRect();
      const start = Math.max(0, parent.left - b.left),
        end = Math.min(b.width, parent.right - b.left);
      const top = Math.max(0, parent.top - b.top),
        bottom = Math.min(b.height, parent.bottom - b.top);
      set({
        start,
        end,
        visibleBottom: bottom,
        visibleTop: top,
        visibleMiddle: (top + bottom) / 2,
        left: b.left - parent.left,
        top: b.top - parent.top,
        width: b.width,
        height: b.height,
      });
    }
    const ob = new ResizeObserver(update);
    ob.observe(c);
    ob.observe(c.parentElement);
    update();
    if (!frame) frame = requestAnimationFrame(update);
    return () => {
      ob.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [canvas, offset, zoom, photo, cropping, compare]);
  const geom = JSON.stringify([
    a.rotation,
    a.crop,
    a.ratio,
    a.x,
    a.y,
    a.expand,
    a.fill,
    a.angle,
    a.freeAngle,
    a.mirror,
  ]);
  useLayoutEffect(() => {
    if (!compare || !photo || !original.current) return;
    const c = original.current,
      { w, h } = bounds(a, photo);
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    if (a.originalPlacement && originalPhoto) {
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, w, h);
      ctx.setTransform(
        bounds(a, photo)
          .matrix.scale(photo.width, photo.height)
          .multiply(new DOMMatrix(a.originalPlacement)),
      );
      ctx.drawImage(originalPhoto, 0, 0, 1, 1);
    } else drawBase(ctx, photo, a);
  }, [photo, originalPhoto, a.originalPlacement, compare, geom, !!box]);
  if (cropping && photo)
    return (
      <CropStage {...{ canvas, photo, a, change, locked, orientInStage }} />
    );
  if (!photo || !box) return null;
  const { start, end, visibleBottom, visibleTop, visibleMiddle, ...position } =
    box;
  // Keep badges inside the visible image and below the viewport toolbar.
  const labelTop = `max(${visibleTop + 10}px, calc(var(--preview-label-top, 0px) + ${zoom > 1 ? 52 : 0}px - ${position.top}px))`;
  const splitX = start + ((end - start) * percent) / 100;
  const splitY = visibleTop + ((visibleBottom - visibleTop) * percent) / 100;
  const drag = (e) => {
    if (!compare) return;
    if (e.type === "pointerdown")
      e.currentTarget.setPointerCapture(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      const b = e.currentTarget.getBoundingClientRect();
      P(
        Math.max(
          0,
          Math.min(
            100,
            verticalCompare
              ? ((e.clientY - b.top - visibleTop) * 100) /
                  Math.max(1, visibleBottom - visibleTop)
              : ((e.clientX - b.left - start) * 100) / Math.max(1, end - start),
          ),
        ),
      );
    }
  };
  const ring = (p, cls) =>
    p && (
      <i
        className={cls}
        style={{
          left: p[0] * 100 + "%",
          top: p[1] * 100 + "%",
          width: (brush.radius * Math.min(box.width, box.height)) / 100,
        }}
      />
    );
  return (
    <div
      className={"stageOverlay " + (compare ? "split" : "cursorLayer")}
      data-horizontal={verticalCompare || undefined}
      style={position}
      onPointerDown={drag}
      onPointerMove={drag}
    >
      {compare ? (
        <>
          <canvas
            ref={original}
            style={{
              clipPath: verticalCompare
                ? "inset(0 0 " + (box.height - splitY) + "px 0)"
                : "inset(0 " + (box.width - splitX) + "px 0 0)",
            }}
          />
          <span style={{ left: start + 10, top: labelTop }}>ก่อน</span>
          <span
            style={{
              right: box.width - end + 10,
              top: verticalCompare ? visibleBottom - 38 : labelTop,
            }}
          >
            หลัง
          </span>
          <div
            className="divider"
            style={verticalCompare ? { top: splitY } : { left: splitX }}
          >
            <ChevronsLeftRight
              style={
                verticalCompare
                  ? { left: (start + end) / 2 }
                  : { top: visibleMiddle }
              }
            />
          </div>
        </>
      ) : (
        <>
          {brush.spot && (
            <SpotOutline spot={brush.spot} box={box} a={a} photo={photo} />
          )}
          {ring(brush.cursor, "brushRing")}
          {ring(source, "brushRing sampleRing")}
        </>
      )}
    </div>
  );
}
function SpotOutline({ spot, box, a, photo }) {
  const frame = bounds(spot.frame || a, photo),
    current = bounds(a, photo);
  const transform = current.matrix.multiply(frame.matrix.inverse());
  const path = spot.path || [spot.to];
  const d =
    path
      .map(([x, y], i) => {
        const point = transform.transformPoint({
          x: x * frame.w,
          y: y * frame.h,
        });
        return (
          (i ? "L" : "M") +
          (point.x * box.width) / current.w +
          " " +
          (point.y * box.height) / current.h
        );
      })
      .join(" ") + "l.01 0";
  const diameter =
    (spot.radius *
      Math.min(frame.w, frame.h) *
      Math.hypot(transform.a, transform.b) *
      box.width) /
    current.w /
    100;
  const source = spot.mode !== "remove" && spot.from;
  const outlines = source ? [0, 1] : [0];
  return (
    <svg
      width={box.width}
      height={box.height}
      style={{ overflow: "visible", filter: "drop-shadow(0 1px 2px #0009)" }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {outlines.map((i) => {
        const shift = i
          ? transform.transformPoint({
              x: (source[0] - path[0][0]) * frame.w,
              y: (source[1] - path[0][1]) * frame.h,
              w: 0,
            })
          : null;
        const id = "rt-edge-" + i;
        const thickness = i ? 1 : 2;
        return (
          <g
            key={i}
            transform={
              shift
                ? "translate(" +
                  (shift.x * box.width) / current.w +
                  " " +
                  (shift.y * box.height) / current.h +
                  ")"
                : undefined
            }
          >
            <mask
              id={id}
              maskUnits="userSpaceOnUse"
              x={-box.width}
              y={-box.height}
              width={box.width * 3}
              height={box.height * 3}
            >
              <path d={d} stroke="white" strokeWidth={diameter + thickness} />
              <path
                d={d}
                stroke="black"
                strokeWidth={Math.max(0.1, diameter - thickness)}
              />
            </mask>
            <rect
              x={-box.width}
              y={-box.height}
              width={box.width * 3}
              height={box.height * 3}
              fill="white"
              mask={"url(#" + id + ")"}
            />
          </g>
        );
      })}
    </svg>
  );
}
