import React, { useState } from "react";
import { drawGlass, glassPixels } from "./BrushGlass";
import { Pipette } from "lucide-react";
import type { Grade } from "./videoGrade";
const transfers = [
  "ปิด",
  "Sony α6700 · S-Log3",
  "Apple Log",
  "โปรไฟล์เดิม",
  "HLG",
  "Rec.709",
  "sRGB",
];
const spaces = [
  "Rec.709",
  "Rec.2020",
  "S-Gamut3.Cine",
  "Display P3",
  "S-Gamut3",
];
const curves = [
  "Hue vs Hue",
  "Hue vs Saturation",
  "Hue vs Luminance",
  "Luma vs Saturation",
];
export function samplingGrade(g: Grade): Grade {
  const global = { ...g.global };
  for (const k of Object.keys(global))
    if (
      /^pro(K|Shift|Boost|Lift)/.test(k) ||
      ["grain", "halation", "protectSkin", "nodeOpacity"].includes(k)
    )
      delete global[k];
  return {
    ...g,
    global,
    disabled: false,
    downstream: [],
    cube: undefined,
    keys: g.keys?.map((key) => ({ ...key, temp: 0, sat: 0, exposure: 0 })),
  };
}
let pixel: CanvasRenderingContext2D | undefined;
export function sampleColor(
  el: HTMLCanvasElement | HTMLVideoElement,
  x: number,
  y: number,
) {
  const box = el.getBoundingClientRect();
  const u = (x - box.left) / box.width,
    v = (y - box.top) / box.height;
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return;
  const w = el instanceof HTMLVideoElement ? el.videoWidth : el.width,
    h = el instanceof HTMLVideoElement ? el.videoHeight : el.height;
  if (!pixel) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    pixel = c.getContext("2d", { willReadFrequently: true });
  }
  const ctx = pixel;
  ctx.clearRect(0, 0, 1, 1);
  ctx.drawImage(
    el,
    Math.min(w - 1, Math.floor(w * u)),
    Math.min(h - 1, Math.floor(h * v)),
    1,
    1,
    0,
    0,
    1,
    1,
  );
  const [r, g, b] = Array.from(
    ctx.getImageData(0, 0, 1, 1).data,
    (n) => n / 255,
  );
  return rgbSelection(r, g, b);
}
function rgbSelection(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l = (mx + mn) / 2,
    d = mx - mn;
  const hue =
    d === 0
      ? 0
      : 60 *
        (mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d);
  return {
    proPicked: 1,
    proHue: (hue + 360) % 360,
    proSat: (100 * d) / Math.max(0.00001, 1 - Math.abs(2 * l - 1)),
    proLight: 100 * l,
  };
}
function HexColor({ a, apply }) {
  const field = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const input = field.current;
    const dock = input?.closest<HTMLElement>(".veDock");
    const viewport = window.visualViewport;
    if (!dock || !viewport || !input) return;
    let offset = 0;
    function update() {
      const bottom = input.getBoundingClientRect().bottom + offset;
      offset = document.activeElement === input
        ? Math.max(0, bottom + 20 - viewport.offsetTop - viewport.height)
        : 0;
      dock.style.bottom = offset ? offset + "px" : "";
    }
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    input.addEventListener("focus", update);
    input.addEventListener("blur", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      input.removeEventListener("focus", update);
      input.removeEventListener("blur", update);
      dock.style.bottom = "";
    };
  }, []);
  const h = (a.proHue || 0) / 30,
    l = (a.proLight || 0) / 100,
    s = (a.proSat || 0) / 100;
  const code = a.proPicked
    ? "#" +
      [0, 8, 4]
        .map((n) => {
          const k = (n + h) % 12;
          return Math.round(
            255 *
              (l -
                s *
                  Math.min(l, 1 - l) *
                  Math.max(-1, Math.min(k - 3, 9 - k, 1))),
          )
            .toString(16)
            .padStart(2, "0");
        })
        .join("")
        .toUpperCase()
    : "";
  const [draft, write] = useState<string | null>(null);
  function finish() {
    if (draft === null) return;
    let text = draft.trim().replace(/^#/, "");
    if (/^[a-f0-9]{3}$/i.test(text)) text = text.replace(/./g, "$&$&");
    if (/^[a-f0-9]{6}$/i.test(text) && "#" + text.toUpperCase() !== code) {
      const rgb = parseInt(text, 16);
      apply(
        rgbSelection(
          (rgb >> 16) / 255,
          ((rgb >> 8) & 255) / 255,
          (rgb & 255) / 255,
        ),
      );
    }
    write(null);
  }
  return (
    <label className="hslHex">
      <i style={{ backgroundColor: code || "transparent" }} />
      <input
        ref={field}
        aria-label="รหัสสี HEX"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        placeholder="#RRGGBB"
        maxLength={7}
        value={draft ?? code}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => write(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.preventDefault();
            write(null);
            const input = e.currentTarget;
            requestAnimationFrame(() => input.blur());
          }
        }}
      />
    </label>
  );
}
export function AdvancedColor({ a, patch, sliders, picking, pick, mode }) {
  const [channel, select] = useState(0),
    [point, focus] = useState(0);
  const field = (
    label,
    key,
    opts,
    onChange = (value: number) => patch({ [key]: value }),
  ) => (
    <label>
      {label}
      <select value={a[key] ?? 0} onChange={(e) => onChange(+e.target.value)}>
        {opts.map((name, i) => (
          <option
            key={name}
            value={i}
            hidden={opts === transfers && i === 3}
            disabled={opts === transfers && i === 3}
          >
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const key = (i: number) => "proK" + (4 * i + channel);
  const values = Array.from({ length: 8 }, (_, i) => a[key(i)] ?? 0);
  const width = channel === 3 ? 7 : 8;
  const data = width === 7 ? values : [...values, values[0]];
  const lastTap = React.useRef({ index: -1, time: 0, channel: -1 });
  const dragging = React.useRef(false);
  const origin = React.useRef({ x: 0, y: 0 });
  function edit(e: React.PointerEvent<SVGSVGElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    const i =
      Math.min(
        width,
        Math.max(0, Math.round((width * (e.clientX - b.left)) / b.width)),
      ) % 8;
    focus(i);
    patch({
      [key(i)]: Math.round(
        Math.max(
          -100,
          Math.min(100, (0.5 - (e.clientY - b.top) / b.height) * 240),
        ),
      ),
    });
  }
  return (
    <div className="proColor">
      {mode === 0 && (
        <>
          {field("โปรไฟล์ต้นทาง", "proInput", transfers, (v) =>
            patch({
              proInput: v,
              proGamut: [0, 2, 1, 0, 1, 0, 0][v],
              proRange: 0,
              ...(!v ? { proOutput: 0 } : {}),
            }),
          )}
          {!!a.proInput && (
            <>
              {field("ขอบเขตสีต้นทาง", "proGamut", spaces)}
              {field("ปลายทาง SDR", "proOutput", ["Rec.709", "sRGB"])}
              {[1, 3].includes(a.proInput) &&
                field("ระดับสัญญาณ", "proRange", ["Full", "Video (ขยายแล้ว)"])}
            </>
          )}
        </>
      )}
      {mode === 1 && (
        <>
          <div className="proPickerRow">
            <button
              aria-label="ดูดสีจากพรีวิว"
              className="proPick"
              aria-pressed={picking}
              onClick={() => pick(!picking)}
            >
              <Pipette size={17} />
            </button>
            <HexColor
              a={a}
              apply={(v) => {
                pick(false);
                patch(v);
              }}
            />
          </div>
          <div className="hslSliders" inert={!a.proPicked}>
            {sliders([
              ["proShift", "เปลี่ยนเฉดสี", -180, 180],
              ["proBoost", "ความอิ่มสี"],
              ["proLift", "ความสว่าง"],
              ["proHueWidth", "ช่วงเฉดสี", 1, 180],
              ["proSatWidth", "ช่วงความอิ่มสี", 1, 100],
              ["proLightWidth", "ช่วงความสว่าง", 1, 100],
            ])}
          </div>
        </>
      )}
      {mode === 2 && (
        <>
          <label>
            เส้นโค้ง
            <select value={channel} onChange={(e) => select(+e.target.value)}>
              {curves.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div
            className="proPlot"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <svg
              className="proGraph"
              viewBox="0 0 320 120"
              preserveAspectRatio="none"
              style={{
                background:
                  channel === 3
                    ? "linear-gradient(90deg,#111,#aaa)"
                    : undefined,
              }}
              onPointerDown={(e) => {
                if (e.isPrimary) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const svg = e.currentTarget;
                  const rect = svg.getBoundingClientRect();
                  const i = Math.max(
                    0,
                    Math.min(
                      width,
                      Math.round(
                        (width * (e.clientX - rect.left)) / rect.width,
                      ),
                    ),
                  );
                  const near =
                    Math.hypot(
                      e.clientX - rect.left - (i * rect.width) / width,
                      e.clientY -
                        rect.top -
                        ((60 - data[i] / 2) * rect.height) / 120,
                    ) <= 14;
                  const prev = lastTap.current;
                  origin.current = { x: e.clientX, y: e.clientY };
                  dragging.current = true;
                  if (
                    near &&
                    prev.index === i &&
                    prev.channel === channel &&
                    e.timeStamp - prev.time < 350
                  ) {
                    patch({ [key(i % 8)]: 0 });
                    lastTap.current.index = -1;
                    dragging.current = false;
                    return;
                  }
                  lastTap.current = {
                    index: near ? i : -1,
                    time: e.timeStamp,
                    channel,
                  };
                  if (near) focus(i % 8);
                  else edit(e);
                }
              }}
              onPointerMove={(e) => {
                if (
                  dragging.current &&
                  e.currentTarget.hasPointerCapture(e.pointerId)
                ) {
                  if (
                    lastTap.current.index >= 0 &&
                    Math.hypot(
                      e.clientX - origin.current.x,
                      e.clientY - origin.current.y,
                    ) < 4
                  )
                    return;
                  lastTap.current.index = -1;
                  edit(e);
                }
              }}
            >
              <path stroke="#fff7" strokeDasharray="3 4" d="M0 60H320" />
              <path
                stroke="white"
                fill="none"
                strokeWidth="2"
                d={data
                  .map((v, i) =>
                    i === 0
                      ? "M0 " + (60 - v / 2)
                      : "C" +
                        [
                          ((i - 0.66667) * 320) / width,
                          60 - data[i - 1] / 2,
                          ((i - 0.33333) * 320) / width,
                          60 - v / 2,
                          (i * 320) / width,
                          60 - v / 2,
                        ].join(" "),
                  )
                  .join(" ")}
              />
              {data.map((v, i) => (
                <circle
                  key={i}
                  cx={(i * 320) / width}
                  cy={60 - v / 2}
                  r="4"
                  fill={point === i % 8 ? "#8dbbff" : "#222"}
                  stroke="white"
                />
              ))}
            </svg>
            <div className="proPoints">
              {values.map((_, i) => (
                <button
                  key={i}
                  aria-pressed={point === i}
                  onClick={() => focus(i)}
                >
                  {width === 7 ? Math.round((100 * i) / 7) + "%" : i * 45 + "°"}
                </button>
              ))}
            </div>
          </div>
          {sliders([[key(point), curves[channel]]])}
        </>
      )}
    </div>
  );
}

// Keep the magnifier outside the rendered frame and the edit history.
export function useColorGlass(
  active: boolean,
  target: () => HTMLVideoElement | HTMLCanvasElement,
  commit: (value: Record<string, number>) => void,
  failed: () => void,
) {
  const lens = React.useRef<HTMLDivElement>(null);
  const bounds = React.useRef<DOMRect | null>(null);
  const pointer = React.useRef<number | null>(null);

  const frame = React.useRef(0);
  const point = React.useRef({ x: 0, y: 0 });
  function hide() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (lens.current) lens.current.hidden = true;
    pointer.current = null;
    bounds.current = null;
  }
  React.useLayoutEffect(() => {
    if (!active && pointer.current !== null) hide();
    return () => cancelAnimationFrame(frame.current);
  }, [active]);

  function paint(final = false) {
    frame.current = 0;
    const el = target(),
      box = lens.current;
    if (!el || !box) return hide();
    const { x, y } = point.current;
    const r = (bounds.current ??= el.getBoundingClientRect());
    const u = (x - r.left) / r.width,
      v = (y - r.top) / r.height;
    if (!(u >= 0 && v >= 0 && u <= 1 && v <= 1)) {
      box.hidden = true;
      if (final) hide();
      return;
    }
    try {
      if (final) {
        hide();
        const color = sampleColor(el, x, y);
        if (color) commit(color);
        return;
      }
      drawGlass(box.querySelector("canvas")!, [el], u, v, r.width, r.height, 4);
      box.hidden = false;
    } catch {
      hide();
      failed();
    }
  }
  function queue(e: React.PointerEvent<HTMLDivElement>) {
    point.current.x = e.clientX;
    point.current.y = e.clientY;
    if (!frame.current) frame.current = requestAnimationFrame(() => paint());
  }
  return {
    overlay: (
      <div hidden ref={lens} className="proGlass" aria-hidden="true">
        <canvas width={glassPixels} height={glassPixels} />
      </div>
    ),
    handlers: {
      onPointerDownCapture(e: React.PointerEvent<HTMLDivElement>) {
        if (
          !active ||
          (e.target as Element).closest(".gradeReference,button,input")
        )
          return;
        hide();
        // Let the shared brush gesture handler take over for two-finger zoom.
        if (!e.isPrimary || e.button !== 0) return;

        pointer.current = e.pointerId;
        queue(e);
      },
      onPointerMoveCapture(e: React.PointerEvent<HTMLDivElement>) {
        if (active && pointer.current === e.pointerId) queue(e);
      },
      onPointerCancelCapture(e: React.PointerEvent<HTMLDivElement>) {
        if (pointer.current === e.pointerId) hide();
      },
      onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
        if (pointer.current !== e.pointerId) return;
        pointer.current = null;
        cancelAnimationFrame(frame.current);
        point.current = { x: e.clientX, y: e.clientY };
        if (active) paint(true);
        else hide();
      },
    },
  };
}
