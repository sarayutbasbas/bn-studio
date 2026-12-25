import { MaskEditIcon } from "./MaskEditIcon";
import React, { useState, useLayoutEffect, useRef, memo } from "react";
import {
  Ban,
  SlidersVertical,
  Sun,
  Contrast,
  Palette,
  Thermometer,
  Blend,
  Droplets,
} from "lucide-react";
import { collections, variants, surface } from "./surfaces";
const Sample = memo(function Sample({ id }: { id: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    c.getContext("2d").drawImage(surface(id, c.width, c.height), 0, 0);
  }, [id]);
  return <canvas width="144" height="180" ref={ref} />;
});
export function SurfacePicker({ value, preview, edit }) {
  const [category, set] = useState(
    Math.max(0, Math.floor((value - 1) / variants)),
  );
  const categories = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = categories.current;
    const selected = el.querySelector<HTMLElement>("[aria-pressed=true]");
    if (selected)
      el.scrollLeft =
        selected.offsetLeft - el.clientWidth / 2 + selected.clientWidth / 2;
  }, []);
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = strip.current;
    const active = row.querySelector<HTMLElement>("[aria-pressed=true]");
    row.scrollLeft = active
      ? active.offsetLeft - row.clientWidth / 2 + active.clientWidth / 2
      : 0;
  }, [category]);
  return (
    <div className="surfaces">
      <div className="surfaceCategories" ref={categories}>
        {[0, 13, 1, 2, 14, 15, 10, 11, 12, 3, 4, 5, 6, 7, 8, 9]
          .map((i) => collections[i])
          .map((name) => {
            const i = collections.indexOf(name);
            return (
              <button
                key={name}
                aria-pressed={category === i}
                onClick={(e) => {
                  set(i);
                  e.currentTarget.scrollIntoView({
                    block: "nearest",
                    inline: "center",
                    behavior: "smooth",
                  });
                }}
              >
                {name}
              </button>
            );
          })}
      </div>
      <div className="surfaceRow">
        <button
          aria-label="ไม่ใช้พื้นผิว"
          aria-pressed={!value}
          onClick={() => preview(0)}
        >
          <Ban />
        </button>
        <div ref={strip} className="surfaceStrip">
          {Array.from({ length: variants }, (_, i) => {
            const id = category * variants + i + 1;
            return (
              <button
                key={id}
                aria-label={collections[category] + " " + (i + 1)}
                aria-pressed={value === id}
                onClick={() => (value === id ? edit() : preview(id))}
              >
                <Sample id={id} />
                {value === id && (
                  <span className="surfaceEditBadge">
                    <SlidersVertical />
                    แก้ไข
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const tools = [
  ["surfaceOpacity", "ความทึบ", Blend, 0, 100],
  ["surfaceLight", "ความสว่าง", Sun],
  ["surfaceSoft", "ความนุ่ม", Droplets, 0],
  ["surfaceContrast", "คอนทราสต์", Contrast],
  ["surfaceHue", "สี", Palette, 0, 360, "#f55,#ff5,#5f5,#5ff,#55f,#f5f,#f55"],
  ["surfaceTemp", "อุณหภูมิ", Thermometer, -100, 100, "#75acff,#ffbe65"],
  ["surfaceTint", "ทินต์", Palette, -100, 100, "#85db87,#e18ad8"],
  ["surfaceSat", "ความอิ่มสี", Droplets],
  ["mask", "ลบ/มาสก์", MaskEditIcon],
] as const;
export function SurfaceTools({ active, set }) {
  return (
    <div className="tabs surfaceTools">
      {tools.map(([key, name, Icon]) => {
        const selected = active === key;
        return (
          <button
            key={key}
            aria-label={name} className={selected ? "selected" : ""}
            aria-pressed={selected}
            onClick={(e) => {
              set(key);
              e.currentTarget.scrollIntoView({
                inline: "nearest",
                block: "nearest",
              });
            }}
          >
            <Icon />
            {key === "mask" ? "แก้ไข" : name}
          </button>
        );
      })}
    </div>
  );
}
export function SurfaceEditor({
  active,
  values,
  patch,
  slider,
  brush,
  setBrush,
}) {
  const [key, label, , min, max, gradient] = tools.find(
    (t) => t[0] === active,
  )!;
  return (
    <div className="surfaceEditor">
      {active === "mask" ? (
        <>
          {slider(["radius", "ขนาดแปรง", 1], brush, (p) =>
            setBrush({ ...brush, ...p }),
          )}
        </>
      ) : (
        <>
          <div className="surfaceHint">ลากเพื่อย้าย · ใช้สองนิ้วย่อ ขยาย หรือหมุน</div>
          {slider([key, label, min, max, 1, gradient], values, patch)}
        </>
      )}
    </div>
  );
}
