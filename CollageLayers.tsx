import { ColorPalette } from "./LipPalette";
import { masked, CutoutMask, type Stroke } from "./CutoutMask";
import React, { useState, useRef, useEffect } from "react";
import {
  MoveDiagonal2,
  Pencil,
  X,
  AlignCenter,
  Sparkles,
  Paintbrush,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  CaseUpper,
  Copy,
  GripVertical,
  Trash2,
  Plus,
  Clipboard,
  ImagePlus,
  Type,
} from "lucide-react";
import "@fontsource/kanit/400.css";
import "@fontsource/mali/400.css";
import "@fontsource/sarabun/400.css";
import "@fontsource/prompt/400.css";
import "@fontsource/mitr/400.css";
import "@fontsource/itim/400.css";
import "@fontsource/charm/400.css";
import "@fontsource/chakra-petch/400.css";
import "@fontsource/pridi/400.css";
import "@fontsource/krub/400.css";
import "@fontsource/sriracha/400.css";
import "@fontsource/pattaya/400.css";
import "@fontsource/bai-jamjuree/400.css";
import "@fontsource/noto-serif-thai/400.css";
const fonts = [
  "Kanit",
  "Mali",
  "Sarabun",
  "Prompt",
  "Mitr",
  "Itim",
  "Charm",
  "Chakra Petch",
  "Pridi",
  "Krub",
  "Sriracha",
  "Pattaya",
  "Bai Jamjuree",
  "Noto Serif Thai",
];
type Item = {
  text: string;
  image?: HTMLImageElement;
  mask?: Stroke[];
  x: number;
  y: number;
  size: number;
  angle: number;
  opacity: number;
  font: string;
  color: string;
  bold: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  upper?: boolean;
  border?: string;
  back?: string;
  backOpacity?: number;
  shadow?: number;
  shadowColor?: string;
  glow?: number;
  glowColor?: string;
  leading?: number;
  spacing?: number;
  align: CanvasTextAlign;
  outline: number;
};
type Items = Record<number, Item>;
function font(t: Item, size: number) {
  return (
    (t.italic ? "italic " : "") +
    (t.bold ? "bold " : "") +
    size +
    'px "' +
    t.font +
    '", sans-serif'
  );
}
export function readyFonts(items: Items) {
  return Promise.all(
    Object.values(items)
      .filter((t) => !t.image)
      .map((t) => document.fonts.load(font(t, 32), t.text || "ไทย")),
  );
}
function layout(ctx: CanvasRenderingContext2D, t: Item) {
  const { width: w, height: h } = ctx.canvas;
  const size = (Math.min(w, h) * t.size) / 100;
  ctx.font = font(t, size);
  ctx.letterSpacing = (size * (t.spacing ?? 0)) / 100 + "px";
  const lines = (t.upper ? t.text.toUpperCase() : t.text).split("\n"),
    line = (size * (t.leading ?? 145)) / 100;
  const width = t.image
    ? size
    : Math.max(size, ...lines.map((s) => ctx.measureText(s).width));
  const height = t.image
    ? (size * t.image.height) / t.image.width
    : lines.length * line;
  return { size, width, height, lines, line, angle: (t.angle * Math.PI) / 180 };
}
export function drawItem(
  ctx: CanvasRenderingContext2D,
  t: Item,
  selected = false,
) {
  ctx.save();
  const { size, width, height, angle, lines, line } = layout(ctx, t);
  ctx.translate(t.x * ctx.canvas.width, t.y * ctx.canvas.height);
  ctx.rotate(angle);
  ctx.globalAlpha = t.opacity / 100;
  if (t.image)
    ctx.drawImage(
      masked(t.image, t.mask),
      -width / 2,
      -height / 2,
      width,
      height,
    );
  else {
    if (t.backOpacity) {
      ctx.save();
      ctx.globalAlpha *= t.backOpacity / 100;
      ctx.fillStyle = t.back ?? "#000000";
      ctx.beginPath();
      ctx.roundRect(
        -width / 2 - size * 0.18,
        -height / 2,
        width + size * 0.36,
        height,
        size * 0.12,
      );
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = t.color;
    ctx.textAlign = t.align;
    ctx.textBaseline = "middle";
    ctx.strokeStyle =
      t.border ?? (t.color.toLowerCase() === "#000000" ? "white" : "black");
    ctx.lineJoin = "round";
    ctx.lineWidth = (size * 1.45 * t.outline) / 100;
    const x =
      t.align === "center" ? 0 : t.align === "left" ? -width / 2 : width / 2;
    lines.forEach((s, i) => {
      const y = (i + 0.5) * line - height / 2;
      if (t.shadow || t.glow) {
        ctx.save();
        if (t.shadow) {
          ctx.shadowColor = t.shadowColor ?? "black";
          ctx.shadowOffsetX = ctx.shadowOffsetY = (size * t.shadow) / 400;
          ctx.shadowBlur = (size * t.shadow) / 300;
          ctx.fillText(s, x, y);
        }
        if (t.glow) {
          ctx.shadowColor = t.glowColor ?? "white";
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          ctx.shadowBlur = (size * t.glow) / 150;
          ctx.fillText(s, x, y);
        }
        ctx.restore();
      }
      const length = ctx.measureText(s).width;
      const left =
        x -
        (t.align === "center" ? length / 2 : t.align === "right" ? length : 0);
      if (t.underline)
        ctx.fillRect(left, y + size * 0.51, length, size * 0.055);
      if (t.strike) ctx.fillRect(left, y, length, size * 0.055);
      if (t.outline) ctx.strokeText(s, x, y);
      ctx.fillText(s, x, y);
    });
  }
  if (selected) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#719fff";
    ctx.lineWidth = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.005;
    ctx.strokeRect(-width / 2, -height / 2, width, height);
  }
  ctx.restore();
}
export function useLayers(
  setTab: (i: number) => void,
  unfocus: () => void,
  enabled: boolean,
  fail: (s: string) => void,
) {
  const [order, reorder] = useState<number[]>([]),
    [items, update] = useState<Items>({}),
    [id, select] = useState(0);
  const serial = useRef(0),
    file = useRef<HTMLInputElement>(null);
  const item = items[id];
  const blobs = useRef(new WeakMap<HTMLImageElement, Blob>());
  function serialize() {
    return Object.fromEntries(
      Object.entries(items).map(([key, t]) => [
        key,
        { ...t, image: t.image ? blobs.current.get(t.image) : undefined },
      ]),
    );
  }
  async function restore(
    order: number[],
    data: Record<string, Omit<Item, "image"> & { image?: Blob }>,
  ) {
    const next: Items = {};
    for (const [key, { image, ...t }] of Object.entries(data)) {
      if (!image) {
        next[+key] = t;
        continue;
      }
      const im = new Image();
      im.src = URL.createObjectURL(image);
      try {
        await im.decode();
      } finally {
        URL.revokeObjectURL(im.src);
      }
      blobs.current.set(im, image);
      next[+key] = { ...t, image: im };
    }
    serial.current = Math.min(0, ...order);
    reorder(order);
    update(next);
    select(0);
  }
  function reset(n: number) {
    reorder(Array.from({ length: n }, (_, i) => i));
    update({});
    select(0);
  }
  function add(text: string, image?: HTMLImageElement) {
    setTextTab(0);
    const k = --serial.current;
    update((old) => ({
      ...old,
      [k]: {
        text,
        image,
        x: 0.5,
        y: 0.5,
        size: image ? 40 : 7,
        angle: 0,
        opacity: 100,
        font: fonts[0],
        color: "#ffffff",
        bold: false,
        align: "center",
        outline: 0,
      },
    }));
    reorder((old) => [...old, k]);
    select(k);
    unfocus();
    setTab(3);
  }
  async function insert(blob: Blob) {
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      blobs.current.set(im, blob);
      add("", im);
    } catch {
      fail("เปิดรูปไม่ได้ ลองเลือกไฟล์ PNG");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function patch(change: Partial<Item>, k = id) {
    const next = { ...change };
    if (items[k]?.image) {
      if (next.size !== undefined) next.size = Math.round(next.size);
      if (next.angle !== undefined) next.angle = Math.round(next.angle);
    }
    update((old) => ({ ...old, [k]: { ...old[k], ...next } }));
  }
  async function paste() {
    try {
      for (const entry of await navigator.clipboard.read()) {
        const type = entry.types.find((t) => t.startsWith("image/"));
        if (type) return insert(await entry.getType(type));
        if (entry.types.includes("text/plain")) {
          const text = await (await entry.getType("text/plain")).text();
          if (text) return add(text);
        }
      }
    } catch {}
    fail("แตะค้างในช่องข้อความเพื่อวาง หรือเลือกรูปจากเครื่อง");
  }
  useEffect(() => {
    if (!enabled) return;
    function handle(e: ClipboardEvent) {
      const data = e.clipboardData;
      if (!data) return;
      const img = Array.from(data.files).find((f) =>
        f.type.startsWith("image/"),
      );
      if (img) {
        e.preventDefault();
        void insert(img);
      } else if (!(
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement
      )) {
        const s = data.getData("text/plain");
        if (s) {
          e.preventDefault();
          add(s);
        }
      }
    }
    document.addEventListener("paste", handle);
    return () => document.removeEventListener("paste", handle);
  }, [enabled]);
  function contains(
    canvas: HTMLCanvasElement,
    k: number,
    x: number,
    y: number,
  ) {
    const t = items[k],
      ctx = canvas.getContext("2d")!;
    const { width, height, angle } = layout(ctx, t),
      dx = (x - t.x) * canvas.width,
      dy = (y - t.y) * canvas.height;
    return (
      Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) <= width / 2 &&
      Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) <= height / 2
    );
  }
  function remove(k: number) {
    update((old) => {
      const next = { ...old };
      delete next[k];
      return next;
    });
    reorder((old) => old.filter((v) => v !== k));
    if (k === id) select(0);
  }
  function shift(k: number, d: number) {
    reorder((old) => {
      const a = [...old],
        i = a.indexOf(k);
      a.splice(i, 1);
      a.splice(i + d, 0, k);
      return a;
    });
  }
  const [maskOpen, showMask] = useState(false);
  const [textTab, setTextTab] = useState(0);
  function duplicate() {
    if (!item) return;
    const k = --serial.current;
    update((old) => ({
      ...old,
      [k]: { ...item, y: item.y > 0.9 ? item.y - 0.06 : item.y + 0.06 },
    }));
    reorder((old) => [...old, k]);
    select(k);
  }
  function focusText() {
    if (item && !item.image) return;
    const text = [...order].reverse().find((k) => items[k] && !items[k].image);
    if (text !== undefined) select(text);
  }
  function actions(onCanvas = false) {
    if (!item) return null;
    const Delete = onCanvas ? X : Trash2;
    return (
      <>
        <button
          aria-label={onCanvas ? "ทำสำเนาบนภาพ" : "ทำสำเนา"}
          onClick={duplicate}
        >
          <Copy />
        </button>
        <button
          aria-label={onCanvas ? "ลบข้อความบนภาพ" : "ลบเลเยอร์"}
          onClick={() => remove(id)}
        >
          <Delete />
        </button>
        {!onCanvas && item.image && (
          <button aria-label="แก้ไขมาสก์" onClick={() => showMask(true)}><Pencil /></button>
        )}
      </>
    );
  }
  const resize = useRef<{pointer: number; x: number; y: number; size: number; distance: number} | null>(null);
  function handles(canvas: HTMLCanvasElement | null, resizing: (active: boolean) => void) {
    if (!item || item.image || !canvas) return null;
    const { width, height } = layout(canvas.getContext("2d")!, item);
    const ratio = canvas.width / canvas.height;
    return (
      <div
        className="coHandleArea"
        style={{
          aspectRatio: ratio,
          width: "min(98cqw, " + 96 * ratio + "cqh)",
        }}
      >
        <div
          className="coTextBox"
          style={{
            left: item.x * 100 + "%",
            top: item.y * 100 + "%",
            width: (width / canvas.width) * 100 + "%",
            height: (height / canvas.height) * 100 + "%",
            transform: "translate(-50%,-50%) rotate(" + item.angle + "deg)",
          }}
        >
          {actions(true)}
          <button
            className="coResizeText"
            aria-label="ปรับขนาดข้อความ"
            onPointerDown={(e) => {
              if (e.button !== 0 || resize.current) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = canvas.getBoundingClientRect();
              const x = rect.left + item.x * rect.width, y = rect.top + item.y * rect.height;
              resize.current = { pointer: e.pointerId, x, y, size: item.size,
                distance: Math.max(1, Math.hypot(e.clientX - x, e.clientY - y)) };
              resizing(true);
            }}
            onPointerMove={(e) => {
              const r = resize.current;
              if (!r || e.pointerId !== r.pointer) return;
              const size = r.size * Math.hypot(e.clientX - r.x, e.clientY - r.y) / r.distance;
              patch({ size: Math.min(50, Math.max(1, size)) });
            }}
            onLostPointerCapture={(e) => {
              if (e.pointerId !== resize.current?.pointer) return;
              resize.current = null;
              resizing(false);
            }}
            onKeyDown={(e) => {
              if (!["ArrowUp","ArrowRight","ArrowDown","ArrowLeft"].includes(e.key)) return;
              e.preventDefault();
              const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : -1;
              patch({ size: Math.min(50, Math.max(1, item.size + step)) });
            }}
          >
            <MoveDiagonal2 />
          </button>
        </div>
      </div>
    );
  }
  function tools(slider: Function) {
    const addControls = (
          <div className="coAdd">
            <button onClick={() => add("ข้อความ")}>
              <Plus />
              ข้อความ
            </button>
            <button onClick={paste}>
              <Clipboard />
              วาง
            </button>
            <button onClick={() => file.current?.click()}>
              <ImagePlus />
              รูป
            </button>
            <input
              hidden
              type="file"
              accept="image/*"
              ref={file}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void insert(f);
                e.target.value = "";
              }}
            />
          </div>
    );
    const text = item && !item.image;
    return (
      <div className="coTools coLayerTools">
        <div className="coSettings coExtras coTextTools">
          {addControls}
          {item && (
            <>
              {!item.image ? (
                <TextControls
                  key={id}
                  tab={textTab}
                  item={item}
                  patch={patch}
                  slider={slider}
                />
              ) : (
                <>
                  {maskOpen && (
                    <CutoutMask
                      image={item.image}
                      initial={item.mask ?? []}
                      done={(mask) => {
                        if (mask) patch({ mask });
                        showMask(false);
                      }}
                    />
                  )}
                  {slider(
                    "ขนาด",
                    item.size,
                    (size: number) => patch({ size }),
                    1,
                    item.image ? 150 : 50,
                  )}
                  {slider(
                    "หมุน",
                    item.angle,
                    (angle: number) => patch({ angle }),
                    -180,
                    180,
                  )}
                  {slider("ความทึบ", item.opacity, (opacity: number) =>
                    patch({ opacity }),
                  )}
                  {slider("แนวนอน", Math.round(item.x * 100), (x: number) =>
                    patch({ x: x / 100 }),
                  )}
                  {slider("แนวตั้ง", Math.round(item.y * 100), (y: number) =>
                    patch({ y: y / 100 }),
                  )}
                </>
              )}
            </>
          )}
        </div>
        {text && (
          <div className="coActions coTextActions">
            {[Paintbrush, Type, AlignCenter, Sparkles].map((Icon, i) => {
              const marks = [
                item.bold ||
                  item.italic ||
                  item.underline ||
                  item.strike ||
                  item.upper ||
                  item.color !== "#ffffff" ||
                  item.size !== 7 ||
                  item.opacity !== 100,
                item.font !== fonts[0],
                item.x !== 0.5 ||
                  item.y !== 0.5 ||
                  item.angle ||
                  item.align !== "center" ||
                  item.spacing ||
                  (item.leading ?? 145) !== 145,
                item.outline || item.shadow || item.glow || item.backOpacity,
              ];
              return (
                <button
                  key={i}
                  aria-pressed={textTab === i}
                  data-edited={!!marks[i]}
                  onClick={(e) => {
                    setTextTab(i);
                    e.currentTarget.parentElement!.previousElementSibling!.scrollTop = 0;
                  }}
                >
                  <Icon />
                  {["สไตล์", "ฟอนต์", "จัดแนว", "เอฟเฟกต์"][i]}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
  const drag = useRef<{ k: number; y: number; scroll: number } | null>(null);
  function list(
    images: HTMLImageElement[],
    active: number,
    focus: (i: number) => void,
  ) {
    return (
      <div className="coSettings coExtras">
        {[...order].reverse().map((k, i) => {
          const t = items[k],
            img = t?.image ?? images[k];
          return (
            <div className="coLayer" key={k}>
              <button
                aria-pressed={k === active}
                onClick={() => {
                  select(k);
                  if (t) {
                    unfocus();
                    setTab(3);
                  } else {
                    focus(k);
                    setTab(2);
                  }
                }}
              >
                {img ? (
                  <canvas
                    width={68}
                    height={68}
                    style={{ width: 34, height: 34 }}
                    ref={(el) => {
                      if (el) {
                        const ctx = el.getContext("2d")!;
                        ctx.clearRect(0, 0, 68, 68);
                        const scale = 68 / Math.max(img.width, img.height);
                        ctx.drawImage(
                          t?.image ? masked(t.image, t.mask) : img,
                          (68 - img.width * scale) / 2,
                          (68 - img.height * scale) / 2,
                          img.width * scale,
                          img.height * scale,
                        );
                      }
                    }}
                  />
                ) : (
                  <Type />
                )}
                <span>
                  {k >= 0
                    ? "รูปที่ " + (k + 1)
                    : img
                      ? "รูปซ้อน"
                      : t.text || "ข้อความ"}
                </span>
              </button>
              <button
                className="coGrip"
                aria-label={"ลากจัดลำดับ " + (i + 1)}
                onKeyDown={(e) => {
                  const delta =
                    e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
                  if (delta) {
                    e.preventDefault();
                    if (i - delta >= 0 && i - delta < order.length)
                      shift(k, delta);
                  }
                }}
                onPointerDown={(e) => {
                  if (!e.isPrimary) return;
                  const row = e.currentTarget.parentElement!;
                  drag.current = {
                    k,
                    y: e.clientY,
                    scroll: row.parentElement!.scrollTop,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  row.classList.add("dragLayer");
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || d.k !== k) return;
                  const row = e.currentTarget.parentElement!,
                    panel = row.parentElement!,
                    box = panel.getBoundingClientRect();
                  panel.scrollTop +=
                    e.clientY < box.top + 28
                      ? -12
                      : e.clientY > box.bottom - 28
                        ? 12
                        : 0;
                  row.style.transform =
                    "translateY(" +
                    (e.clientY - d.y + panel.scrollTop - d.scroll) +
                    "px)";
                }}
                onPointerUp={(e) => {
                  const d = drag.current;
                  if (!d || d.k !== k) return;
                  const row = e.currentTarget.parentElement!;
                  const dest = Math.min(
                    order.length - 1,
                    Math.max(
                      0,
                      i +
                        Math.round(
                          (e.clientY -
                            d.y +
                            row.parentElement!.scrollTop -
                            d.scroll) /
                            row.offsetHeight,
                        ),
                    ),
                  );
                  row.style.transform = "";
                  row.classList.remove("dragLayer");
                  drag.current = null;
                  if (dest !== i) shift(k, i - dest);
                }}
                onLostPointerCapture={(e) => {
                  const row = e.currentTarget.parentElement!;
                  row.classList.remove("dragLayer");
                  row.style.transform = "";
                  drag.current = null;
                }}
              >
                <GripVertical />
              </button>
              {t && (
                <button aria-label="ลบเลเยอร์" onClick={() => remove(k)}>
                  <Trash2 />
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  return {
    applyVersion(order: number[], items: Items) {
      reorder(order);
      update(items);
      if (!items[id]) select([...order].reverse().find((k) => k < 0) ?? 0);
    },
    textTab,
    setTextTab,
    remove,
    focusText,
    actions,
    handles,
    serialize,
    restore,
    order,
    items,
    id,
    select,
    reset,
    contains,
    patch,
    tools,
    list,
  };
}
function TextControls({
  tab,
  item: t,
  patch,
  slider,
}: {
  tab: number;
  item: Item;
  patch: (v: Partial<Item>) => void;
  slider: Function;
}) {
  function palette(
    label: string,
    key: "color" | "border" | "shadowColor" | "glowColor" | "back",
    fallback: string,
  ) {
    const color = t[key] ?? fallback;
    const shades = [
      "#ffffff", "#000000", "#a7a9b0", "#ff749a", "#ef4444", "#ffac67",
      "#ffe180", "#65d89f", "#67d7ff", "#568cff", "#bc91ff",
    ];
    return (
      <ColorPalette
        key={key}
        textMode
        title={label}
        choices={Object.fromEntries(shades.map(c => [label + " " + c, c]))}
        active={color}
        fallback={fallback}
        update={(value) => { if (value !== color) patch({ [key]: value }); }}
      />
    );
  }
  const toggles = [
    ["bold", "ตัวหนา", Bold],
    ["italic", "ตัวเอียง", Italic],
    ["underline", "ขีดเส้นใต้", Underline],
    ["strike", "ขีดทับ", Strikethrough],
    ["upper", "พิมพ์ใหญ่", CaseUpper],
  ] as const;
  return (
    <>
      {tab === 0 && <textarea
        rows={1}
        wrap="off"

        aria-label="ข้อความบนภาพ"
        placeholder="เพิ่มข้อความ"
        value={t.text}
        onFocus={(e) => {
          if (t.text === "ข้อความ") e.target.select();
        }}
        onChange={(e) => patch({ text: e.target.value })}
      />}
      {tab === 0 && (
        <>
          <div className="coAdd coFormat">
            {toggles.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-label={label}
                aria-pressed={!!t[key]}
                onClick={() => patch({ [key]: !t[key] })}
              >
                <Icon />
              </button>
            ))}
            <button
              aria-label="ลดขนาด"
              onClick={() => patch({ size: Math.max(1, t.size - 1) })}
            >
              −
            </button>
            <button
              aria-label="เพิ่มขนาด"
              onClick={() => patch({ size: Math.min(50, t.size + 1) })}
            >
              +
            </button>
          </div>
          {palette("สีข้อความ", "color", "#ffffff")}
          {slider("ขนาด", t.size, (size: number) => patch({ size }), 1, 50, 0.1)}
          {slider("ความทึบ", t.opacity, (opacity: number) => patch({ opacity }))}
        </>
      )}
      {tab === 1 && (
        <>
          <div className="coFontGrid">
            {fonts.map((f) => (
              <button
                key={f}
                aria-pressed={t.font === f}
                onClick={() => patch({ font: f })}
              >
                <span style={{ fontFamily: f }}>{t.text || "ไทย Aa"}</span>
                {f}
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 2 && (
        <>
          {slider(
            "หมุน",
            t.angle,
            (angle: number) => patch({ angle }),
            -180,
            180,
            0.1,
          )}
          {slider("แนวนอน", Math.round(t.x * 100), (x: number) =>
            patch({ x: x / 100 }),
          )}
          {slider("แนวตั้ง", Math.round(t.y * 100), (y: number) =>
            patch({ y: y / 100 }),
          )}
          {slider(
            "ระยะบรรทัด",
            t.leading ?? 145,
            (leading: number) => patch({ leading }),
            90,
            250,
          )}
          {slider(
            "ระยะตัวอักษร",
            t.spacing ?? 0,
            (spacing: number) => patch({ spacing }),
            -5,
            50,
          )}
        </>
      )}
      {tab === 3 && (
        <>
          {slider(
            "เส้นขอบ",
            t.outline,
            (outline: number) => patch({ outline }),
            0,
            15,
          )}
          {palette(
            "สีเส้นขอบ",
            "border",
            t.color === "#000000" ? "#ffffff" : "#000000",
          )}
          {slider("เงา", t.shadow ?? 0, (shadow: number) => patch({ shadow }))}
          {palette("สีเงา", "shadowColor", "#000000")}
          {slider("เรืองแสง", t.glow ?? 0, (glow: number) => patch({ glow }))}
          {palette("สีเรืองแสง", "glowColor", "#ffffff")}
          {slider("พื้นหลัง", t.backOpacity ?? 0, (backOpacity: number) =>
            patch({ backOpacity }),
          )}
          {palette("สีพื้นหลังข้อความ", "back", "#000000")}
        </>
      )}
    </>
  );
}
