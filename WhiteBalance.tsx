import React, { useLayoutEffect, useState, useRef } from "react";
import { Check } from "lucide-react";

export function WhiteBalance({ canvas, a, preview, apply }) {
  const [box, resize] = useState<any>(null),
    [point, move] = useState([0.5, 0.5]);
  const source = useRef<CanvasRenderingContext2D | null>(null);
  useLayoutEffect(() => {
    const el = canvas.current;
    const image = document.createElement("canvas");
    image.width = el.width;
    image.height = el.height;
    source.current = image.getContext("2d", { willReadFrequently: true });
    source.current!.drawImage(el, 0, 0);
    function layout() {
      const rect = el.getBoundingClientRect(),
        parent = el.parentElement.getBoundingClientRect();
      resize({
        width: rect.width,
        height: rect.height,
        left: rect.left - parent.left,
        top: rect.top - parent.top,
      });
    }
    layout();
    const obs = new ResizeObserver(layout);
    obs.observe(el);
    obs.observe(el.parentElement);
    return () => obs.disconnect();
  }, [canvas]);
  function sample(x, y) {
    const c = source.current!,
      w = c.canvas.width,
      h = c.canvas.height;
    const pixels = c.getImageData(
      Math.max(0, Math.min(w - 5, Math.round(x * w) - 2)),
      Math.max(0, Math.min(h - 5, Math.round(y * h) - 2)),
      Math.min(w, 5),
      Math.min(h, 5),
    ).data;
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      r += pixels[i];
      g += pixels[i + 1];
      b += pixels[i + 2];
    }
    const value = (base, d) =>
      Math.round(
        Math.max(-100, Math.min(100, (base || 0) + (4 * d) / pixels.length)),
      );
    return { temp: value(a.temp, b - r), tint: value(a.tint, g - (r + b) / 2) };
  }
  function pick(e) {
    if (!e.isPrimary || e.target.closest("button")) return;
    const el = e.currentTarget;
    if (e.type === "pointerdown") el.setPointerCapture(e.pointerId);
    if (!el.hasPointerCapture(e.pointerId)) return;
    const rect = el.getBoundingClientRect();
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const x = clamp((e.clientX - rect.left) / rect.width),
      y = clamp((e.clientY - rect.top) / rect.height);
    move([x, y]);
    preview(sample(x, y));
  }
  if (!box) return null;
  const x = point[0] * box.width,
    y = point[1] * box.height;
  return (
    <div
      className="sampleArea"
      style={box}
      onPointerDown={pick}
      onPointerMove={pick}
    >
      <div className="sampleLens" style={{ left: x, top: y }}>
        <i />
      </div>
      <button
        aria-label="ยืนยันสมดุลแสงสีขาว"
        style={{
          left: x + (x > box.width - 80 ? -51 : 51),
          top: y + (y < 80 ? 51 : -51),
        }}
        onClick={() => apply(sample(...(point as [number, number])))}
      >
        <Check />
      </button>
    </div>
  );
}
