import React, { useRef, useState, useLayoutEffect } from "react";
import { drawGlass, glassPixels } from "./BrushGlass";
import { matchGrade, regionMean, swatch, type MatchPair } from "./colorMatch";

export function MatchPicker({
  images,
  region,
  close,
}: {
  images: HTMLCanvasElement[];
  region: boolean;
  close: (pair?: MatchPair) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    surface = useRef<HTMLCanvasElement>(null),
    glass = useRef<HTMLCanvasElement>(null);
  const [target, pick] = useState<MatchPair["target"]>();
  const reference = useRef<HTMLCanvasElement>(null);
  const image = images[target ? 1 : 0];
  const start = useRef<number[]>(null);
  useLayoutEffect(() => {
    dialog.current.showModal();
    return () => dialog.current?.close();
  }, []);
  useLayoutEffect(() => {
    surface.current.getContext("2d").drawImage(image, 0, 0);
  }, [image]);
  function position(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.min(
        image.width - 1,
        Math.max(0, Math.floor(((e.clientX - r.left) * image.width) / r.width)),
      ),
      Math.min(
        image.height - 1,
        Math.max(
          0,
          Math.floor(((e.clientY - r.top) * image.height) / r.height),
        ),
      ),
    ];
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!start.current) return;
    const [x, y] = position(e),
      [a, b] = start.current;
    const c = surface.current.getContext("2d");
    c.drawImage(image, 0, 0);
    if (region) {
      c.strokeStyle = "#fff";
      c.lineWidth = 2;
      c.shadowColor = "#000";
      c.shadowBlur = 3;
      c.strokeRect(a, b, x - a, y - b);
      c.shadowBlur = 0;
    } else {
      glass.current.hidden = false;
      drawGlass(
        glass.current,
        [image],
        (x + 0.5) / image.width,
        (y + 0.5) / image.height,
        image.width,
        image.height,
        2.5,
      );
    }
  }
  function end(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!start.current) return;
    const [x, y] = position(e),
      [a, b] = start.current;
    start.current = null;
    glass.current.hidden = true;
    const patch = document.createElement("canvas");
    const left = region ? Math.min(x, a) : Math.max(0, x - 2),
      top = region ? Math.min(y, b) : Math.max(0, y - 2);
    patch.width = region
      ? Math.abs(x - a) + 1
      : Math.min(5, image.width - left);
    patch.height = region
      ? Math.abs(y - b) + 1
      : Math.min(5, image.height - top);
    if (region && Math.min(patch.width, patch.height) < 3) return;
    patch.getContext("2d").drawImage(image, -left, -top);
    const value = regionMean(patch);
    if (!target) {
      reference.current = patch;
      pick(value);
    } else
      close({
        source: value,
        target,
        weight: 100,
        region,
        regionFit: region ? matchGrade(patch, reference.current) : undefined,
      });
  }
  return (
    <dialog
      className="matchPicker"
      ref={dialog}
      onCancel={() => close()}
      aria-label="เลือกคู่สี"
    >
      <header>
        {target && <i style={{ background: swatch(target) }} />}
        {region ? "ลากเลือกพื้นที่" : "จิ้มสี"} · {target ? "ต้นฉบับ" : "REF"}{" "}
        <button onClick={() => close()}>ยกเลิก</button>
      </header>
      <canvas
        aria-label={target ? "ต้นฉบับ" : "REF"}
        width={image.width}
        height={image.height}
        ref={surface}
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = position(e);
          move(e);
        }}
        onPointerMove={(e) => e.isPrimary && move(e)}
        onPointerUp={(e) => e.isPrimary && end(e)}
        onPointerCancel={() => {
          start.current = null;
          glass.current.hidden = true;
        }}
      />
      <canvas hidden ref={glass} width={glassPixels} height={glassPixels} />
    </dialog>
  );
}
