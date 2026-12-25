import React, { useRef, useState, useLayoutEffect } from "react";
import { X, Redo2 } from "lucide-react";
import { MaskBrushHeader, MaskBrushControls } from "./MaskBrushControls";
import { usePhotoGestures } from "./PhotoGestures";
import { drawGlass, glassPixels, maskRadius } from "./BrushGlass";

type Point = [number, number];
export type Stroke = { restore: boolean; size: number; points: Point[] };
function trace(ctx: CanvasRenderingContext2D, s: Stroke, start = 0) {
  const { width: w, height: h } = ctx.canvas;
  ctx.globalCompositeOperation = s.restore ? "source-over" : "destination-out";
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = (s.size * Math.min(w, h)) / 100;
  ctx.beginPath();
  const [x, y] = s.points[start];
  ctx.moveTo(x * w, y * h);
  if (start === s.points.length - 1) ctx.lineTo(x * w + 0.001, y * h);
  for (let i = start + 1; i < s.points.length; i++)
    ctx.lineTo(s.points[i][0] * w, s.points[i][1] * h);
  ctx.stroke();
}
function render(
  canvas: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  img: HTMLImageElement,
) {
  const c = canvas.getContext("2d")!;
  c.globalCompositeOperation = "copy";
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(mask, 0, 0);
  c.globalCompositeOperation = "source-over";
}
function rebuild(
  canvas: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  img: HTMLImageElement,
  strokes: Stroke[],
  limit: number,
) {
  const ratio = Math.min(1, limit / Math.max(img.width, img.height));
  canvas.width = mask.width = Math.max(1, Math.round(img.width * ratio));
  canvas.height = mask.height = Math.max(1, Math.round(img.height * ratio));
  const c = mask.getContext("2d")!;
  c.fillRect(0, 0, mask.width, mask.height);
  strokes.forEach((s) => trace(c, s));
  render(canvas, mask, img);
}
const cache = new WeakMap<Stroke[], HTMLCanvasElement>();
export function masked(img: HTMLImageElement, strokes?: Stroke[]) {
  if (!strokes?.length) return img;
  const prior = cache.get(strokes);
  if (prior) return prior;
  const result = document.createElement("canvas");
  rebuild(result, document.createElement("canvas"), img, strokes, 4096);
  cache.set(strokes, result);
  return result;
}
export function CutoutMask({
  image,
  initial,
  done,
}: {
  image: HTMLImageElement;
  initial: Stroke[];
  done: (value?: Stroke[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    view = useRef<HTMLCanvasElement>(null),
    mask = useRef<HTMLCanvasElement>(null);
  const [history, set] = useState(initial),
    [index, seek] = useState(initial.length),
    [size, resize] = useState(8),
    [restore, mode] = useState(false);
  const glass = useRef<HTMLCanvasElement>(null);
  const [overlay, toggle] = useState(true),
    [folded, fold] = useState(false);
  const [{ zoom, offset }, setView] = useState({ zoom: 1, offset: [0, 0] });
  const gestures = usePhotoGestures({
    zoom,
    offset,
    commit: (zoom, offset) => setView({ zoom, offset }),
    enabled: true,
    brushMode: true,
    maskMode: true,
    before: () => {},
    step: null,
    adjacent: null,
    onVertical: null,
  });
  function tint() {
    if (!overlay) return;
    const c = view.current!.getContext("2d")!;
    c.save();
    c.globalCompositeOperation = "source-atop";
    c.fillStyle = "#ff25645e";
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.restore();
  }
  function resetPreview() {
    rebuild(view.current!, mask.current!, image, history.slice(0, index), 1400);
    tint();
  }
  const stroke = useRef<Stroke | null>(null);
  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);
  useLayoutEffect(() => {
    resetPreview();
  }, [history, index, overlay]);
  function draw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.type === "pointermove") gestures.move(e);
    const s = stroke.current;
    if (!s || !e.isPrimary) return;
    const b = e.currentTarget.getBoundingClientRect();
    s.points.push([
      (e.clientX - b.left) / b.width,
      (e.clientY - b.top) / b.height,
    ]);
    trace(mask.current!.getContext("2d")!, s, Math.max(0, s.points.length - 2));
    render(view.current!, mask.current!, image);
    tint();
    const [u, v] = s.points[s.points.length - 1];
    glass.current!.hidden = false;
    drawGlass(
      glass.current!,
      [view.current!],
      u,
      v,
      b.width,
      b.height,
      maskRadius(size, b.width, b.height),
    );
  }
  function end(e: React.PointerEvent) {
    gestures.up(e);
    glass.current!.hidden = true;
    const s = stroke.current;
    if (!s || !e.isPrimary) return;
    stroke.current = null;
    if (e.type !== "pointerup") {
      resetPreview();
      return;
    }
    set([...history.slice(0, index), s]);
    seek(index + 1);
  }
  return (
    <dialog
      ref={dialog}
      className="cutMask"
      aria-label="แก้ไขมาสก์"
      onCancel={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <div className="cutTop">
        <button aria-label="ยกเลิก" onClick={() => done()}>
          <X />
        </button>
        <button onClick={() => setView({ zoom: 1, offset: [0, 0] })}>
          {Math.round(zoom * 100)}%
        </button>
        <button
          disabled={index === history.length}
          aria-label="ทำซ้ำ"
          onClick={() => seek(index + 1)}
        >
          <Redo2 />
        </button>
      </div>
      <div className="cutView">
        <canvas hidden ref={mask} />
        <canvas
          ref={view}
          className="coClear"
          style={
            {
              "--cut-aspect": image.width / image.height,
              transform: `translate(${offset[0] * (zoom - 1) * 50}%,${offset[1] * (zoom - 1) * 50}%) scale(${zoom})`,
            } as React.CSSProperties
          }
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            gestures.down(e);
            if (gestures.multi()) {
              stroke.current = null;
              glass.current!.hidden = true;
              resetPreview();
              return;
            }
            if (!e.isPrimary) return;
            stroke.current = { points: [], restore, size };
            draw(e);
          }}
          onPointerMove={draw}
          onPointerUp={end}
          onLostPointerCapture={end}
          onPointerCancel={end}
        />
        <canvas
          className="cutGlass"
          ref={glass}
          width={glassPixels}
          height={glassPixels}
          hidden
        />
      </div>
      <MaskBrushHeader
        erase={!restore}
        setErase={(v) => mode(!v)}
        overlay={overlay}
        toggle={() => toggle(!overlay)}
        hasStrokes={index > 0}
        undo={() => seek(index - 1)}
        clear={() => seek(0)}
        done={() => done(history.slice(0, index))}
        folded={folded}
        onFold={() => fold(!folded)}
      />
      {!folded && (
        <MaskBrushControls mask={{ radius: size, setRadius: resize }} />
      )}
    </dialog>
  );
}
